import { afterEach, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS } from "../shared/settings";
import type { CaptionSentence } from "../shared/types";
import { cuesToSentences } from "./captions";
import { CAPTION_GUIDE_COMPLETE } from "./caption-guide";

// Exercise the retained account/quota flows independently of the closed public entry.
vi.mock('../shared/service-mode', async (importOriginal) => ({
  ...await importOriginal<typeof import('../shared/service-mode')>(), TUBITLE_SUBTITLE_SERVICE_ENABLED: true,
}));

const fixture = vi.hoisted(() => ({
  storageListeners: [] as Array<(changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void>,
  showTranslationError: vi.fn(),
  switchTranslation: undefined as (() => void) | undefined,
  onLookup: undefined as ((word: string, sentence: CaptionSentence) => void) | undefined,
  lookupWord: vi.fn(),
  setPanelVisible: vi.fn(),
  aiNotice: vi.fn(),
  onAiSubtitles: undefined as (() => void) | undefined,
  panelSeek: undefined as ((index: number) => void) | undefined,
  panelShortcut: undefined as ((shortcut: string) => void) | undefined,
  setOverlayEnabled: vi.fn(),
  destroyOverlay: vi.fn(),
  destroyPanel: vi.fn(),
  setPlaybackActive: vi.fn(),
  setSnapshot: vi.fn(),
  setActive: vi.fn(),
  prefetchVisible: undefined as ((indexes: number[]) => void) | undefined,
  setTranslation: vi.fn(),
  openTab: vi.fn(),
  fetchCaptions: vi.fn(),
  setCaptionsVisible: vi.fn(),
  toggleAutoPause: undefined as (() => boolean) | undefined,
  sendTranslation: vi.fn(),
  sentences: [
    { id: "one", text: "This is the first sentence.", startMs: 0, endMs: 1000 },
    { id: "two", text: "This is the next sentence.", startMs: 1000, endMs: 2000 }
  ]
}));

vi.mock("./player-notice", () => ({
  PlayerNotice: class {
    show = fixture.aiNotice;
    clear() {} attachTo() {} updateVideoBounds() {} localize() {} destroy() {}
  }
}));
vi.mock("./overlay", () => ({
  SubtitleOverlay: class {
    constructor(handlers: { onSwitchTranslation: () => void; onLookup: NonNullable<typeof fixture.onLookup> }) {
      fixture.switchTranslation = handlers.onSwitchTranslation;
      fixture.onLookup = handlers.onLookup;
    }
    setCaptionsVisible = fixture.setCaptionsVisible;
    setEnabled = fixture.setOverlayEnabled;
    setChineseVisible() {}
    setAppearance() {}
    setPosition() {}
    hideSentence() {}
    clearStatus() {}
    showStatus() {}
    attachTo() {}
    updateVideoBounds() {}
    showSentence() {}
    resetAiTranslationEffect() {}
    showTranslation() {}
    showTranslationError = fixture.showTranslationError;
    destroy = fixture.destroyOverlay;
  }
}));
vi.mock("./comments", () => ({
  YouTubeComments: class {
    sync() {}
    localize() {}
    destroy() {}
  }
}));
vi.mock("./auto-pause", async (importOriginal) => ({
  ...await importOriginal<typeof import("./auto-pause")>(),
  AutoPauseControl: class {
    constructor(onToggle: () => boolean) { fixture.toggleAutoPause = onToggle; }
    attachTo() {}
    hide() {}
  }
}));
vi.mock("./learning-panel", () => ({
  PageLearningPanel: class {
    constructor(handlers: { onPrefetch: (indexes: number[]) => void; onSeek: (index: number) => void; onShortcut?: (shortcut: string) => void; onAiSubtitles?: () => void }) {
      fixture.onAiSubtitles = handlers.onAiSubtitles;
      fixture.prefetchVisible = handlers.onPrefetch;
      fixture.panelSeek = handlers.onSeek;
      fixture.panelShortcut = handlers.onShortcut;
    }
    aiSubtitleNotice = fixture.aiNotice;
    setVisible = fixture.setPanelVisible;
    setPlaybackActive = fixture.setPlaybackActive;
    setSnapshot = fixture.setSnapshot;
    openTab = fixture.openTab;
    lookupWord = fixture.lookupWord;
    setActive = fixture.setActive;
    setTranslation = fixture.setTranslation;
    updateLayout() {}
    destroy = fixture.destroyPanel;
  }
}));
vi.mock("./captions", async (importOriginal) => ({
  ...await importOriginal<typeof import("./captions")>(),
  fetchBilingualCaptions: fixture.fetchCaptions
}));
vi.mock("../shared/subtitle-translation", () => ({ requestSubtitleTranslation: fixture.sendTranslation }));

afterEach(() => vi.unstubAllGlobals());

const captions = () => ({ sentences: fixture.sentences, officialTranslations: new Map(), sourceLanguage: "en" });

async function openFixture(url = "https://www.youtube.com/watch?v=test") {
  vi.resetModules();
  vi.clearAllMocks();
  fixture.storageListeners.length = 0;
  fixture.toggleAutoPause = undefined;
  fixture.fetchCaptions.mockImplementation(async () => captions());
  let pressed = "false";
  let storedSettings: typeof DEFAULT_SETTINGS = { ...DEFAULT_SETTINGS, serviceMode: "tubitle", provider: "hy-mt-local" };
  const video = {
    currentTime: 0.5, duration: 2, paused: true, ended: false, seeking: false,
    playbackRate: 1, readyState: 4, HAVE_FUTURE_DATA: 3,
    pause: vi.fn(() => { video.paused = true; }),
    play: vi.fn(async () => { video.paused = false; }),
    closest: vi.fn(() => null),
    getBoundingClientRect: () => ({})
  };
  const button = { disabled: false, getAttribute: (name: string) => name === "aria-pressed" ? pressed : null };
  const document = Object.assign(new EventTarget(), {
    title: "Test video",
    createElement: () => ({ isConnected: false, remove() {} }),
    documentElement: { append() {} },
    querySelector: (selector: string) => selector.includes("ytp-subtitles-button") ? button :
      selector.startsWith("video") ? video : selector === "#movie_player" ? {} : null
  });
  let nextFrame: FrameRequestCallback;
  const tick = (timestamp = 250) => nextFrame(timestamp);
  const scheduleFrame = vi.fn((callback: FrameRequestCallback) => { nextFrame = callback; });
  const runtime = { id: "test-extension" as string | undefined, sendMessage: vi.fn(async (): Promise<{ ok: boolean; data?: unknown }> => ({ ok: true, data: { task: null, credits: 2 } })) };
  fixture.sendTranslation.mockImplementation(() => new Promise(() => {}));
  vi.stubGlobal("document", document);
  vi.stubGlobal("window", Object.assign(new EventTarget(), { setTimeout, clearTimeout }));
  const location = new URL(url);
  vi.stubGlobal("location", location);
  vi.stubGlobal("requestAnimationFrame", scheduleFrame);
  vi.stubGlobal("MutationObserver", class { observe() {} disconnect() {} });
  vi.stubGlobal("chrome", { runtime, storage: {
    local: { get: async () => ({ settings: storedSettings, [CAPTION_GUIDE_COMPLETE]: true }) },
    onChanged: { addListener: (listener: (changes: Record<string, { oldValue?: unknown; newValue?: unknown }>, area: string) => void) => { fixture.storageListeners.push(listener); } }
  } });
  await import("./index");
  await vi.waitFor(() => expect(nextFrame).toBeTypeOf("function"));
  const publishTracks = (url = location.href) =>
    document.dispatchEvent(new CustomEvent("tubetitle:tracks", { detail: { tracks: [], url } }));
  publishTracks();
  await vi.waitFor(() => expect(fixture.setSnapshot).toHaveBeenLastCalledWith(
    expect.objectContaining({ sentences: expect.arrayContaining([expect.objectContaining({ id: "one" })]) })
  ));
  const endPlayback = () => {
    video.currentTime = video.duration;
    video.ended = true;
    const event = new Event("ended");
    // Simulate the document's capture listener seeing a media event from its video.
    Object.defineProperty(event, "target", { value: video });
    document.dispatchEvent(event);
  };
  const setDisplay = async (patch: Partial<typeof DEFAULT_SETTINGS>) => {
    const oldValue = storedSettings;
    storedSettings = { ...storedSettings, ...patch };
    for (const listener of fixture.storageListeners) listener({ settings: { oldValue, newValue: storedSettings } }, "local");
    await vi.waitFor(() => expect(fixture.setSnapshot).toHaveBeenLastCalledWith(expect.objectContaining({
      displayMode: storedSettings.hideSubtitles ? "hidden" : storedSettings.showChinese ? "bilingual" : "source"
    })));
  };
  return { tick, location, document, video, button, publishTracks, endPlayback, setDisplay, runtime, scheduleFrame, setPressed: (value: string) => { pressed = value; } };
}

it("speaks the caption lookup word locally before opening the dictionary", async () => {
  const remoteVoice = { name: "Cloud English", lang: "en-US", localService: false };
  const noveltyVoice = { name: "Albert", lang: "en-US", localService: true };
  const legacyVoice = { name: "Eddy (English (United States))", lang: "en-US", localService: true };
  const localVoice = { name: "Samantha", lang: "en-US", localService: true };
  const getVoices = vi.fn(() => [remoteVoice, noveltyVoice, legacyVoice, localVoice]);
  const speak = vi.fn();
  vi.stubGlobal("speechSynthesis", { getVoices, speak, cancel: vi.fn() });
  vi.stubGlobal("SpeechSynthesisUtterance", class { constructor(readonly text: string) {} });
  const { setPressed, tick } = await openFixture();
  setPressed("true");
  tick();

  fixture.onLookup!("NASA", fixture.sentences[0]!);

  expect(speak).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ text: "NASA", lang: "en-US", voice: localVoice }));
  expect(speak).toHaveBeenCalledBefore(fixture.lookupWord);
  expect(fixture.lookupWord).toHaveBeenCalledWith("nasa", expect.objectContaining({ sourceLanguage: "en" }));

  getVoices.mockReturnValue([remoteVoice]);
  fixture.onLookup!("Sentence", fixture.sentences[0]!);
  expect(speak).toHaveBeenCalledTimes(1);
  expect(fixture.lookupWord).toHaveBeenLastCalledWith("sentence", expect.objectContaining({ sourceLanguage: "en" }));
});

