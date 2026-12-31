import { defineWebSocketHandler } from 'nitro';
import { z } from 'zod';

import { runWithDbScope } from '@/core/db/request-scope';
import { sqliteErrorCode } from '@/core/db/sqlite-retry';
import { recordSystemError } from '@/server/monitoring/system-health';
import {
  acquireVoiceSlot,
  AiBudgetError,
  consumeOnce,
  reserveAiBudget,
} from '@/lib/ai-budget';
import {
  isAnalysisLanguage,
  PROFICIENCY_LEVELS,
  type AnalysisLanguage,
} from '@/lib/analysis-prompt';
import { MembershipCreditsError } from '@/lib/membership-credits';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import {
  MAX_GUIDED_CLIP_MS,
  VOICE_LANGUAGES,
  VOICE_MODES,
  VOICE_NAMES,
  VOICE_STYLES,
  voiceCreditMs,
  type VoiceEnd,
  type VoiceMode,
} from '@/lib/voice-protocol';

import {
  chargeVoiceCredit,
  finalizeVoiceCredit,
  FreeVoiceLimitError,
  holdFreeVoice,
  revokeVoiceCredit,
  voiceAccess,
} from './access';
import { BudgetedVoice, budgetVoiceSetup } from './budget';
import {
  END_VOICE_TOOL,
  focusedVoicePrompt,
  geminiLiveKey,
  geminiSetup,
  openGeminiSocket,
  voiceOpeningTurn,
  wholeTopicVoicePrompt,
} from './gemini';
import { VoiceMeter } from './meter';
import { GUIDE_VIDEO_TOOL, GuidedVoice, guidedContinue, guidedOpening, guideVideoTool, shouldBlockPrematureEnd, shouldBlockPrematureReplay } from './guided';
import {
  STANDARD_TURN_RESERVE_MICROS,
  standardVoiceConfig,
  StandardVoiceSession,
} from './standard';
import { isTrustedVoiceOrigin } from './api';
import { verifyVoiceAdmission, voiceTicketSecret } from './ticket';

const supportedLanguage = z.custom<AnalysisLanguage>(
  (value) => typeof value === 'string' && isAnalysisLanguage(value)
);

const setup = z
  .object({
    ticket: z.string().max(2048),
    mode: z.enum(VOICE_MODES).optional(),
    language: z.union([z.enum(VOICE_LANGUAGES), supportedLanguage]).optional(),
    learningLanguage: supportedLanguage.optional(),
    targetLanguage: supportedLanguage.optional(),
    proficiencyLevel: z.enum(PROFICIENCY_LEVELS).optional(),
    voice: z.enum(VOICE_NAMES).optional(),
    style: z.enum(VOICE_STYLES).optional(),
    guided: z.boolean().optional(),
    video: z.object({
      videoId: z.string().regex(/^[\w-]{11}$/),
      title: z.string().max(300),
      subtitleLanguage: z.string().max(40).optional(),
      focusSentence: z.string().max(1600).optional(),
      subtitles: z
        .array(
          z.object({
            timeSeconds: z.number().int().nonnegative(),
            text: z.string().max(240),
            clipId: z.number().int().nonnegative().optional(),
            clipDurationMs: z.number().int().positive().max(MAX_GUIDED_CLIP_MS).optional(),
          })
        )
        .max(260),
      partialTranscript: z.boolean(),
    }),
  })
  .strict();

const realtime = z.union([
  z.object({ start: z.literal(true) }).strict(),
  z
    .object({
      audio: z
        .string()
        .min(4)
        .max(4096)
        .regex(/^[A-Za-z0-9+/]+={0,2}$/),
    })
    .strict(),
  z.object({ audioStreamEnd: z.literal(true) }).strict(),
  z.object({ interrupt: z.literal(true) }).strict(),
  z.object({ language: z.enum(VOICE_LANGUAGES) }).strict(),
  z.object({ focus: z.union([z.string().max(1600), z.null()]), guided: z.boolean().optional() }).strict(),
  z.object({
    guidedPlayback: z.object({
      requestId: z.string().uuid(),
      status: z.enum(['playing', 'waiting', 'completed', 'skipped', 'failed']),
    }),
  }).strict(),
]);

function resultFor(error: unknown): VoiceEnd {
  if (error instanceof AiBudgetError) return 'VOICE_BUDGET_EXHAUSTED';
  if (error instanceof FreeVoiceLimitError) return 'VOICE_DAILY_LIMIT';
  if (error instanceof MembershipCreditsError) return 'INSUFFICIENT_CREDITS';
  return 'VOICE_FAILED';
}

interface VoicePeer {
  send: (data: string) => unknown;
  close: (code?: number, reason?: string) => unknown;
}

const PRO_MAX_OUTPUT_TOKENS = 4096;
const LIVE_TURN_TIMEOUT_MS = 40_000;
const LIVE_TURN_COMPLETE_GRACE_MS = 5_000;
const LIVE_RECONNECT_TIMEOUT_MS = 10_000;
type LiveTurnPhase =
  | 'listening'
  | 'waiting_for_output'
  | 'generating'
  | 'waiting_for_turn_complete';
const MAX_FOCUS_PER_SECOND = 3;
const PRO_MAX_CONCURRENT_SESSIONS = 2;
const MAX_PENDING_OUTPUT = 256;

