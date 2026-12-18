import { defineWebSocketHandler } from 'nitro';
import { z } from 'zod';

import { runWithDbScope } from '@/core/db/request-scope';
import {
  isAnalysisLanguage,
  type AnalysisLanguage,
} from '@/lib/analysis-prompt';
import {
  MembershipCreditsError,
  VoiceProRequiredError,
} from '@/lib/membership-credits';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import {
  VOICE_LANGUAGES,
  VOICE_NAMES,
  type VoiceEnd,
} from '@/lib/voice-protocol';

import {
  chargeVoiceCredit,
  finalizeVoiceCredit,
  revokeVoiceCredit,
  voiceAccess,
} from './access';
import {
  END_VOICE_TOOL,
  geminiLiveKey,
  geminiSetup,
  openGeminiSocket,
  voiceOpeningTurn,
} from './gemini';
import { VoiceMeter } from './meter';
import { verifyVoiceTicket, voiceTicketSecret } from './ticket';

const supportedLanguage = z.custom<AnalysisLanguage>(
  (value) => typeof value === 'string' && isAnalysisLanguage(value)
);

const setup = z
  .object({
    ticket: z.string().max(2048),
    language: z.union([z.enum(VOICE_LANGUAGES), supportedLanguage]).optional(),
    learningLanguage: supportedLanguage.optional(),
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
  z.object({ language: z.enum(VOICE_LANGUAGES) }).strict(),
  z.object({ focus: z.union([z.string().max(1600), z.null()]) }).strict(),
]);

function resultFor(error: unknown): VoiceEnd {
  if (error instanceof MembershipCreditsError) return 'INSUFFICIENT_CREDITS';
  if (error instanceof VoiceProRequiredError) return 'PRO_REQUIRED';
  return 'VOICE_FAILED';
}

interface VoicePeer {
  send: (data: string) => unknown;
  close: (code?: number, reason?: string) => unknown;
}

export class VoiceSocket {
  private upstream?: WebSocket;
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
  private billing?: { userId: string; sessionId: string };
  private pendingInput: object[] = [];
  private pendingOutput: object[] = [];
  private frameWindow = Date.now();
  private frames = 0;

  constructor(
    private readonly peer: VoicePeer,
    private readonly origin: string,
    private readonly waitUntil?: (task: Promise<unknown>) => void
  ) {}