it("sends the full subtitle range to the dictionary when looking up a word in a later cue", async () => {
  const { setPressed, tick } = await openFixture();
  setPressed("true");
  tick();
  const [sentence] = cuesToSentences([
    { text: "And of course, that", startMs: 648000, endMs: 650000 },
    { text: "really, you got to punch that really hard.", startMs: 650000, endMs: 654000 },
  ]);
  fixture.onLookup!("punch", sentence!);

  expect(fixture.lookupWord).toHaveBeenCalledWith("punch", expect.objectContaining({
    context: "And of course, that really, you got to punch that really hard.",
    startMs: 648000,
    endMs: 654000,
  }));
});

it("drops the old UI, listeners, and frame loop after the extension is reloaded", async () => {
  const { tick, publishTracks, runtime, scheduleFrame, setPressed } = await openFixture();
  setPressed("true");
  tick();
  runtime.id = undefined;
  scheduleFrame.mockClear();
  fixture.fetchCaptions.mockClear();
  runtime.sendMessage.mockClear();
  tick();
  publishTracks();
  window.dispatchEvent(new Event("pagehide"));
  expect(fixture.destroyPanel).toHaveBeenCalledOnce();
  expect(fixture.destroyOverlay).toHaveBeenCalledOnce();
  expect(scheduleFrame).not.toHaveBeenCalled();
  expect(fixture.fetchCaptions).not.toHaveBeenCalled();
  expect(runtime.sendMessage).not.toHaveBeenCalled();
});