export class VoiceSocket {
  private mode: VoiceMode = 'live';
  private readonly traceId = crypto.randomUUID().slice(0, 8);
  private readonly deferredStandardInput: Array<string | null> = [];
  private upstream?: WebSocket;
  private connectLive?: (handle?: string) => Promise<void>;
  private liveResumeHandle?: string;
  private reconnectingLive = false;
  private triedLiveReconnect = false;
  private liveReconnectTimer?: ReturnType<typeof setTimeout>;
  private liveTurn?: {
    started: number;
    phase: LiveTurnPhase;
    timer: ReturnType<typeof setTimeout>;
  };
  private lateLiveCompletion = false;
  private liveHasAudio = false;
  private standard?: StandardVoiceSession;
  private lastUserTurnText = '';
  private lastAssistantTurnText = '';
  private userSpokeInTurn = false;
  private turnHadAssistantOutput = false;
  private readonly connecting = new AbortController();
  private readonly timeout = setTimeout(
    () => this.close('VOICE_FAILED'),
    15_000
  );
  private guide?: GuidedVoice;
  private liveModeOpening?: ReturnType<typeof voiceOpeningTurn>;
  private pendingStandardFocus?: { sentence: string | null; guided: boolean };
  private farewellTimer?: ReturnType<typeof setTimeout>;
  private farewellOutput = false;
  private farewellComplete = false;
  private configured = false;
  private ready = false;
  private closed = false;
  private meter?: VoiceMeter;
  private voiceBudget?: BudgetedVoice;
  private freeHold?: Awaited<ReturnType<typeof holdFreeVoice>>;
  private proSlot?: { release: () => Promise<void> };
  private billing?: { userId: string; sessionId: string };
  private pendingInput: object[] = [];
  private pendingOutput: object[] = [];
  private pendingTasks = new Set<Promise<unknown>>();
  private frameWindow = Date.now();
  private frames = 0;
  private focusWindow = Date.now();
  private focusCount = 0;

  constructor(
    private readonly peer: VoicePeer,
    private readonly origin: string,
    private readonly waitUntil?: (task: Promise<unknown>) => void,
    private readonly colo?: string
  ) {}

