import { afterEach, expect, it, vi } from "vitest";
import { GeminiLiveSession } from "./gemini-live-session";
import { DEFAULT_SETTINGS } from "./shared/settings";

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("waits before streaming, handles barge-in, and releases recording on disconnect", async () => {
  const track = { enabled: true, stop: vi.fn(), addEventListener: vi.fn() };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const alternate = { enabled: true, stop: vi.fn(), addEventListener: vi.fn(), label: "USB microphone", getSettings: () => ({ deviceId: "usb" }) };
  const alternateStream = { getTracks: () => [alternate], getAudioTracks: () => [alternate] };
  const playback = { connect: vi.fn(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn(), onended: () => {}, playbackRate: { value: 1 } };
  const recordingTrack = { stop: vi.fn() };
  const recordingDestination = { stream: { getTracks: () => [recordingTrack] } };
  const micConnect = vi.fn();
  class Recorder extends EventTarget {
    state = "inactive";
    mimeType = "audio/webm;codecs=opus";
    start() { this.state = "recording"; }
    stop() {
      this.state = "inactive";
      this.dispatchEvent(Object.assign(new Event("dataavailable"), { data: new Blob(["recording"]) }));
      this.dispatchEvent(new Event("stop"));
    }
  }
  let audioDuration = 0.01;
  const audio = {
    currentTime: 0,
    sampleRate: 16_000,
    resume: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    audioWorklet: { addModule: vi.fn().mockResolvedValue(undefined) },
    createMediaStreamSource: () => ({ connect: micConnect, disconnect: vi.fn() }),
    createMediaStreamDestination: vi.fn(() => recordingDestination),
    createBuffer: () => ({ duration: audioDuration, getChannelData: () => new Float32Array(1) }),
    createBufferSource: () => playback
  };
  const port = {
    onmessage: (_event: { data: ArrayBuffer }) => undefined as void,
    close: vi.fn(),
    postMessage: vi.fn()
  };
  const socket = {
    readyState: 1,
    bufferedAmount: 0,
    close: vi.fn(),
    send: vi.fn(),
    onopen: () => undefined as void,
    onclose: () => undefined as void,
    onmessage: (_event: { data: string }) => undefined as void
  };
  const getUserMedia = vi.fn().mockResolvedValueOnce(stream).mockResolvedValueOnce(alternateStream);
  vi.stubGlobal("navigator", { mediaDevices: { getUserMedia } });
  vi.stubGlobal("AudioContext", vi.fn(function () { return audio; }));
  vi.stubGlobal("MediaRecorder", Recorder);
  vi.stubGlobal("AudioWorkletNode", vi.fn(function () { return { port, connect: vi.fn(), disconnect: vi.fn() }; }));
  vi.stubGlobal("WebSocket", Object.assign(vi.fn(function () { return socket; }), { OPEN: 1 }));
  const getToken = vi.fn().mockResolvedValue({ ok: true, data: { ticket: "signed-ticket", owner: "alice", balance: 10 } });
  let savedDevice = "";
  let mode: string | undefined;
  let record: boolean | undefined;
  let voice: string | undefined;
  let language: string | undefined;
  let learningLanguage = DEFAULT_SETTINGS.learningLanguage;
  const saveTrace = vi.fn(async (_value: object) => undefined);
  vi.stubGlobal("chrome", {
    runtime: { sendMessage: getToken, getURL: (path: string) => path },
    storage: { local: {
      set: saveTrace,
      get: vi.fn(async () => ({
        voiceMode: mode, voiceMicrophoneDeviceId: savedDevice, voiceRecordByDefault: record, voiceReplyName: voice, voiceReplyLanguage: language,
        settings: { ...DEFAULT_SETTINGS, learningLanguage }
      }))
    } }
  });

  const events = { ready: vi.fn(), active: vi.fn(), disconnected: vi.fn(), speaking: vi.fn(), transcript: vi.fn(), input: vi.fn(), ended: vi.fn(), recording: vi.fn(), recorded: vi.fn() };
  const inputState = vi.fn();
  const session = new GeminiLiveSession({ ...events, inputState });
  const receive = (message: object) => socket.onmessage({ data: JSON.stringify(message) });
  const audioFrame = () => port.onmessage({ data: new ArrayBuffer(2) });
  const video = { videoId: "abcdefghijk", title: "Example", subtitles: [], partialTranscript: false };
  await session.connect(video);
  expect(getToken).toHaveBeenCalledWith({ type: "VOICE_TICKET" });
  socket.onopen();
  expect(JSON.parse(socket.send.mock.calls[0]![0])).toEqual({
    ticket: "signed-ticket", mode: "standard", video, learningLanguage: "en", targetLanguage: "zh", proficiencyLevel: "B", language: "zh"
  });
  receive({ setupComplete: {} });
  expect(events.ready).toHaveBeenCalledOnce();
  expect(track.enabled).toBe(false);
  audioFrame();
  expect(socket.send).toHaveBeenCalledTimes(1);

  session.startCapture();
  expect(track.enabled).toBe(true);
  expect(socket.send).toHaveBeenCalledTimes(1);
  audioFrame();
  expect(JSON.parse(socket.send.mock.calls[1]![0])).toEqual({ start: true });
  audioFrame();
  expect(socket.send).toHaveBeenCalledTimes(2);
  expect(audio.createMediaStreamDestination).not.toHaveBeenCalled();
  receive({ active: { remainingMs: 900_000, traceId: "test-id" } });
  expect(events.active).toHaveBeenCalledWith(900_000, "alice");
  expect(events.recording).toHaveBeenCalledWith(true);
  expect(micConnect).toHaveBeenCalledWith(recordingDestination);
  audioFrame();
  expect(track.enabled).toBe(true);
  // In standard mode, silence is gated locally (not streamed to ASR).
  expect(socket.send).toHaveBeenCalledTimes(2);
  expect(events.input).toHaveBeenCalledWith(0);
  port.onmessage({ data: new Int16Array(640).fill(60).buffer });
  expect(events.input).toHaveBeenLastCalledWith(0.1);
  const speech = new Int16Array(640);
  for (let i = 0; i < speech.length; i++) speech[i] = Math.round(Math.sin((2 * Math.PI * 250 * i) / 16000) * 2500);
  const silence = new Int16Array(640);
  for (let i = 0; i < 5; i++) port.onmessage({ data: speech.buffer });
  expect(events.input.mock.calls.some(([level]) => level > 0)).toBe(true);
  expect(socket.send.mock.calls.some(([raw]) => "audio" in JSON.parse(raw))).toBe(true);
  for (let i = 0; i < 36; i++) port.onmessage({ data: silence.buffer });
  const sent = socket.send.mock.calls.map(([raw]) => JSON.parse(raw));
  expect(sent.filter((message) => message.audioStreamEnd)).toHaveLength(1);
  receive({ voiceInputState: "transcribing" });
  expect(inputState).toHaveBeenLastCalledWith("transcribing");
  receive({ voiceInputState: "retry" });
  expect(inputState).toHaveBeenLastCalledWith("retry");
  // Subsequent silence after utterance end is gated again.
  const countAfterEnd = socket.send.mock.calls.length;
  for (let i = 0; i < 5; i++) port.onmessage({ data: silence.buffer });
  expect(socket.send).toHaveBeenCalledTimes(countAfterEnd);
  receive({ serverContent: {
    inputTranscription: { text: "Hello" },
    outputTranscription: { text: "Hi" },
    modelTurn: { parts: [{ inlineData: { data: "AAA=", mimeType: "audio/pcm" } }] }
  } });
  expect(events.transcript.mock.calls).toEqual([["user", "Hello", true], ["assistant", "Hi", true]]);
  expect(playback.start).toHaveBeenCalledOnce();
  expect(playback.connect).toHaveBeenCalledWith(recordingDestination);
  receive({ serverContent: { interrupted: true } });
  expect(playback.stop).toHaveBeenCalledOnce();

  session.setMuted(true);
  expect(track.enabled).toBe(false);
  audioFrame();
  expect(socket.send).toHaveBeenCalledTimes(countAfterEnd);

  session.setMuted(false);
  expect(track.enabled).toBe(true);
  vi.useFakeTimers();
  audioDuration = 10;
  receive({ serverContent: { modelTurn: { parts: [{ inlineData: { data: "AAA=", mimeType: "audio/pcm" } }] } } });
  receive({ ended: "USER_REQUESTED_END" });
  socket.onclose();
  expect(events.disconnected).not.toHaveBeenCalled();
  vi.advanceTimersByTime(9000);
  expect(events.ended).not.toHaveBeenCalled();
  playback.onended();
  vi.useRealTimers();
  expect(events.ended).toHaveBeenCalledOnce();
  const debugInfo = JSON.stringify(saveTrace.mock.lastCall![0]);
  expect(debugInfo).toContain("test-id");
  expect(debugInfo).toContain("speech_end");
  expect(debugInfo).not.toMatch(/signed-ticket|Hello|AAA=|"audio":/);
  await Promise.resolve();
  await Promise.resolve();
  expect(events.recorded).toHaveBeenCalledWith(expect.objectContaining({ type: "audio/webm;codecs=opus" }));
  expect(recordingTrack.stop).toHaveBeenCalledOnce();
  expect(track.stop).toHaveBeenCalledOnce();
  expect(audio.close).toHaveBeenCalledOnce();

  savedDevice = "usb";
  mode = "live";
  voice = "Kore";
  language = "ja";
  learningLanguage = "fr";
  record = false;
  getUserMedia.mockResolvedValueOnce(alternateStream);
  const guidedVideo = {
    ...video,
    subtitles: [{ text: "Hi", timeSeconds: 2, clipId: 9, clipDurationMs: 1000 }]
  };
  const replay = vi.fn();
  const replayClosed = vi.fn();
  const next = new GeminiLiveSession({ ...events, replay, replayClosed });
  await next.connect(guidedVideo);
  expect(getUserMedia).toHaveBeenLastCalledWith(expect.objectContaining({
    audio: expect.objectContaining({ deviceId: { exact: "usb" } })
  }));
  socket.onopen();
  expect(JSON.parse(socket.send.mock.lastCall![0])).toEqual({
    ticket: "signed-ticket", mode: "live", video: guidedVideo, guided: false, voice: "Kore", language: "ja", learningLanguage: "fr", targetLanguage: "zh", proficiencyLevel: "B"
  });
  receive({ setupComplete: {} });
  next.startCapture();
  audioFrame();
  receive({ active: { remainingMs: 900_000 } });
  expect(audio.createMediaStreamDestination).toHaveBeenCalledOnce();
  receive({ guidedReplay: { requestId: "unexpected", clipId: 9 } });
  expect(replay).not.toHaveBeenCalled();
  expect(JSON.parse(socket.send.mock.lastCall![0])).toEqual({ guidedPlayback: { requestId: "unexpected", status: "skipped" } });
  next.focusOn(undefined, true);
  expect(JSON.parse(socket.send.mock.lastCall![0])).toEqual({ focus: null, guided: true });
  receive({ liveTurnRecovered: true, serverContent: { interrupted: true, turnComplete: true } });
  receive({ serverContent: { modelTurn: { parts: [{ inlineData: { data: "AAA=", mimeType: "audio/pcm" } }] } } });
  receive({ guidedReplay: { requestId: "clip-1", clipId: 9 } });
  expect(replay).not.toHaveBeenCalled();
  expect(alternate.enabled).toBe(false);
  vi.useFakeTimers();
  playback.onended();
  // Waits briefly for trailing audio chunks before starting clip playback.
  expect(replay).not.toHaveBeenCalled();
  receive({ serverContent: { modelTurn: { parts: [{ inlineData: { data: "AAA=", mimeType: "audio/pcm" } }] } } });
  vi.advanceTimersByTime(350);
  expect(replay).not.toHaveBeenCalled();
  playback.onended();
  vi.advanceTimersByTime(350);
  expect(replay).toHaveBeenCalledWith(expect.objectContaining({ requestId: "clip-1", clipId: 9 }));
  next.reportReplay("clip-1", "playing");
  expect(JSON.parse(socket.send.mock.lastCall![0])).toEqual({ guidedPlayback: { requestId: "clip-1", status: "playing" } });
  receive({ guidedReplayClosed: "clip-1" });
  expect(replayClosed).toHaveBeenCalledWith("clip-1");
  expect(alternate.enabled).toBe(true);
  audioFrame();
  vi.advanceTimersByTime(46_000);
  expect(events.disconnected).not.toHaveBeenCalled();
  vi.useRealTimers();
  next.close();

  const builtIn = { ...alternate, stop: vi.fn(), label: "MacBook Microphone", getSettings: () => ({ deviceId: "internal" }) };
  const builtInStream = { getTracks: () => [builtIn], getAudioTracks: () => [builtIn] };
  savedDevice = "";
  language = "unknown";
  learningLanguage = "ko";
  vi.stubGlobal("navigator", { mediaDevices: {
    getUserMedia,
    enumerateDevices: vi.fn().mockResolvedValue([
      { kind: "audioinput", deviceId: "usb", label: "USB microphone" },
      { kind: "audioinput", deviceId: "internal", label: "MacBook Microphone" }
    ])
  } });
  getUserMedia.mockResolvedValueOnce(alternateStream).mockResolvedValueOnce(builtInStream);
  const first = new GeminiLiveSession(events);
  await first.connect(video);
  socket.onopen();
  expect(JSON.parse(socket.send.mock.lastCall![0])).toEqual({
    ticket: "signed-ticket", mode: "live", video, voice: "Kore", learningLanguage: "ko", targetLanguage: "zh", proficiencyLevel: "B"
  });
  expect(getUserMedia).toHaveBeenLastCalledWith(expect.objectContaining({
    audio: expect.objectContaining({ deviceId: { exact: "internal" } })
  }));
  first.close();
});