it("contains a synchronous Chrome error when the context expires during an API call", async () => {
  const { tick, runtime, scheduleFrame } = await openFixture();
  runtime.sendMessage.mockImplementationOnce(() => { throw new Error("Extension context invalidated."); });
  expect(() => window.dispatchEvent(new Event("pagehide"))).not.toThrow();
  expect(fixture.destroyPanel).toHaveBeenCalledOnce();
  scheduleFrame.mockClear();
  tick();
  expect(scheduleFrame).not.toHaveBeenCalled();
});

it("waits for a timestamp link to settle before following or translating captions", async () => {
  const { tick, video, setPressed } = await openFixture("https://www.youtube.com/watch?v=test&t=1223s");
  video.duration = 1800;
  fixture.sentences.push({ id: "target", text: "The linked sentence.", startMs: 1223000, endMs: 1225000 });
  try {
    setPressed("true");
    tick();
    fixture.prefetchVisible?.([0, 1]);
    expect(fixture.sendTranslation).not.toHaveBeenCalled();
    expect(fixture.setActive.mock.calls.every(([index]) => index === -1)).toBe(true);

    video.currentTime = 1223;
    video.seeking = true;
    tick();
    video.currentTime = 0.5;
    tick();
    fixture.prefetchVisible?.([0, 1]);
    expect(fixture.sendTranslation).not.toHaveBeenCalled();

    video.currentTime = 1223;
    video.seeking = false;
    tick();
    tick(600);
    expect(fixture.sendTranslation.mock.calls.map(([request]) => request.text)).toEqual(["The linked sentence."]);
    expect(fixture.setActive).toHaveBeenLastCalledWith(2, 1223000, 1800000);
  } finally {
    fixture.sentences.pop();
  }
});

