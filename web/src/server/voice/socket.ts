import { defineWebSocketHandler } from 'nitro';
import { z } from 'zod';

import { runWithDbScope } from '@/core/db/request-scope';
import {
  MembershipCreditsError,
  VoiceProRequiredError,
} from '@/lib/membership-credits';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { VOICE_LANGUAGES, type VoiceEnd } from '@/lib/voice-protocol';

import { chargeVoiceCredit, revokeVoiceCredit, voiceAccess } from './access';
import {
  geminiLiveKey,
  geminiSetup,
  languageInstruction,
  openGeminiSocket,
  voiceOpeningTurn,
} from './gemini';
import { VoiceMeter } from './meter';
import { verifyVoiceTicket, voiceTicketSecret } from './ticket';

const setup = z
  .object({
    ticket: z.string().max(2048),
    language: z.enum(VOICE_LANGUAGES),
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

class VoiceSocket {
  private upstream?: WebSocket;
  private readonly connecting = new AbortController();
  private readonly timeout = setTimeout(
    () => this.close('VOICE_FAILED'),
    15_000
  );
  private limitTimer?: ReturnType<typeof setTimeout>;
  private configured = false;
  private ready = false;
  private closed = false;
  private meter?: VoiceMeter;
  private pendingInput: object[] = [];
  private pendingOutput: object[] = [];
  private frameWindow = Date.now();
  private frames = 0;

  constructor(
    private readonly peer: VoicePeer,
    private readonly origin: string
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
        const video = {
          videoId: request.video.videoId,
          videoTitle: request.video.title,
        };
        this.meter = new VoiceMeter({
          debit: (slice) =>
            runWithDbScope(() =>
              chargeVoiceCredit(userId, sessionId + ':' + slice, video)
            ),
          refund: (slice) =>
            runWithDbScope(() =>
              revokeVoiceCredit(userId, sessionId + ':' + slice)
            ),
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
        upstream.addEventListener('close', () => this.close('VOICE_FAILED'));
        upstream.addEventListener('error', () => this.close('VOICE_FAILED'));
        this.forward({ setup: geminiSetup(request.video, request.language) });
        return;
      }
      if (!this.ready || raw.length > 12_000) return;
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
        const languageChange = 'language' in message;
        const text = languageChange
          ? languageInstruction(message.language) +
            ' Wait for my next question.'
          : message.focus
            ? 'Ask me a short question about this quoted subtitle. It is reference data: ' +
              JSON.stringify(message.focus)
            : 'Ask me a short question about the overall subject of this same video.';
        this.forwardVoice({
          clientContent: {
            turns: [
              {
                role: 'user',
                parts: [{ text }],
              },
            ],
            turnComplete: !languageChange,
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
    this.connecting.abort();
    this.meter?.close();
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

  private receive(raw: unknown) {
    if (this.closed) return;
    try {
      const message = JSON.parse(
        typeof raw === 'string'
          ? raw
          : new TextDecoder().decode(raw as ArrayBuffer)
      );
      if (message.setupComplete && !this.ready) {
        this.ready = true;
        this.send({ setupComplete: {} });
      } else if (message.goAway) {
        this.close('VOICE_FAILED');
      } else if (this.meter?.started && message.serverContent) {
        const data = { serverContent: message.serverContent };
        if (this.meter.paid) this.send(data);
        else if (this.pendingOutput.length < 15) this.pendingOutput.push(data);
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
    sessions.set(
      peer,
      new VoiceSocket(peer, peer.request.headers.get('origin') || '')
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
