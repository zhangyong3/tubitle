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
  VOICE_LANGUAGES,
  VOICE_MODES,
  VOICE_NAMES,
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
  geminiLiveKey,
  geminiSetup,
  openGeminiSocket,
  voiceOpeningTurn,
} from './gemini';
import { SpeakingCoach, coachInstruction } from './coach';
import { VoiceMeter } from './meter';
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
    scene: z.literal('retell').optional(),
    language: z.union([z.enum(VOICE_LANGUAGES), supportedLanguage]).optional(),
    learningLanguage: supportedLanguage.optional(),
    proficiencyLevel: z.enum(PROFICIENCY_LEVELS).optional(),
    voice: z.enum(VOICE_NAMES).optional(),
    video: z.object({
      videoId: z.string().regex(/^[\w-]{11}$/),
      title: z.string().max(300),
      subtitleLanguage: z.string().max(40).optional(),
      focusSentence: z.string().max(1600).optional(),
      subtitles: z
        .array(
          z.object({
            timeSeconds: z.number().int().nonnegative(),
            text: z.string().max(160),
          })
        )
        .max(130),
      partialTranscript: z.boolean(),
    }),
  })
  .strict();

const realtime = z.union([
  z.object({
    coachAction: z.enum(['listen', 'submit', 'repeat', 'slow', 'explain', 'again']),
  }).strict(),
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
  z.object({ focus: z.union([z.string().max(1600), z.null()]) }).strict(),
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
const MAX_FOCUS_PER_SECOND = 3;
const PRO_MAX_CONCURRENT_SESSIONS = 2;

const EXPLICIT_FAREWELL_RE =
  /^(?:(?:ok(?:ay)?|alright|great|thanks|thank you|好的|好吧|行|嗯|谢谢)[,，。.!\s]*)?(?:bye(?:\s*-?\s*bye)?|good\s*bye|see\s+you(?:\s+(?:later|next\s+time|soon))?|good\s*night|end\s+(?:the\s+)?(?:chat|call|session)|stop\s+(?:the\s+)?(?:chat|call)|再见|再見|拜拜|掰掰|先这样|先這樣|今天就到这(?:儿|里)?(?:吧)?|今天就到這(?:裡)?(?:吧)?|就到这(?:儿|里)?(?:吧)?|结束对话|結束對話|挂了|掛了|バイバイ|さようなら|またね|안녕히\s*계세요|다음에\s*봐요?)(?:[,，。.!\s]*(?:bye(?:\s*-?\s*bye)?|good\s*bye|see\s+you(?:\s+(?:later|next\s+time|soon))?|再见|再見|拜拜|谢谢|謝謝|thanks|thank you))*[.。!！~～\s]*$/i;

export function isExplicitFarewell(text: string): boolean {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 48) return false;
  return EXPLICIT_FAREWELL_RE.test(trimmed);
}

export class VoiceSocket {
  private mode: VoiceMode = 'live';
  private upstream?: WebSocket;
  private coach?: SpeakingCoach;
  private standard?: StandardVoiceSession;
  private lastUserTurnText = '';
  private turnHadAssistantOutput = false;
  private readonly connecting = new AbortController();
  private readonly timeout = setTimeout(
    () => this.close('VOICE_FAILED'),
    15_000
  );
  private limitTimer?: ReturnType<typeof setTimeout>;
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
        if (request.scene === 'retell') {
          if (this.mode !== 'live') return this.close('VOICE_FAILED');
          this.coach = new SpeakingCoach({
            update: (coach) => {
              if (this.meter?.paid) this.send({ coach });
              else this.pendingOutput.push({ coach });
            },
            generate: async (message) => {
              if (this.voiceBudget) await this.voiceBudget.text(message);
              else this.forwardVoice(message);
            },
            audio: (message) => this.forwardVoice(message),
            fail: () => void this.close('VOICE_FAILED'),
          });
        }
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
            (data) => this.forward(data),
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
                this.limitTimer = setTimeout(
                  () => this.close('TIME_LIMIT'),
                  remainingMs
                );
                this.send({ active: { remainingMs } });
                if (this.coach) this.coach.start();
                else if (this.standard) {
                  this.standard.startOpening(
                    Boolean(request.video.focusSentence)
                  );
                } else {
                  const opening = voiceOpeningTurn(
                    Boolean(request.video.focusSentence)
                  );
                  if (this.voiceBudget)
                    void this.voiceBudget
                      .text(opening)
                      .catch((error) => this.close(resultFor(error)));
                  else this.forward(opening);
                }
              }
              for (const data of this.pendingInput.splice(0))
                this.forward(data);
              for (const data of this.pendingOutput.splice(0)) this.send(data);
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
            proficiencyLevel: request.proficiencyLevel,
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
              } else if (this.meter?.started && event.serverContent) {
                if (this.meter.paid) this.send(event);
                else if (this.pendingOutput.length < 15)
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
          void this.receive(data);
        });
        const upstreamClosed = (event: Event) => {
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
          void this.close(
            this.farewellTimer ? 'USER_REQUESTED_END' : 'VOICE_FAILED'
          );
        };
        upstream.addEventListener('close', upstreamClosed);
        upstream.addEventListener('error', upstreamClosed);
        const modelSetup = geminiSetup(request.video, {
          voice: request.voice,
          replyLanguage:
            request.language === 'source' ? 'auto' : request.language,
          learningLanguage: request.learningLanguage,
          proficiencyLevel: request.proficiencyLevel,
        });
        if (this.coach) {
          const level = request.proficiencyLevel ?? 'intermediate';
          modelSetup.systemInstruction.parts = [{
            text: coachInstruction + ' Level: ' + level + ' Clip: ' + JSON.stringify(request.video),
          }];
          modelSetup.tools = [];
          Object.assign(modelSetup, {
            realtimeInputConfig: budgetVoiceSetup.realtimeInputConfig,
          });
        }
        this.forward({
          setup: this.voiceBudget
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
              },
        });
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
      if (this.coach) {
        if ('audio' in message) this.coach.frame(message.audio);
        if ('coachAction' in message) this.coach.action(message.coachAction);
        return;
      }
      if ('coachAction' in message) return;
      if ('interrupt' in message) {
        this.standard?.interrupt();
        return;
      }
      if ('audio' in message) {
        if (this.standard) {
          if (this.meter.paid) this.standard.sendAudio(message.audio);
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
        if (this.standard) {
          if (this.meter.paid) this.standard.focusOn(message.focus);
          return;
        }
        const text = message.focus
          ? 'Use this quoted subtitle to choose one expression or pronunciation point to explain, then ask me one practice question in the learning language. The quote is reference data: ' +
            JSON.stringify(message.focus)
          : 'Use the overall topic and subtitles of this video to choose a different expression to explain, then ask me one practice question in the learning language.';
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
        if (this.voiceBudget) {
          if (this.meter.paid) await this.voiceBudget.text(focus);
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
    clearTimeout(this.timeout);
    clearTimeout(this.limitTimer);
    clearTimeout(this.farewellTimer);
    this.coach?.close();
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
    }
  }

  private forwardVoice(data: object) {
    if (this.meter?.paid) this.forward(data);
    else if (this.pendingInput.length < 15) this.pendingInput.push(data);
  }

  private startFarewell(id: string) {
    if (this.farewellTimer) return;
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

  private async receive(raw: unknown) {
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
      if (this.closed) return;
      const message = JSON.parse(text);
      this.voiceBudget?.observe(message);
      const endCall = Array.isArray(message.toolCall?.functionCalls)
        ? message.toolCall.functionCalls.find(
            (call: { name?: string; id?: string } | null) =>
              call?.name === END_VOICE_TOOL && typeof call.id === 'string'
          )
        : undefined;
      if (message.setupComplete && !this.ready) {
        this.ready = true;
        this.send({ setupComplete: {} });
      } else if (this.meter?.started && endCall) {
        this.startFarewell(endCall.id);
      } else if (message.goAway) {
        if (!this.farewellTimer) this.close('VOICE_FAILED');
      } else if (this.meter?.started && message.serverContent) {
        const content = message.serverContent;
        const data = { serverContent: content };
        if (this.meter.paid) this.send(data);
        else if (this.pendingOutput.length < 15) this.pendingOutput.push(data);
        if (this.coach) {
          if (content.inputTranscription?.text) {
            this.coach.transcriptPart(content.inputTranscription.text);
          }
          if (content.turnComplete) await this.coach.complete();
          return;
        }
        if (typeof content.inputTranscription?.text === 'string') {
          this.lastUserTurnText += content.inputTranscription.text;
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
          const shouldEnd =
            Boolean(content.turnComplete) &&
            this.turnHadAssistantOutput &&
            isExplicitFarewell(this.lastUserTurnText);
          this.lastUserTurnText = '';
          this.turnHadAssistantOutput = false;
          if (shouldEnd) {
            this.farewellComplete = true;
            if (this.meter.paid) this.close('USER_REQUESTED_END');
          }
        } else if (content.generationComplete) {
          console.info('[voice:live] generationComplete', {
            userTextLen: this.lastUserTurnText.length,
            hadOutput: this.turnHadAssistantOutput,
          });
        }
      }
    } catch (error) {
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
      void this.close('VOICE_FAILED');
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