it("pauses at successive caption boundaries and replays the held caption with S", async () => {
  const { tick, video, document, setPressed } = await openFixture();
  setPressed("true");
  tick();
  expect(fixture.toggleAutoPause?.()).toBe(true);
  video.paused = false;
  video.currentTime = 0.9;
  tick(500);
  video.currentTime = 1.01;
  tick(750);
  expect(video.pause).toHaveBeenCalledOnce();
  expect(fixture.setActive).toHaveBeenLastCalledWith(0, 1010, 2000);

  const keydown = Object.assign(new Event("keydown", { cancelable: true }), { key: "s", code: "KeyS" });
  window.dispatchEvent(keydown);
  expect(keydown.defaultPrevented).toBe(true);
  expect(video.currentTime).toBeCloseTo(0.01);
  expect(video.paused).toBe(false);

  tick(1000);
  video.currentTime = 1.01;
  tick(1250);
  expect(video.pause).toHaveBeenCalledTimes(2);
  await video.play();
  tick(1500);
  video.currentTime = 1.9;
  tick(1750);
  video.currentTime = 2;
  tick(2000);
  expect(video.pause).toHaveBeenCalledTimes(3);
});

it("runs the player's shortcuts when focus remains on a clicked subtitle row", async () => {
  const { tick, video, setPressed } = await openFixture();
  setPressed("true");
  tick();
  fixture.panelSeek?.(0);
  fixture.panelShortcut?.("D");
  expect(video.currentTime).toBeCloseTo(1.01);
  fixture.panelShortcut?.("A");
  expect(video.currentTime).toBeCloseTo(0.01);
  fixture.panelShortcut?.("Space");
  expect(video.paused).toBe(true);
});

it("changes speed with Q, W, E and toggles playback with Space while studying", async () => {
  const { tick, video, setPressed } = await openFixture();
  const key = (type: string, code: string, value: string, repeat = false) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { code, key: value, repeat });
    window.dispatchEvent(event);
    return event;
  };
  const press = (code: string, value: string) => key("keydown", code, value);
  const nativeSpace = vi.fn();
  window.addEventListener("keydown", nativeSpace);
  window.addEventListener("keyup", nativeSpace);
  press("KeyQ", "q");
  expect(video.playbackRate).toBe(1);
  setPressed("true");
  tick();
  press("KeyQ", "q");
  expect(video.playbackRate).toBe(0.75);
  press("KeyW", "w");
  expect(video.playbackRate).toBe(1);
  press("KeyE", "e");
  expect(video.playbackRate).toBe(1.25);
  nativeSpace.mockClear();
  expect(press("Space", " ").defaultPrevented).toBe(true);
  expect(video.paused).toBe(false);
  expect(key("keydown", "Space", " ", true).defaultPrevented).toBe(true);
  expect(video.paused).toBe(false);
  expect(key("keyup", "Space", " ").defaultPrevented).toBe(true);
  press("Space", " ");
  expect(video.paused).toBe(true);
  expect(nativeSpace).not.toHaveBeenCalled();
});

it("does not activate or translate intermediate captions during a seek", async () => {
  const { tick, video, setPressed } = await openFixture();
  setPressed("true");
  video.seeking = true;
  tick();
  expect(fixture.sendTranslation).not.toHaveBeenCalled();
  video.seeking = false;
  tick();
  expect(fixture.sendTranslation).toHaveBeenCalled();
});

it("follows the native CC button and gates subtitle translation until CC is on", async () => {
  const { tick, video, setPressed } = await openFixture();
  tick();
  expect(fixture.setPanelVisible).toHaveBeenLastCalledWith(false);
  expect(fixture.sendTranslation).not.toHaveBeenCalled();

  setPressed("true");
  tick();
  expect(fixture.setPanelVisible).toHaveBeenLastCalledWith(true);
  expect(fixture.sendTranslation).toHaveBeenCalledWith(expect.objectContaining({ text: fixture.sentences[0]!.text }), expect.any(AbortSignal));
  const activeSignal = fixture.sendTranslation.mock.calls[0]![1] as AbortSignal;

  setPressed("false");
  video.currentTime = 1.5;
  fixture.sendTranslation.mockClear();
  tick();
  expect(fixture.setPanelVisible).toHaveBeenLastCalledWith(false);
  expect(activeSignal.aborted).toBe(true);
  expect(fixture.sendTranslation).not.toHaveBeenCalled();

  setPressed("true");
  tick();
  expect(fixture.setPanelVisible).toHaveBeenLastCalledWith(true);
  expect(fixture.sendTranslation).toHaveBeenCalledWith(expect.objectContaining({ text: fixture.sentences[1]!.text }), expect.any(AbortSignal));
});

