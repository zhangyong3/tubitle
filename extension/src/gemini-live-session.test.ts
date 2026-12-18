import { afterEach, expect, it, vi } from "vitest";
import { GeminiLiveSession } from "./gemini-live-session";

afterEach(() => vi.unstubAllGlobals());

it("waits before streaming, handles barge-in, and releases recording on disconnect", async () => {
  const track = { enabled: true, stop: vi.fn(), addEventListener: vi.fn() };
  const stream = { getTracks: () => [track], getAudioTracks: () => [track] };
  const alternate = { enabled: true, stop: vi.fn(), addEventListener: vi.fn(), label: "USB microphone", getSettings: () => ({ deviceId: "usb" }) };
  const alternateStream = { getTracks: () => [alternate], getAudioTracks: () => [alternate] };
  const playback = { connect: vi.fn(), start: vi.fn(), stop: vi.fn(), disconnect: vi.fn() };
  const audio = {
    currentTime: 0,
    sampleRate: 16_000,
    resume: vi.fn().mockResolvedValue(undefined),
    close: vi.fn().mockResolvedValue(undefined),
    audioWorklet: { addModule: vi.fn().mockResolvedValue(undefined) },
    createMediaStreamSource: () => ({ connect: vi.fn(), disconnect: vi.fn() }),
    createBuffer: () => ({ duration: 0.01, getChannelData: () => new Float32Array(1) }),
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
  vi.stubGlobal("AudioWorkletNode", vi.fn(function () { return { port, connect: vi.fn(), disconnect: vi.fn() }; }));
  vi.stubGlobal("WebSocket", Object.assign(vi.fn(function () { return socket; }), { OPEN: 1 }));
  const getToken = vi.fn().mockResolvedValue({ ok: true, data: { ticket: "signed-ticket", balance: 10 } });
  vi.stubGlobal("chrome", { runtime: { sendMessage: getToken, getURL: (path: string) => path } });

  const events = { ready: vi.fn(), active: vi.fn(), disconnected: vi.fn(), speaking: vi.fn(), transcript: vi.fn(), input: vi.fn(), microphones: vi.fn() };
  const session = new GeminiLiveSession(events);
  const receive = (message: object) => socket.onmessage({ data: JSON.stringify(message) });
  const audioFrame = () => port.onmessage({ data: new ArrayBuffer(2) });
  const video = { videoId: "abcdefghijk", title: "Example", subtitles: [], partialTranscript: false };
  await session.connect(video, "auto");
  expect(getToken).toHaveBeenCalledWith({ type: "VOICE_TICKET" });
  socket.onopen();
  expect(JSON.parse(socket.send.mock.calls[0]![0])).toEqual({ ticket: "signed-ticket", video, language: "auto" });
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
  receive({ active: { remainingMs: 900_000 } });
  expect(events.active).toHaveBeenCalledWith(900_000);
  audioFrame();
  expect(track.enabled).toBe(true);
  expect(JSON.parse(socket.send.mock.calls[2]![0])).toEqual({ audio: "AAA=" });
  expect(events.input).toHaveBeenCalledWith(0);
  port.onmessage({ data: new Int16Array(640).fill(60).buffer });
  expect(events.input).toHaveBeenLastCalledWith(0.1);
  const speech = new Int16Array(640).fill(2000);
  const silence = new Int16Array(640);
  for (let i = 0; i < 5; i++) port.onmessage({ data: speech.buffer });
  expect(events.input.mock.calls.some(([level]) => level > 0)).toBe(true);
  for (let i = 0; i < 24; i++) port.onmessage({ data: silence.buffer });
  const sent = socket.send.mock.calls.map(([raw]) => JSON.parse(raw));
  expect(sent.filter((message) => message.audioStreamEnd)).toHaveLength(1);
  receive({ serverContent: {
    inputTranscription: { text: "Hello" },
    outputTranscription: { text: "Hi" },
    modelTurn: { parts: [{ inlineData: { data: "AAA=", mimeType: "audio/pcm" } }] }
  } });
  expect(events.transcript.mock.calls).toEqual([["user", "Hello", true], ["assistant", "Hi", true]]);
  expect(playback.start).toHaveBeenCalledOnce();
  receive({ serverContent: { interrupted: true } });
  expect(playback.stop).toHaveBeenCalledOnce();

  session.setMuted(true);
  expect(track.enabled).toBe(false);
  expect(JSON.parse(socket.send.mock.lastCall![0])).toEqual({ audioStreamEnd: true });
  audioFrame();
  expect(socket.send).toHaveBeenCalledTimes(sent.length + 1);

  await session.switchMicrophone("usb");
  expect(getUserMedia).toHaveBeenLastCalledWith(expect.objectContaining({
    audio: expect.objectContaining({ deviceId: { exact: "usb" } })
  }));
  expect(events.microphones).toHaveBeenLastCalledWith([{ id: "usb", label: "USB microphone" }], "usb");
  expect(track.stop).toHaveBeenCalledOnce();
  expect(alternate.enabled).toBe(false);
  session.setMuted(false);
  expect(alternate.enabled).toBe(true);
  socket.onclose();
  expect(events.disconnected).toHaveBeenCalledOnce();
  expect(track.stop).toHaveBeenCalledOnce();
  expect(alternate.stop).toHaveBeenCalledOnce();
  expect(audio.close).toHaveBeenCalledOnce();
});