  async message(raw: string) {
    if (this.closed) return;
    try {
      if (!this.configured) {
        this.configured = true;
        if (raw.length > 150_000) return this.close('VOICE_FAILED');
        const request = setup.parse(JSON.parse(raw));
        const admission = verifyVoiceAdmission(
          request.ticket,
          this.origin,
          voiceTicketSecret()
        );
        if (!admission) return this.close('LOGIN_REQUIRED');
        const consumed = await consumeOnce(
          'voice-ticket:' + admission.jti,
          Math.floor(Date.now() / 1000)
        );
        if (!consumed) return this.close('LOGIN_REQUIRED');
        if (this.closed) return;
        const { userId, sessionId: reconnectId } = admission;
        const membership = await voiceAccess(userId);
        if (membership.balance <= 0) return this.close('INSUFFICIENT_CREDITS');
        if (this.closed) return;
        this.mode = request.mode ?? 'live';
        if (membership.plan === 'free' && this.mode === 'live')
          return this.close('PRO_REQUIRED');
        const stdConfig =
          this.mode === 'standard' ? await standardVoiceConfig() : null;
        const key = this.mode === 'live' ? await geminiLiveKey() : '';
        if (this.mode === 'standard' ? !stdConfig : !key)
          return this.close('VOICE_UNAVAILABLE');
        if (this.closed) return;
        if (membership.plan === 'free') {
          const hold = await holdFreeVoice(
            userId,
            membership.timeZone,
            new Date(),
            reconnectId
          );
          if (this.closed) {
            await hold.release();
            return;
          }
          this.freeHold = hold;
        } else {
          const slot = await acquireVoiceSlot(
            userId,
            PRO_MAX_CONCURRENT_SESSIONS
          );
          if (!slot) return this.close('VOICE_FAILED');
          if (this.closed) {
            await slot.release();
            return;
          }
          this.proSlot = slot;
        }
        const budgetKey =
          membership.plan === 'free'
            ? 'ai_free_voice_budget'
            : membership.trialEndsAt
              ? 'ai_trial_budget'
              : null;
        if (this.mode === 'live' && budgetKey) {
          this.voiceBudget = new BudgetedVoice(
            budgetKey,
            (data) => this.forwardVoice(data),
            (error) => this.close(resultFor(error)),
            (task) => {
              const pending = runWithDbScope(task);
              this.track(pending.catch(() => undefined));
              return pending;
            }
          );
          await this.voiceBudget.prepareOpening();
          if (this.closed) return;
        }
        const sessionId = crypto.randomUUID();
        this.billing = { userId, sessionId };
        const video = {
          videoId: request.video.videoId,
          videoTitle: request.video.title,
        };
        if (request.guided !== undefined) {
          const guide = new GuidedVoice(
            request.video,
            (requestId, clipId) => this.send({ guidedReplay: { requestId, clipId } }),
            (requestId) => this.send({ guidedReplayClosed: requestId }),
            (paused) => {
              if (this.closed || !this.meter?.started) return;
              if (paused) this.meter.pause();
              else this.meter.resume();
              this.send({ voiceClock: { paused, remainingMs: this.meter.remainingMs } });
            },
            request.guided && !request.video.focusSentence
          );
          if (guide.enabled) this.guide = guide;
        }
        this.meter = new VoiceMeter(
          {
            debit: (slice) =>
              runWithDbScope(async () => {
                await chargeVoiceCredit(
                  userId,
                  sessionId,
                  slice,
                  video,
                  membership,
                  this.mode
                );
                if (slice !== 1 || !this.freeHold || this.closed) return;
                try {
                  await this.freeHold.confirm();
                } catch {
                  await revokeVoiceCredit(userId, sessionId, slice);
                  throw new FreeVoiceLimitError();
                }
              }),
            refund: (slice) =>
              runWithDbScope(() => revokeVoiceCredit(userId, sessionId, slice)),
            active: (remainingMs, first) => {
              if (first) {
                clearTimeout(this.timeout);
                this.send({ active: { remainingMs, traceId: this.traceId } });
                if (this.standard) {
                  this.standard.startOpening();
                } else {
                  const opening = voiceOpeningTurn(
                    request.video.focusSentence,
                    !!this.guide?.active
                  );
                  if (this.voiceBudget)
                    void this.voiceBudget
                      .text(opening)
                      .catch((error) => this.close(resultFor(error)));
                  else this.forward(opening);
                }
              }
              for (const frame of this.deferredStandardInput.splice(0)) {
                if (frame === null) this.standard?.endAudio();
                else this.standard?.sendAudio(frame);
              }
              for (const data of this.pendingInput.splice(0))
                this.forward(data);
              for (const data of this.pendingOutput.splice(0)) this.send(data);
              const focus = this.pendingStandardFocus;
              this.pendingStandardFocus = undefined;
              if (focus) this.standard?.focusOn(focus.sentence, focus.guided);
              if (this.farewellComplete) this.close('USER_REQUESTED_END');
            },
            expired: () => this.close('TIME_LIMIT'),
            failed: (error) => this.close(resultFor(error)),
          },
          Date.now,
          this.freeHold?.remainingMs,
          this.freeHold?.resumeDeadline,
          voiceCreditMs(this.mode)
        );
        if (this.mode === 'standard' && stdConfig) {
          const standard = new StandardVoiceSession({
            config: stdConfig,
            reference: request.video,
            voice: request.voice,
            replyLanguage:
              request.language === 'source' ? 'auto' : request.language,
            learningLanguage: request.learningLanguage,
            nativeLanguage: request.targetLanguage,
            proficiencyLevel: request.proficiencyLevel,
            style: request.style,
            guide: this.guide,
            traceId: this.traceId,
            budget: budgetKey
              ? {
                  reserveTurn: () =>
                    runWithDbScope(() =>
                      reserveAiBudget(budgetKey, STANDARD_TURN_RESERVE_MICROS)
                    ),
                }
              : undefined,
            onEvent: (event) => {
              if (this.closed) return;
              if (event.setupComplete && !this.ready) {
                this.ready = true;
                this.send({ setupComplete: {} });
              } else if (event.voiceInputState) {
                this.send(event);
              } else if (this.meter?.started && event.serverContent && !this.guide?.replayPending) {
                if (this.meter.paid) this.send(event);
                else if (this.pendingOutput.length < MAX_PENDING_OUTPUT)
                  this.pendingOutput.push(event);
              }
            },
            onError: (error) => {
              this.track(
                runWithDbScope(() =>
                  recordSystemError({
                    source: 'voice',
                    severity: 'error',
                    code: 'VOICE_STANDARD_TURN_FAILED',
                    title: '标准语音会话异常 (standard)',
                    error,
                    context: {
                      mode: this.mode,
                      ready: this.ready,
                      colo: this.colo ?? 'local',
                    },
                  })
                ).catch(() => undefined)
              );
            },
            onClose: (reason) => {
              void this.close(reason);
            },
          });
          this.standard = standard;
          await standard.prepareOpeningBudget();
          if (this.closed) return;
          await standard.connect(this.connecting.signal);
          return;
        }
        this.connectLive = (handle) => {
          const modelSetup = geminiSetup(this.guide?.active ? { ...request.video, focusSentence: undefined } : request.video, {
            voice: request.voice,
            replyLanguage:
              request.language === 'source' ? 'auto' : request.language,
            learningLanguage: request.learningLanguage,
            nativeLanguage: request.targetLanguage,
            proficiencyLevel: request.proficiencyLevel,
            style: request.style,
            guided: !!this.guide?.active,
          });
          const liveSetup = this.voiceBudget
            ? {
                ...modelSetup,
                ...budgetVoiceSetup,
                generationConfig: {
                  ...modelSetup.generationConfig,
                  maxOutputTokens: this.voiceBudget.outputLimit,
                },
              }
            : {
                ...modelSetup,
                contextWindowCompression:
                  budgetVoiceSetup.contextWindowCompression,
                generationConfig: {
                  ...modelSetup.generationConfig,
                  maxOutputTokens: PRO_MAX_OUTPUT_TOKENS,
                },
              };
          return this.openLive(key, liveSetup, handle);
        };
        await this.connectLive();
        return;
      }
      if (!this.ready || this.farewellTimer || raw.length > 12_000) return;
      if (Date.now() - this.frameWindow >= 1000) {
        this.frameWindow = Date.now();
        this.frames = 0;
      }
      // The extension sends 25 audio frames per second. A bounded allowance
      // also covers clustered delivery and UI messages.
      if (++this.frames > 75) return this.close('VOICE_FAILED');

      const parsed = JSON.parse(raw);
      // Fast-path high-frequency 25 fps audio frames to save Worker CPU time
      // instead of running a 6-way Zod union + 4KB base64 regex on every frame.
      let message: z.infer<typeof realtime>;
      if (
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        typeof parsed.audio === 'string' &&
        Object.keys(parsed).length === 1 &&
        parsed.audio.length >= 4 &&
        parsed.audio.length <= 4096
      ) {
        message = { audio: parsed.audio };
      } else {
        message = realtime.parse(parsed);
      }
      if ('start' in message) {
        await this.meter?.start();
        return;
      }
      if (!this.meter?.started) return;
      if ('guidedPlayback' in message) {
        this.guide?.playback(message.guidedPlayback.requestId, message.guidedPlayback.status);
        return;
      }
      if (this.guide?.replayPending) return;
      if ('interrupt' in message) {
        this.standard?.interrupt();
        return;
      }
      if (this.standard && !this.meter.paid && ('audio' in message || 'audioStreamEnd' in message)) {
        // Preserve the utterance boundary and first syllable during a credit renewal.
        if (this.deferredStandardInput.length >= 75) return this.close('VOICE_FAILED');
        this.deferredStandardInput.push('audio' in message ? message.audio : null);
        return;
      }
      if ('audio' in message) {
        if (this.standard) {
          this.standard.sendAudio(message.audio);
          return;
        }
        if (this.voiceBudget) {
          if (this.meter.paid) await this.voiceBudget.audio(message.audio);
          return;
        }
        this.forwardVoice({
          realtimeInput: {
            audio: { data: message.audio, mimeType: 'audio/pcm;rate=16000' },
          },
        });
      } else if ('audioStreamEnd' in message) {
        if (this.standard) {
          this.standard.endAudio();
          return;
        }
        if (this.voiceBudget) this.voiceBudget.endAudio();
        else this.forwardVoice({ realtimeInput: { audioStreamEnd: true } });
      } else {
        if ('language' in message) return;
        const now = Date.now();
        if (now - this.focusWindow >= 1000) {
          this.focusWindow = now;
          this.focusCount = 0;
        }
        if (++this.focusCount > MAX_FOCUS_PER_SECOND) return;
        const wasGuided = !!this.guide?.active;
        const guided = message.focus === null && message.guided === true;
        if (this.standard) {
          if (this.meter.paid) this.standard.focusOn(message.focus, guided);
          else this.pendingStandardFocus = { sentence: message.focus, guided };
          return;
        }
        const enteringGuide = this.guide?.selectWholeVideo(guided);
        const text = message.focus
          ? focusedVoicePrompt(message.focus)
          : this.guide?.active ? (enteringGuide ? guidedOpening : guidedContinue)
          : wholeTopicVoicePrompt('live');
        const focus = {
          clientContent: {
            turns: [
              {
                role: 'user',
                parts: [{ text }],
              },
            ],
            turnComplete: true,
          },
        };
        if (wasGuided !== !!this.guide?.active) {
          this.liveModeOpening = focus;
          this.liveResumeHandle = undefined;
          await this.resetLiveUpstream();
          return;
        }
        if (this.voiceBudget) {
          if (this.meter.paid) {
            this.voiceBudget.endAudio();
            this.clearLiveTurn();
            await this.voiceBudget.tool(focus);
          }
        } else this.forwardVoice(focus);
      }
    } catch (error) {
      const reason = resultFor(error);
      if (reason === 'VOICE_FAILED') {
        const code = sqliteErrorCode(error);
        console.error('[voice] session error', {
          type: error instanceof Error ? error.name : 'unknown',
          ...(code ? { code } : {}),
        });
        this.track(
          runWithDbScope(() =>
            recordSystemError({
              source: code ? 'database' : 'voice',
              severity: code ? 'critical' : 'error',
              code: code || 'VOICE_SESSION_FAILED',
              title: `语音会话异常 (${this.mode})`,
              error,
              context: {
                mode: this.mode,
                ready: this.ready,
                colo: this.colo ?? 'local',
              },
            })
          ).catch(() => undefined)
        );
      }
      await this.close(reason);
    }
  }