it("only reports normal playback to the panel while captions are on", async () => {
  const { tick, video, setPressed } = await openFixture();
  video.paused = false;
  tick();
  expect(fixture.setPlaybackActive).toHaveBeenLastCalledWith(false);

  setPressed("true");
  tick();
  expect(fixture.setPlaybackActive).toHaveBeenLastCalledWith(true);

  video.readyState = 2;
  tick();
  expect(fixture.setPlaybackActive).toHaveBeenLastCalledWith(false);

  video.readyState = 4;
  video.seeking = true;
  tick();
  expect(fixture.setPlaybackActive).toHaveBeenLastCalledWith(false);

  video.seeking = false;
  video.pause();
  tick();
  expect(fixture.setPlaybackActive).toHaveBeenLastCalledWith(false);
});

it("publishes a prefetched translation while the video is still paused on the previous sentence", async () => {
  const { tick, video, setPressed } = await openFixture();
  fixture.sendTranslation.mockImplementation((request) => request.priority === "prefetch"
    ? Promise.resolve("这是下一句。") : new Promise(() => {}));
  setPressed("true");
  tick();
  await vi.waitFor(() => expect(fixture.setTranslation).toHaveBeenCalledWith("two", "这是下一句。"));
  expect(video.paused).toBe(true);
  expect(video.currentTime).toBeLessThan(fixture.sentences[1]!.startMs / 1000);
});

it("stays on the finished video and opens its exportable transcript at the end of playback", async () => {
  const { tick, location, document, video, button, endPlayback, setPressed } = await openFixture();
  setPressed("true");
  video.paused = false;
  tick();
  document.addEventListener("ended", () => { location.search = "?v=next"; }, true);

  endPlayback();
  button.disabled = true;
  tick();

  expect(location.search).toBe("?v=test");
  expect(video.paused).toBe(true);
  expect(fixture.openTab).toHaveBeenCalledWith("subtitles");
  expect(fixture.setPanelVisible).toHaveBeenLastCalledWith(true);
  expect(fixture.setSnapshot).toHaveBeenLastCalledWith(expect.objectContaining({
    videoId: "test", loading: false, error: undefined,
    sentences: fixture.sentences.map((sentence) => expect.objectContaining(sentence))
  }));

  location.search = "?v=manual";
  document.dispatchEvent(new Event("yt-navigate-finish"));
  tick();
  expect(fixture.setPanelVisible).toHaveBeenLastCalledWith(false);
  expect(fixture.setSnapshot).toHaveBeenLastCalledWith(expect.objectContaining({ videoId: "manual", sentences: [] }));
});

it("leaves native playback alone when captions were turned off", async () => {
  const { tick, document, endPlayback, setPressed } = await openFixture();
  const nativeEnded = vi.fn();
  document.addEventListener("ended", nativeEnded, true);
  setPressed("true");
  tick();
  setPressed("false");
  tick();

  endPlayback();
  tick();

  expect(nativeEnded).toHaveBeenCalledOnce();
  expect(fixture.openTab).not.toHaveBeenCalled();
  expect(fixture.setPanelVisible).toHaveBeenLastCalledWith(false);
});

it("clears previous captions on SPA navigation before the new track list arrives", async () => {
  const { tick, location, document, button, publishTracks, setPressed } = await openFixture();
  setPressed("true");
  tick();
  const oldSignal = fixture.sendTranslation.mock.calls[0]![1] as AbortSignal;
  const oldUrl = location.href;

  location.search = "?v=no-captions";
  button.disabled = true;
  document.dispatchEvent(new Event("yt-navigate-finish"));
  expect(fixture.setSnapshot).toHaveBeenLastCalledWith(expect.objectContaining({
    videoId: "no-captions", sentences: [], activeIndex: -1
  }));
  expect(oldSignal.aborted).toBe(true);

  fixture.sendTranslation.mockClear();
  publishTracks(oldUrl);
  tick();
  expect(fixture.fetchCaptions).toHaveBeenCalledTimes(1);
  expect(fixture.setPanelVisible).toHaveBeenLastCalledWith(false);
  expect(fixture.sendTranslation).not.toHaveBeenCalled();
});