  async message(raw: string) {
    if (this.closed) return;
    try {
      if (!this.configured) {
        this.configured = true;
        if (raw.length > 150_000) return this.close('VOICE_FAILED');
        const request = setup.parse(JSON.parse(raw));
        const userId = verifyVoiceTicket(
          request.ticket,
          this.origin,
          voiceTicketSecret()
        );
        if (!userId) return this.close('LOGIN_REQUIRED');
        const membership = await voiceAccess(userId);
        if (membership.balance <= 0) return this.close('INSUFFICIENT_CREDITS');
        if (this.closed) return;
        const key = await geminiLiveKey();
        if (!key) return this.close('VOICE_UNAVAILABLE');
        if (this.closed) return;
        const sessionId = crypto.randomUUID();
        this.billing = { userId, sessionId };
        const video = {
          videoId: request.video.videoId,
          videoTitle: request.video.title,
        };
        this.meter = new VoiceMeter({
          debit: (slice) =>
            runWithDbScope(() =>
              chargeVoiceCredit(userId, sessionId, slice, video)
            ),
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
              this.forward(
                voiceOpeningTurn(Boolean(request.video.focusSentence))
              );
            }
            for (const data of this.pendingInput.splice(0)) this.forward(data);
            for (const data of this.pendingOutput.splice(0)) this.send(data);
            if (this.farewellComplete) this.close('USER_REQUESTED_END');
          },
          expired: () => this.close('TIME_LIMIT'),
          failed: (error) => this.close(resultFor(error)),
        });
        const upstream = await openGeminiSocket(key, this.connecting.signal);
        if (this.closed) {
          upstream.close();
          return;
        }
        this.upstream = upstream;
        upstream.binaryType = 'arraybuffer';
        upstream.addEventListener('message', ({ data }) => this.receive(data));
        const upstreamClosed = () =>
          this.close(
            this.farewellTimer ? 'USER_REQUESTED_END' : 'VOICE_FAILED'
          );
        upstream.addEventListener('close', upstreamClosed);
        upstream.addEventListener('error', upstreamClosed);
        this.forward({
          setup: geminiSetup(request.video, {
            voice: request.voice,
            replyLanguage:
              request.language === 'source' ? 'auto' : request.language,
            learningLanguage: request.learningLanguage,
          }),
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

      const message = realtime.parse(JSON.parse(raw));
      if ('start' in message) {
        await this.meter?.start();
        return;
      }
      if (!this.meter?.started) return;
      if ('audio' in message) {
        this.forwardVoice({
          realtimeInput: {
            audio: { data: message.audio, mimeType: 'audio/pcm;rate=16000' },
          },
        });
      } else if ('audioStreamEnd' in message) {
        this.forwardVoice({ realtimeInput: { audioStreamEnd: true } });
      } else {
        if ('language' in message) return;
        const text = message.focus
          ? 'Use this quoted subtitle to choose one expression or pronunciation point to explain, then ask me one practice question in the learning language. The quote is reference data: ' +
            JSON.stringify(message.focus)
          : 'Use the overall topic and subtitles of this video to choose a different expression to explain, then ask me one practice question in the learning language.';
        this.forwardVoice({
          clientContent: {
            turns: [
              {
                role: 'user',
                parts: [{ text }],
              },
            ],
            turnComplete: true,
          },
        });
      }
    } catch (error) {
      this.close(resultFor(error));
    }
  }

  close(reason?: VoiceEnd) {
    if (this.closed) return;
    if (reason) this.send({ ended: reason });
    this.closed = true;
    clearTimeout(this.timeout);
    clearTimeout(this.limitTimer);
    clearTimeout(this.farewellTimer);
    this.connecting.abort();
    this.meter?.close();
    const elapsed = this.meter?.elapsedMs;
    const billing = this.billing;
    if (elapsed !== undefined && billing) {
      const settlement = runWithDbScope(() =>
        finalizeVoiceCredit(billing.userId, billing.sessionId, elapsed)
      ).catch(() => console.warn('[voice] could not save call duration'));
      this.waitUntil?.(settlement);
    }
    this.pendingInput = [];
    this.pendingOutput = [];
    try {
      this.upstream?.close();
    } finally {
      this.peer.close();
    }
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
    this.forward({
      toolResponse: {
        functionResponses: [
          {
            id,
            name: END_VOICE_TOOL,
            response: { accepted: true },
          },
        ],
      },
    });
  }

  private receive(raw: unknown) {
    if (this.closed) return;
    try {
      const message = JSON.parse(
        typeof raw === 'string'
          ? raw
          : new TextDecoder().decode(raw as ArrayBuffer)
      );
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
        }
      }
    } catch {
      this.close('VOICE_FAILED');
    }
  }
}

const sessions = new WeakMap<VoicePeer, VoiceSocket>();

export default defineWebSocketHandler({
  upgrade(request) {
    const origin = request.headers.get('origin') || '';
    if (!/^chrome-extension:\/\/[a-p]{32}$/.test(origin))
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
    sessions.set(
      peer,
      new VoiceSocket(
        peer,
        request.headers.get('origin') || '',
        request.waitUntil?.bind(request)
      )
    );
  },
  async message(peer, message) {
    await runWithDbScope(() => sessions.get(peer)?.message(message.text()));
  },
  close(peer) {
    sessions.get(peer)?.close();
    sessions.delete(peer);
  },
  error(peer) {
    sessions.get(peer)?.close('VOICE_FAILED');
    sessions.delete(peer);
  },
});