  private track(task: Promise<unknown>) {
    this.pendingTasks.add(task);
    void task.finally(() => {
      this.pendingTasks.delete(task);
    });
    this.waitUntil?.(task);
    return task;
  }

  close(reason?: VoiceEnd): Promise<void> {
    if (this.closed) {
      return Promise.allSettled([...this.pendingTasks]).then(() => undefined);
    }
    if (reason) this.send({ ended: reason });
    this.closed = true;
    this.deferredStandardInput.length = 0;
    console.info('[voice:session] closed', { traceId: this.traceId, mode: this.mode, reason: reason ?? 'peer_closed', phase: this.guide?.phase ?? 'off' });
    clearTimeout(this.timeout);
    this.guide?.finish('failed');
    clearTimeout(this.farewellTimer);
    clearTimeout(this.liveReconnectTimer);
    this.clearLiveTurn();
    this.connecting.abort();
    this.meter?.close();
    this.voiceBudget?.close();
    if (this.freeHold) {
      const hold = this.freeHold;
      this.freeHold = undefined;
      const release = runWithDbScope(() =>
        hold.release(reason === undefined || reason === 'VOICE_FAILED')
      ).catch(() => undefined);
      this.track(release);
    }
    if (this.proSlot) {
      const slot = this.proSlot;
      this.proSlot = undefined;
      const release = runWithDbScope(() => slot.release()).catch(
        () => undefined
      );
      this.track(release);
    }
    const elapsed = this.meter?.elapsedMs;
    const billing = this.billing;
    if (elapsed !== undefined && billing) {
      const settlement = runWithDbScope(() =>
        finalizeVoiceCredit(
          billing.userId,
          billing.sessionId,
          elapsed,
          this.mode
        )
      ).catch(() => console.warn('[voice] could not save call duration'));
      this.track(settlement);
    }
    this.pendingInput = [];
    this.pendingOutput = [];
    try {
      this.standard?.close();
      this.standard = undefined;
      this.upstream?.close();
    } finally {
      this.peer.close();
    }
    return Promise.allSettled([...this.pendingTasks]).then(() => undefined);
  }