it("discards a previous video's caption download that finishes after the URL changes", async () => {
  const { location, publishTracks } = await openFixture();
  let finish!: (result: ReturnType<typeof captions>) => void;
  fixture.fetchCaptions.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  publishTracks();
  const published = fixture.setSnapshot.mock.calls.length;
  location.search = "?v=no-captions";
  finish(captions());
  await Promise.resolve();
  expect(fixture.setSnapshot).toHaveBeenCalledTimes(published);
});

it("retries a failed caption load when CC is opened and shows only the original when its language is unknown", async () => {
  const { tick, document, publishTracks, button, setPressed } = await openFixture();
  const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    fixture.fetchCaptions.mockRejectedValue(new Error("Timed text is unavailable"));
    document.addEventListener("tubitle:request-transcript", (event) => {
      const detail = (event as CustomEvent).detail;
      document.dispatchEvent(new CustomEvent("tubitle:transcript", { detail: {
        ...detail,
        ...(button.getAttribute("aria-pressed") === "true"
          ? { cues: [{ startMs: 0, endMs: 2000, text: "A recovered subtitle." }] }
          : { error: "Transcript panel is unavailable while CC is off" })
      } }));
    });
    publishTracks();
    await vi.waitFor(() => expect(fixture.setSnapshot).toHaveBeenLastCalledWith(
      expect.objectContaining({ loading: false, sentences: [], error: expect.any(String) })
    ));
    expect(fixture.sendTranslation).not.toHaveBeenCalled();

    setPressed("true");
    tick();
    await vi.waitFor(() => expect(fixture.setSnapshot).toHaveBeenLastCalledWith(
      expect.objectContaining({ loading: false, sentences: [expect.objectContaining({ text: "A recovered subtitle.", translationSkipped: true })] })
    ));
    tick();
    expect(fixture.sendTranslation).not.toHaveBeenCalled();
  } finally {
    consoleWarn.mockRestore();
  }
});


it("translates recovered English transcripts without track metadata", async () => {
  const { tick, document, publishTracks, button, setPressed } = await openFixture();
  const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
  try {
    fixture.fetchCaptions.mockRejectedValue(new Error("Timed text is unavailable"));
    document.addEventListener("tubitle:request-transcript", (event) => {
      const detail = (event as CustomEvent).detail;
      document.dispatchEvent(new CustomEvent("tubitle:transcript", { detail: {
        ...detail,
        ...(button.getAttribute("aria-pressed") === "true"
          ? { cues: [{ startMs: 0, endMs: 2000, text: "If you are here for the first time, welcome." }] }
          : { error: "Transcript panel is unavailable while CC is off" })
      } }));
    });
    publishTracks();
    await vi.waitFor(() => expect(fixture.setSnapshot).toHaveBeenLastCalledWith(
      expect.objectContaining({ loading: false, sentences: [], error: expect.any(String) })
    ));
    expect(fixture.sendTranslation).not.toHaveBeenCalled();

    setPressed("true");
    tick();
    await vi.waitFor(() => expect(fixture.setSnapshot).toHaveBeenLastCalledWith(
      expect.objectContaining({ loading: false, sentences: [expect.objectContaining({ text: "If you are here for the first time, welcome.", translationSkipped: false })] })
    ));

  } finally {
    consoleWarn.mockRestore();
  }
});


it("opens engine settings after a provider fails and re-translates the active caption when it changes", async () => {
  const { runtime, setDisplay, setPressed, tick } = await openFixture();
  await setDisplay({ serviceMode: "custom", provider: "edge-free" });
  fixture.sendTranslation.mockRejectedValue(new Error("Failed to fetch"));
  setPressed("true");
  tick();
  await vi.waitFor(() => expect(fixture.showTranslationError).toHaveBeenCalledWith("one", "Failed to fetch"));
  fixture.switchTranslation?.();
  expect(runtime.sendMessage).toHaveBeenCalledWith({ type: "OPEN_TRANSLATION_SETTINGS" });

  fixture.sendTranslation.mockResolvedValue("新译文");
  await setDisplay({ provider: "google-free" });
  await vi.waitFor(() => expect(fixture.setTranslation).toHaveBeenCalledWith("one", "新译文"));
  expect(fixture.sendTranslation).toHaveBeenCalledWith(expect.objectContaining({ provider: "google-free" }), expect.anything());
});

