import sdk from 'microsoft-cognitiveservices-speech-sdk';
import { WebSocket, WebSocketServer } from 'ws';

import { loadEnvFiles } from '../src/lib/env';
import {
  signAssessment,
  type Word,
} from '../src/server/voice/coach-assessment';

loadEnvFiles();
const { voiceTicketSecret } = await import('../src/server/voice/ticket');
const { getDbConfigs } = await import('../src/modules/config/service');
const settings = await getDbConfigs(true);
const key = settings.voice_tts_api_key ?? process.env.AZURE_SPEECH_KEY;
const region =
  settings.voice_tts_region || process.env.AZURE_SPEECH_REGION || 'japaneast';
const secret = process.env.COACH_SECRET || voiceTicketSecret();
if (!key || !secret)
  throw Error('Missing Azure Speech credentials or coach signing secret');
const server = new WebSocketServer({
  host: '127.0.0.1',
  port: 18102,
  maxPayload: 4096,
});
const seen = new Set<string>();
server.on('listening', () =>
  console.log('Coach assessment listening on 127.0.0.1:18102', region)
);
server.on('connection', (socket, request) => {
  if (request.headers.origin) return socket.close();
  let stream: sdk.PushAudioInputStream | undefined;
  let recognizer: sdk.SpeechRecognizer | undefined;
  let bytes = 0;
  let ended = false;
  const timer = setTimeout(() => socket.terminate(), 48000);
  socket.on('error', () => socket.terminate());
  socket.on('close', () => {
    clearTimeout(timer);
    if (!ended) stream?.close();
    recognizer?.close();
  });
  socket.on('message', (raw, binary) => {
    try {
      if (ended) return;
      if (!stream) {
        const { nonce, signature, reference } = JSON.parse(raw.toString());
        const timestamp = Number(String(nonce).split('.')[0]);
        if (
          typeof nonce !== 'string' ||
          !Number.isFinite(timestamp) ||
          Math.abs(Date.now() - timestamp) > 15000 ||
          seen.has(nonce) ||
          signature !== signAssessment(secret, nonce) ||
          typeof reference !== 'string' ||
          reference.length > 500
        )
          return socket.close();
        seen.add(nonce);
        setTimeout(() => seen.delete(nonce), 31000).unref();
        const config = sdk.SpeechConfig.fromSubscription(key, region);
        config.speechRecognitionLanguage = 'en-US';
        config.requestWordLevelTimestamps();
        config.setProperty(
          sdk.PropertyId.Speech_SegmentationSilenceTimeoutMs,
          '2000'
        );
        const pa = new sdk.PronunciationAssessmentConfig(
          reference,
          sdk.PronunciationAssessmentGradingSystem.HundredMark,
          sdk.PronunciationAssessmentGranularity.Phoneme,
          false
        );
        pa.enableProsodyAssessment = true;
        stream = sdk.AudioInputStream.createPushStream(
          sdk.AudioStreamFormat.getWaveFormatPCM(16000, 16, 1)
        );
        recognizer = new sdk.SpeechRecognizer(
          config,
          sdk.AudioConfig.fromStreamInput(stream)
        );
        pa.applyTo(recognizer);
        recognizer.recognized = (_, event) => {
          if (
            socket.readyState !== WebSocket.OPEN ||
            event.result.reason !== sdk.ResultReason.RecognizedSpeech
          )
            return;
          const raw = event.result.properties.getProperty(
            sdk.PropertyId.SpeechServiceResponse_JsonResult
          );
          const top = JSON.parse(raw || '{}').NBest?.[0];
          const words: Word[] = [];
          for (const w of top?.Words ?? []) {
            const prosody = w.PronunciationAssessment?.Feedback?.Prosody;
            if (
              w.PronunciationAssessment?.ErrorType === 'Omission' ||
              !w.Duration
            )
              continue;
            words.push({
              text: w.Word,
              start: w.Offset / 10000,
              end: (w.Offset + w.Duration) / 10000,
              confidence: prosody?.Break?.UnexpectedBreak?.Confidence ?? 0,
              flat:
                prosody?.Intonation?.ErrorTypes?.includes('Monotone') ?? false,
            });
          }
          socket.send(
            JSON.stringify({
              words,
              score: top?.PronunciationAssessment?.FluencyScore,
            })
          );
        };
        recognizer.canceled = (_, event) =>
          socket.close(event.errorCode ? 1011 : 1000);
        recognizer.sessionStopped = () => socket.close(1000);
        recognizer.startContinuousRecognitionAsync(
          () => {},
          () => socket.close(1011)
        );
      } else if (
        binary &&
        Buffer.isBuffer(raw) &&
        (bytes += raw.length) <= 960000
      ) {
        stream.write(new Uint8Array(raw).buffer);
      } else if (!binary && raw.toString() === 'end') {
        ended = true;
        stream.close();
      } else socket.close();
    } catch {
      socket.close(1011);
    }
  });
});