  private send(data: object) {
    if (!this.closed) {
      try {
        this.peer.send(JSON.stringify(data));
      } catch {
        /* Peer already disconnected. */
      }
    }
  }

  private forward(data: object) {
    if (this.upstream?.readyState === WebSocket.OPEN) {
      if (this.upstream.bufferedAmount > 128_000)
        return this.close('VOICE_FAILED');
      this.upstream.send(JSON.stringify(data));
      if ('clientContent' in data || 'toolResponse' in data) {
        this.startLiveTurn('waiting_for_output');
      } else if ('realtimeInput' in data) {
        const input = data.realtimeInput as Record<string, unknown>;
        if (input.activityStart) this.startLiveTurn('listening');
        if (input.audio) {
          this.liveHasAudio = true;
          this.userSpokeInTurn = true;
        }
        if (input.activityEnd || (input.audioStreamEnd && this.liveHasAudio)) {
          this.liveHasAudio = false;
          if (!this.liveTurn) this.startLiveTurn('waiting_for_output');
          else if (this.liveTurn.phase === 'listening')
            this.liveTurn.phase = 'waiting_for_output';
        }
      }
    }
  }

  private forwardVoice(data: object) {
    if (this.meter?.paid) this.forward(data);
    else if (this.pendingInput.length < 15) this.pendingInput.push(data);
  }

  private startFarewell(id: string) {
    if (this.farewellTimer) return;
    this.clearLiveTurn();
    // A tool call pauses model generation until it receives a response.
    this.farewellTimer = setTimeout(
      () => this.close('USER_REQUESTED_END'),
      12_000
    );
    this.pendingInput = [];
    const toolReply = {
      toolResponse: {
        functionResponses: [
          {
            id,
            name: END_VOICE_TOOL,
            response: { accepted: true },
          },
        ],
      },
    };
    if (this.voiceBudget) {
      void this.voiceBudget
        .tool(toolReply)
        .catch((error) => this.close(resultFor(error)));
    } else this.forward(toolReply);
  }

  private replyToLiveTool(id: string, name: string, response: object) {
    if (this.closed) return;
    const reply = { toolResponse: { functionResponses: [{ id, name, response }] } };
    if (this.voiceBudget) {
      void this.voiceBudget.tool(reply).catch((error) => this.close(resultFor(error)));
    } else this.forwardVoice(reply);
  }

  private logLessonChoice(action: string, intent: unknown, accepted: boolean) {
    if (!this.guide?.active) return;
    console.info('[voice:live] lesson choice', {
      traceId: this.traceId, phase: this.guide.phase, action,
      intent: typeof intent === 'string' && ['continue_lesson', 'explicit_end', 'decline_continue', 'skip_summary', 'request_summary', 'provided_summary', 'other'].includes(intent) ? intent : 'unknown',
      accepted,
    });
  }

  private handleGuideTool(id: string, args: unknown) {
    const guide = this.guide;
    if (!guide) return;
    this.clearLiveTurn();
    this.voiceBudget?.finish();
    const isReplay = Boolean(args && typeof args === 'object' && 'action' in args && args.action === 'replay');
    if (isReplay && shouldBlockPrematureReplay(this.lastAssistantTurnText)) {
      this.logLessonChoice('replay', 'intent' in (args as object) ? (args as { intent?: unknown }).intent : undefined, false);
      this.replyToLiveTool(id, GUIDE_VIDEO_TOOL, {
        accepted: false,
        instruction: 'You just corrected the learner or asked them to repeat or answer a question. Stop speaking now and wait for the learner to respond before replaying the next clip.',
      });
      return;
    }
    const hasLearnerReply = !!this.lastUserTurnText.trim() || this.userSpokeInTurn;
    this.track(
      guide.act(args, hasLearnerReply).then((result) => {
        if (args && typeof args === 'object' && 'action' in args) {
          this.logLessonChoice(guideVideoTool.parameters.properties.action.enum.find((value) => value === args.action) ?? 'invalid', 'intent' in args ? args.intent : undefined, result.accepted);
        }
        if (result.accepted && args && typeof args === 'object' && 'action' in args && args.action === 'continue') {
          // A reply declining the summary cannot also answer the upcoming question.
          this.lastUserTurnText = '';
          this.userSpokeInTurn = false;
        }
        this.replyToLiveTool(id, GUIDE_VIDEO_TOOL, result);
      }).catch(() => {
        void this.close('VOICE_FAILED');
      })
    );
  }