it("shows quota exhaustion inline without opening a dialog", async () => {
  const { tick, video, setPressed } = await openFixture();
  const confirm = vi.fn(() => false);
  Object.assign(window, { confirm });
  fixture.sendTranslation.mockRejectedValue(new Error("今日匿名双语翻译额度已用完，请登录Tubitle开启更高额度"));
  setPressed("true");
  tick();
  await vi.waitFor(() => expect(fixture.showTranslationError).toHaveBeenLastCalledWith("one", "今日匿名双语翻译额度已用完，请登录Tubitle开启更高额度"));
  video.currentTime = 1.5;
  tick(500);
  await vi.waitFor(() => expect(fixture.showTranslationError).toHaveBeenLastCalledWith("two", "今日匿名双语翻译额度已用完，请登录Tubitle开启更高额度"));
  expect(confirm).not.toHaveBeenCalled();
});


it("retries anonymous quota failures after login without reloading the video", async () => {
  const { tick, setPressed } = await openFixture();
  const message = "今日匿名双语翻译额度已用完，请登录Tubitle开启更高额度";
  const error = Object.assign(new Error(message), { status: 401 });
  let rejectCurrent!: (reason: unknown) => void;
  fixture.sendTranslation.mockImplementation((request) => request.text === fixture.sentences[0]!.text
    ? new Promise((_resolve, reject) => { rejectCurrent = reject; }) : Promise.reject(error));
  setPressed("true"); tick();
  await vi.waitFor(() => expect(fixture.setTranslation).toHaveBeenCalledWith("two", undefined, message));
  rejectCurrent(error);
  await vi.waitFor(() => expect(fixture.showTranslationError).toHaveBeenCalledWith("one", message));
  const oldSignal = fixture.sendTranslation.mock.calls[0]![1] as AbortSignal;
  fixture.sendTranslation.mockResolvedValue("登录后的译文");
  for (const listener of fixture.storageListeners) listener({ learningSyncStateV2: {
    oldValue: { queue: [] }, newValue: { account: { userId: "alice", name: "Alice" }, queue: [] },
  } }, "local");
  await vi.waitFor(() => expect(fixture.setTranslation).toHaveBeenCalledWith("two", "登录后的译文"));
  expect(oldSignal.aborted).toBe(true);
  const snapshot = fixture.setSnapshot.mock.lastCall?.[0];
  expect(snapshot.sentences.every((sentence: { translationError?: string }) => !sentence.translationError)).toBe(true);
});

it("ignores late anonymous quota errors after login has restored translations", async () => {
  const { tick, setPressed } = await openFixture();
  const rejectOld: Array<(error: Error) => void> = [];
  fixture.sendTranslation.mockImplementation(() => new Promise((_resolve, reject) => { rejectOld.push(reject); }));
  setPressed("true"); tick();
  await vi.waitFor(() => expect(rejectOld.length).toBeGreaterThan(1));
  fixture.sendTranslation.mockResolvedValue("新账号译文");
  for (const listener of fixture.storageListeners) listener({ learningSyncStateV2: {
    oldValue: { queue: [] }, newValue: { account: { userId: "alice", name: "Alice" }, queue: [] },
  } }, "local");
  await vi.waitFor(() => expect(fixture.setTranslation).toHaveBeenCalledWith("one", "新账号译文"));
  const message = "今日匿名双语翻译额度已用完，请登录Tubitle开启更高额度";
  for (const reject of rejectOld) reject(Object.assign(new Error(message), { status: 401 }));
  await new Promise(resolve => setTimeout(resolve, 0));
  await vi.waitFor(() => expect(fixture.setTranslation).toHaveBeenCalledWith("two", "新账号译文"));
  expect(fixture.setTranslation.mock.calls.some(([, , error]) => error === message)).toBe(false);
});


it("clears the hidden transcript and stops current, prefetch and visible translation requests", async () => {
  const { tick, setPressed, setDisplay } = await openFixture();
  setPressed("true"); tick();
  expect(fixture.sendTranslation).toHaveBeenCalled();
  const signals = fixture.sendTranslation.mock.calls.map(call => call[1] as AbortSignal);
  await setDisplay({ hideSubtitles: true, showChinese: false });
  expect(signals.every(signal => signal.aborted)).toBe(true);
  expect(fixture.setOverlayEnabled).toHaveBeenLastCalledWith(false);
  fixture.sendTranslation.mockClear();
  tick(); fixture.prefetchVisible?.([0, 1]);
  expect(fixture.sendTranslation).not.toHaveBeenCalled();
  expect(fixture.setSnapshot).toHaveBeenLastCalledWith(expect.objectContaining({ displayMode: "hidden", sentences: [] }));
  // Keep the toolbar panel available so the user can turn captions back on.
  expect(fixture.setPanelVisible).toHaveBeenLastCalledWith(true);
});