  private startLiveTurn(phase: LiveTurnPhase) {
    if (this.liveTurn || this.farewellTimer) return;
    this.liveTurn = {
      started: Date.now(),
      phase,
      timer: setTimeout(() => this.recoverLiveTurn(), LIVE_TURN_TIMEOUT_MS),
    };
    this.send({ liveTurnPending: true });
  }

  private clearLiveTurn() {
    clearTimeout(this.liveTurn?.timer);
    this.liveTurn = undefined;
  }

  private completeLiveTurnAfterGrace() {
    const turn = this.liveTurn;
    if (!turn || turn.phase === 'waiting_for_turn_complete') return;
    clearTimeout(turn.timer);
    turn.phase = 'waiting_for_turn_complete';
    turn.timer = setTimeout(() => {
      console.warn('[voice:live] missing turnComplete', {
        phase: turn.phase,
        elapsedMs: Date.now() - turn.started,
        colo: this.colo ?? 'local',
      });
      void this.receive(JSON.stringify({ serverContent: { turnComplete: true } }));
      this.lateLiveCompletion = true;
      this.send({ serverContent: { turnComplete: true } });
    }, LIVE_TURN_COMPLETE_GRACE_MS);
  }

  private recoverLiveTurn() {
    const turn = this.liveTurn;
    const connect = this.connectLive;
    if (!turn || this.closed) return;
    if (this.farewellTimer) return;
    const retry = Boolean(connect) && !this.triedLiveReconnect;
    console.warn('[voice:live] turn timed out', {
      phase: turn.phase,
      elapsedMs: Date.now() - turn.started,
      recovery: retry ? 'reconnect' : 'close',
      resumable: Boolean(this.liveResumeHandle),
      colo: this.colo ?? 'local',
    });
    if (!connect || !retry) {
      void this.close('VOICE_TURN_TIMEOUT');
      return;
    }

    this.triedLiveReconnect = true;
    this.track(this.resetLiveUpstream());
  }

  private async resetLiveUpstream() {
    const connect = this.connectLive;
    if (!connect || this.closed) return;
    this.reconnectingLive = true;
    this.ready = false;
    this.clearLiveTurn();
    this.voiceBudget?.finish();
    this.liveHasAudio = false;
    this.lateLiveCompletion = false;
    this.lastUserTurnText = '';
    this.lastAssistantTurnText = '';
    this.turnHadAssistantOutput = false;
    this.pendingInput = [];
    this.pendingOutput = [];
    const upstream = this.upstream;
    this.upstream = undefined;
    upstream?.close();
    this.liveReconnectTimer = setTimeout(
      () => this.failLiveRecovery('setup_timeout'),
      LIVE_RECONNECT_TIMEOUT_MS
    );
    try {
      await connect(this.liveResumeHandle);
    } catch {
      void this.failLiveRecovery('connection_failed');
    }
  }

  private failLiveRecovery(reason: string) {
    if (this.closed) return;
    console.warn('[voice:live] recovery failed', {
      reason,
      colo: this.colo ?? 'local',
    });
    return this.close(this.liveModeOpening ? 'VOICE_FAILED' : 'VOICE_TURN_TIMEOUT');
  }

  private async openLive(key: string, setup: object, handle?: string) {
    const upstream = await openGeminiSocket(key, this.connecting.signal);
    if (this.closed) {
      upstream.close();
      return;
    }
    this.upstream = upstream;
    try {
      upstream.binaryType = 'arraybuffer';
    } catch {
      /* Already configured before accept() on Cloudflare Workers. */
    }
    upstream.addEventListener('message', ({ data }) => {
      void this.receive(data, upstream);
    });
    const upstreamClosed = (event: Event) => {
      if (this.upstream !== upstream || this.closed) return;
      const closeEvent = event as Partial<CloseEvent>;
      const closeCode =
        typeof closeEvent.code === 'number' ? closeEvent.code : undefined;
      const closeReason =
        typeof closeEvent.reason === 'string' && closeEvent.reason
          ? closeEvent.reason.slice(0, 240)
          : undefined;
      if (!this.farewellTimer && !this.closed) {
        console.error('[voice:live] upstream closed', {
          type: event?.type || 'close',
          code: closeCode,
          reason: closeReason,
          ready: this.ready,
          colo: this.colo,
        });
        this.track(
          runWithDbScope(() =>
            recordSystemError({
              source: 'voice',
              severity: 'error',
              code: closeCode
                ? `GEMINI_WS_${closeCode}`
                : `GEMINI_WS_${String(event?.type || 'CLOSED').toUpperCase()}`,
              title: `Gemini Live 上游断开 (${closeCode ?? event?.type ?? 'close'})`,
              message:
                closeReason ||
                `Upstream WebSocket ${event?.type || 'close'} (ready=${this.ready}, colo=${this.colo ?? 'local'})`,
              context: {
                mode: this.mode,
                ready: this.ready,
                closeCode,
                closeReason,
                eventType: event?.type || 'close',
                colo: this.colo ?? 'local',
              },
            })
          ).catch(() => undefined)
        );
      }
      if (this.reconnectingLive) void this.failLiveRecovery('upstream_closed');
      else void this.close(this.farewellTimer ? 'USER_REQUESTED_END' : 'VOICE_FAILED');
    };
    upstream.addEventListener('close', upstreamClosed);
    upstream.addEventListener('error', upstreamClosed);
    this.forward({
      setup: { ...setup, sessionResumption: handle ? { handle } : {} },
    });
  }

  private async receive(raw: unknown, upstream = this.upstream) {
    if (this.closed) return;
    try {
      let text: string;
      if (typeof raw === 'string') {
        text = raw;
      } else if (typeof Blob !== 'undefined' && raw instanceof Blob) {
        text = await raw.text();
      } else if (raw instanceof ArrayBuffer) {
        text = new TextDecoder().decode(raw);
      } else if (ArrayBuffer.isView(raw)) {
        text = new TextDecoder().decode(raw);
      } else {
        throw new TypeError(`Unsupported Gemini WebSocket payload: ${typeof raw}`);
      }
      if (this.closed || upstream !== this.upstream) return;
      const message = JSON.parse(text);
      const resume = message.sessionResumptionUpdate;
      if (resume?.resumable && typeof resume.newHandle === 'string' && resume.newHandle) {
        this.liveResumeHandle = resume.newHandle;
      }
      const content = message.serverContent;
      const hasOutput = Boolean(content?.modelTurn || content?.outputTranscription);
      if (hasOutput || content?.generationComplete) this.lateLiveCompletion = false;
      if (this.lateLiveCompletion && content?.turnComplete && !content.interrupted) {
        this.lateLiveCompletion = false;
        // The upstream can still send its original marker after local completion.
        return;
      }
      this.voiceBudget?.observe(message);
      const toolCall = Array.isArray(message.toolCall?.functionCalls)
        ? message.toolCall.functionCalls.find(
            (call: { name?: string; id?: string } | null) =>
              (call?.name === END_VOICE_TOOL || call?.name === GUIDE_VIDEO_TOOL) &&
              typeof call.id === 'string'
          )
        : undefined;
      if (message.setupComplete && !this.ready) {
        this.ready = true;
        if (this.reconnectingLive) {
          clearTimeout(this.liveReconnectTimer);
          this.reconnectingLive = false;
          console.info('[voice:live] recovery complete', {
            requestedResumption: Boolean(this.liveResumeHandle),
            colo: this.colo ?? 'local',
          });
          this.send({
            liveTurnRecovered: true,
            serverContent: { interrupted: true, turnComplete: true },
          });
          const opening = this.liveModeOpening;
          this.liveModeOpening = undefined;
          if (opening) {
            if (this.voiceBudget) await this.voiceBudget.text(opening);
            else this.forwardVoice(opening);
          }
        } else this.send({ setupComplete: {} });
      } else if (this.meter?.started && toolCall) {
        if (toolCall.name === GUIDE_VIDEO_TOOL && this.guide) {
          this.handleGuideTool(toolCall.id, toolCall.args);
        } else if (toolCall.name === END_VOICE_TOOL) {
          const intent = toolCall.args?.intent;
          const approved =
            !shouldBlockPrematureEnd(this.lastAssistantTurnText, this.lastUserTurnText, this.guide?.phase === 'continue') &&
            (!this.guide?.active || this.guide.canHangUp(intent, !!this.lastUserTurnText.trim()));
          this.logLessonChoice('end', intent, approved);
          if (approved) this.startFarewell(toolCall.id);
          else {
            this.clearLiveTurn();
            this.replyToLiveTool(toolCall.id, END_VOICE_TOOL, {
              accepted: false,
              instruction: 'The learner has not clearly asked to end. Continue the current lesson step.',
            });
          }
        }
      } else if (message.goAway) {
        if (this.reconnectingLive) void this.failLiveRecovery('upstream_go_away');
        else if (!this.farewellTimer) this.close('VOICE_FAILED');
      } else if (this.meter?.started && message.serverContent) {
        if (this.reconnectingLive) return;
        if (this.guide?.replayPending) {
          // Forward trailing assistant audio/transcription from the turn that invoked
          // guide_video(replay) until the client actually starts clip playback.
          if (this.guide.replayPlaying) return;
          const trailing: Record<string, unknown> = {};
          if (content.modelTurn) trailing.modelTurn = content.modelTurn;
          if (content.outputTranscription) {
            trailing.outputTranscription = content.outputTranscription;
          }
          if (content.generationComplete) {
            trailing.generationComplete = content.generationComplete;
          }
          if (content.turnComplete) trailing.turnComplete = content.turnComplete;
          if (!Object.keys(trailing).length) return;
          const data = { serverContent: trailing };
          if (this.meter.paid) this.send(data);
          else if (this.pendingOutput.length < MAX_PENDING_OUTPUT) this.pendingOutput.push(data);
          return;
        }
        if (hasOutput || content.generationComplete || content.turnComplete)
          this.liveHasAudio = false;
        if (content.turnComplete || content.interrupted) this.clearLiveTurn();
        else if (hasOutput || content.generationComplete) {
          this.startLiveTurn('generating');
          if (content.generationComplete) this.completeLiveTurnAfterGrace();
          else if (this.liveTurn?.phase !== 'waiting_for_turn_complete' && this.liveTurn)
            this.liveTurn.phase = 'generating';
        }
        const data = { serverContent: content };
        if (this.meter.paid) this.send(data);
        else if (this.pendingOutput.length < MAX_PENDING_OUTPUT) this.pendingOutput.push(data);
        if (typeof content.inputTranscription?.text === 'string') {
          this.lastUserTurnText += content.inputTranscription.text;
        }
        if (typeof content.outputTranscription?.text === 'string') {
          this.lastAssistantTurnText += content.outputTranscription.text;
        }
        if (content.modelTurn || content.outputTranscription) {
          this.turnHadAssistantOutput = true;
        }
        if (this.farewellTimer) {
          this.farewellOutput ||= Boolean(
            content.modelTurn || content.outputTranscription
          );
          if (
            this.farewellOutput &&
            (content.generationComplete || content.turnComplete)
          ) {
            this.farewellComplete = true;
            if (this.meter.paid) this.close('USER_REQUESTED_END');
          }
        } else if (content.turnComplete || content.interrupted) {
          console.info('[voice:live] serverTurnEnd', {
            turnComplete: Boolean(content.turnComplete),
            generationComplete: Boolean(content.generationComplete),
            interrupted: Boolean(content.interrupted),
            userTextLen: this.lastUserTurnText.length,
            hadOutput: this.turnHadAssistantOutput,
            totalTokens: message.usageMetadata?.totalTokenCount,
          });
          this.lastUserTurnText = '';
          this.lastAssistantTurnText = '';
          this.userSpokeInTurn = false;
          this.turnHadAssistantOutput = false;
        } else if (content.generationComplete) {
          console.info('[voice:live] generationComplete', {
            userTextLen: this.lastUserTurnText.length,
            hadOutput: this.turnHadAssistantOutput,
          });
        }
      }
    } catch (error) {
      if (this.closed || upstream !== this.upstream) return;
      console.error('[voice:live] receive failed', {
        type: error instanceof Error ? error.name : 'unknown',
        message: error instanceof Error ? error.message : String(error),
        payloadType: typeof raw,
        isBlob: typeof Blob !== 'undefined' && raw instanceof Blob,
        colo: this.colo,
      });
      this.track(
        runWithDbScope(() =>
          recordSystemError({
            source: 'voice',
            severity: 'error',
            code: 'GEMINI_RECEIVE_ERROR',
            title: 'Gemini Live 响应解析失败',
            error,
            context: {
              mode: this.mode,
              ready: this.ready,
              payloadType: typeof raw,
              isBlob: typeof Blob !== 'undefined' && raw instanceof Blob,
              colo: this.colo ?? 'local',
            },
          })
        ).catch(() => undefined)
      );
      if (this.reconnectingLive) void this.failLiveRecovery('invalid_response');
      else void this.close('VOICE_FAILED');
    }
  }
}