it("shows only source text without translations, then resumes when bilingual is restored", async () => {
  const { tick, setPressed, setDisplay } = await openFixture();
  await setDisplay({ hideSubtitles: false, showChinese: false });
  setPressed("true"); tick(); fixture.prefetchVisible?.([0, 1]);
  expect(fixture.sendTranslation).not.toHaveBeenCalled();
  expect(fixture.setSnapshot).toHaveBeenLastCalledWith(expect.objectContaining({ displayMode: "source", sentences: expect.arrayContaining([
    expect.objectContaining({ id: "one", text: fixture.sentences[0]!.text, translationSkipped: true, translation: undefined })
  ]) }));
  await setDisplay({ hideSubtitles: false, showChinese: true });
  expect(fixture.sendTranslation).toHaveBeenCalled();
});

it("applies complete AI subtitles without changing timestamps or letting late machine translations overwrite them", async () => {
  const { tick, setPressed, runtime } = await openFixture("https://www.youtube.com/watch?v=abcdefghijk");
  let finishMachine!: (text: string) => void;
  fixture.sendTranslation.mockImplementation(() => new Promise<string>(resolve => { finishMachine = resolve; }));
  runtime.sendMessage.mockImplementation(async (message?: unknown) => {
    const request = (message as { request?: { action?: string } })?.request;
    return request?.action === 'start'
      ? { ok: true, data: { id: 'task', status: 'completed', progress: 2, total: 2, credits: 2, translations: ['第一句。', '下一句。'] } }
      : { ok: true, data: { task: null, credits: 2 } };
  });
  setPressed("true");
  tick();
  await vi.waitFor(() => expect(finishMachine).toBeTypeOf('function'));
  fixture.onAiSubtitles?.();
  await vi.waitFor(() => expect(fixture.setSnapshot).toHaveBeenLastCalledWith(expect.objectContaining({
    aiTranslation: expect.objectContaining({ status: 'completed', enabled: true }),
    sentences: [
      expect.objectContaining({ id: 'one', startMs: 0, endMs: 1000, text: 'This is the first sentence.', translation: '第一句。', aiTranslation: true }),
      expect.objectContaining({ id: 'two', startMs: 1000, endMs: 2000, translation: '下一句。', aiTranslation: true })
    ]
  })));
  finishMachine('Late machine translation');
  await vi.waitFor(() => expect(fixture.setTranslation).toHaveBeenCalledWith('one', '第一句。', undefined, true));
  expect(fixture.setTranslation).not.toHaveBeenCalledWith('one', 'Late machine translation');
  expect(fixture.aiNotice).toHaveBeenCalledWith('已应用 AI 智能翻译', undefined);
  fixture.onAiSubtitles?.();
  expect(fixture.setSnapshot).toHaveBeenLastCalledWith(expect.objectContaining({
    aiTranslation: expect.objectContaining({ enabled: false }),
    sentences: [
      expect.objectContaining({ aiTranslation: false }),
      expect.objectContaining({ aiTranslation: false })
    ]
  }));
  runtime.id = undefined;
  tick();
});

it('uses Japanese from the settings when starting AI translation and displays the Japanese result', async () => {
  const { tick, runtime, setDisplay } = await openFixture('https://www.youtube.com/watch?v=abcdefghijk');
  let target = '';
  runtime.sendMessage.mockImplementation(async (message?: unknown) => {
    const request = (message as { request?: { action?: string; input?: { target: string } } })?.request;
    if (request?.action !== 'start') return { ok: true, data: { task: null, credits: 2 } };
    target = request.input!.target;
    return { ok: true, data: { id: 'japanese-task', target, status: 'completed', progress: 2, total: 2, credits: 2, translations: ['これは最初の文です。', 'これは次の文です。'] } };
  });
  await setDisplay({ targetLanguage: 'ja' });
  await vi.waitFor(() => expect(runtime.sendMessage).toHaveBeenCalledWith(expect.objectContaining({ request: expect.objectContaining({ action: 'lookup', input: expect.objectContaining({ target: 'ja' }) }) })));
  fixture.onAiSubtitles?.();
  await vi.waitFor(() => expect(target).toBe('ja'));
  await vi.waitFor(() => expect(fixture.setSnapshot).toHaveBeenLastCalledWith(expect.objectContaining({
    sentences: [expect.objectContaining({ translation: 'これは最初の文です。' }), expect.objectContaining({ translation: 'これは次の文です。' })],
  })));
  runtime.id = undefined;
  tick();
});