const sessions = new WeakMap<VoicePeer, VoiceSocket>();

export default defineWebSocketHandler({
  upgrade(request) {
    const origin = request.headers.get('origin') || '';
    if (!isTrustedVoiceOrigin(origin, request.url))
      return new Response(null, { status: 403 });
    return (
      enforceMinIntervalRateLimit(request, {
        intervalMs: 100,
        burst: 3,
        keyPrefix: 'voice-upgrade',
      }) ?? undefined
    );
  },
  open(peer) {
    // Nitro exposes the deployment's bindings outside the TanStack request handler.
    const globals = globalThis as typeof globalThis & {
      __env__?: unknown;
      __CF_ENV__?: unknown;
    };
    if (globals.__env__) globals.__CF_ENV__ = globals.__env__;
    const request = peer.request as Request & {
      waitUntil?: (task: Promise<unknown>) => void;
    };
    const cfCtx = (
      peer as { context?: { cloudflare?: { context?: { waitUntil?: (task: Promise<unknown>) => void } } } }
    ).context?.cloudflare?.context;
    const peerWaitUntil = (
      peer as { waitUntil?: (task: Promise<unknown>) => void }
    ).waitUntil;
    const waitUntil =
      typeof cfCtx?.waitUntil === 'function'
        ? cfCtx.waitUntil.bind(cfCtx)
        : typeof peerWaitUntil === 'function'
          ? peerWaitUntil.bind(peer)
          : typeof request.waitUntil === 'function'
            ? request.waitUntil.bind(request)
            : undefined;
    const colo = (request as Request & { cf?: { colo?: string } }).cf?.colo;
    sessions.set(
      peer,
      new VoiceSocket(peer, request.headers.get('origin') || '', waitUntil, colo)
    );
  },
  async message(peer, message) {
    await runWithDbScope(() => sessions.get(peer)?.message(message.text()));
  },
  async close(peer) {
    const session = sessions.get(peer);
    sessions.delete(peer);
    await session?.close();
  },
  async error(peer) {
    const session = sessions.get(peer);
    sessions.delete(peer);
    await session?.close('VOICE_FAILED');
  },
});
