import { PanelError } from "./panel-errors";
import { useEffect, useRef, useState } from "react";
import { GeminiLiveSession } from "./gemini-live-session";
import { getUiLanguage, t } from "./shared/i18n";
import { downloadVoiceRecording, VoiceMessage } from "./voice-history";
import { loadVoiceTranscripts, saveVoiceTranscript, type SavedVoiceTranscript, type VoiceLine } from "./shared/voice-transcripts";
import type { CaptionSentence, VoiceSentenceRequest, TranscriptPanelFrameMessage, TranscriptPanelHostMessage, TranscriptPanelSnapshot } from "./shared/types";
import { guidedClipBounds, voiceReference } from "./shared/voice-context";
import { learningPageUrl, VOICE_SIGN_IN_REQUIRED } from "./shared/learning-sync";
import { appendVoiceLine, voiceLearningRecord } from "./shared/voice-learning";
import { sendMessage } from "./shared/messaging";
import {
  DEFAULT_VOICE_PREFERENCES,
  getVoicePreferences,
  normalizeVoiceMode,
  normalizeVoiceStyle,
  VOICE_PREFERENCE_KEYS
} from "./shared/voice-preferences";
import type { VoiceMode, VoiceStyle } from "../../web/src/lib/voice-protocol";

type Phase = "idle" | "connecting" | "live" | "ended" | "error";

export type VoiceNoticeKind = "connection" | "recording" | "storage";

interface VoicePanelProps {
  signedOut?: boolean;
  snapshot?: TranscriptPanelSnapshot;
  sentenceRequest?: VoiceSentenceRequest;
  onSentenceRequestHandled: () => void;
  postToHost: (message: TranscriptPanelFrameMessage) => void;
  onNotice: (kind: VoiceNoticeKind, message: string) => void;
  onBusyChange?: (busy: boolean) => void;
}

export function VoicePanel({ signedOut, snapshot, sentenceRequest, onSentenceRequestHandled, postToHost, onNotice, onBusyChange }: VoicePanelProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [deadline, setDeadline] = useState<number>();
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const pendingSentence = useRef<CaptionSentence | undefined>(undefined);
  const [lines, setLines] = useState<VoiceLine[]>([]);
  const [saved, setSaved] = useState<SavedVoiceTranscript[]>([]);
  const [draft, setDraft] = useState<SavedVoiceTranscript>();
  const recordedDraft = useRef<string | undefined>(undefined);
  const [storageStatus, setStorageStatus] = useState("");
  const [modeNotice, setModeNotice] = useState("");
  const [endedNotice, setEndedNotice] = useState(false);
  const [systemNotice, setSystemNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingFile, setRecordingFile] = useState<SavedVoiceTranscript>();
  const [videoMenuOpen, setVideoMenuOpen] = useState(false);
  const videoMenu = useRef<HTMLDivElement>(null);
  const videoMenuButton = useRef<HTMLButtonElement>(null);
  const [speaking, setSpeaking] = useState(false);
  const [holdingTalk, setHoldingTalk] = useState(false);
  const [pushToTalk, setPushToTalk] = useState(false);
  const [voiceMode, setVoiceMode] = useState<VoiceMode>(DEFAULT_VOICE_PREFERENCES.mode);
  const [voiceStyle, setVoiceStyle] = useState<VoiceStyle>(DEFAULT_VOICE_PREFERENCES.style);
  const [replaying, setReplaying] = useState(false);
  const replayRequest = useRef<string | undefined>(undefined);
  const [microphone, setMicrophone] = useState(DEFAULT_VOICE_PREFERENCES.microphone);
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([]);
  const [switchingMic, setSwitchingMic] = useState(false);
  const [confirmLiveMode, setConfirmLiveMode] = useState(DEFAULT_VOICE_PREFERENCES.confirmLiveMode);
  const [liveModalOpen, setLiveModalOpen] = useState(false);
  const [dontAskLiveAgain, setDontAskLiveAgain] = useState(false);
  const [inputLevel, setInputLevel] = useState(0);
  const [inputState, setInputState] = useState<"transcribing" | "thinking" | "retry" | "listening">("listening");
  const voiceSessionId = useRef<string | undefined>(undefined);
  const sessionRef = useRef<GeminiLiveSession | undefined>(undefined);
  const liveSession = useRef<GeminiLiveSession | undefined>(undefined);
  const sentenceSync = useRef<{ focus: (sentence?: CaptionSentence) => void; finish: () => void } | undefined>(undefined);
  const pauseRequest = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | undefined>(undefined);
  const log = useRef<HTMLDivElement>(null);
  const busy = phase === "connecting" || phase === "live";
  const videoId = snapshot?.videoId;
  const savedDraft = saved.find(({ id }) => id === draft?.id);
  const canSave = Boolean(draft && lines.length && savedDraft?.lines !== lines);

  useEffect(() => {
    let mounted = true;
    const refreshMicrophones = async () => {
      const listed = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []);
      if (!mounted) return;
      setMicrophones((listed ?? []).filter(({ kind, deviceId }) =>
        kind === "audioinput" && Boolean(deviceId) && deviceId !== "default" && deviceId !== "communications"
      ));
    };
    void getVoicePreferences().then((saved) => {
      if (!mounted) return;
      setVoiceMode(saved.mode);
      setVoiceStyle(saved.style);
      setMicrophone(saved.microphone);
      setConfirmLiveMode(saved.confirmLiveMode);
    });
    void refreshMicrophones();
    const onDeviceChange = () => void refreshMicrophones();
    const onChanged = (changes: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area !== "local") return;
      if (VOICE_PREFERENCE_KEYS.mode in changes) {
        setVoiceMode(normalizeVoiceMode(changes[VOICE_PREFERENCE_KEYS.mode]?.newValue));
      }
      if (VOICE_PREFERENCE_KEYS.style in changes) {
        setVoiceStyle(normalizeVoiceStyle(changes[VOICE_PREFERENCE_KEYS.style]?.newValue));
      }
      if (VOICE_PREFERENCE_KEYS.microphone in changes) {
        const value = changes[VOICE_PREFERENCE_KEYS.microphone]?.newValue;
        setMicrophone(typeof value === "string" ? value : "");
      }
      if (VOICE_PREFERENCE_KEYS.confirmLiveMode in changes) {
        setConfirmLiveMode(changes[VOICE_PREFERENCE_KEYS.confirmLiveMode]?.newValue !== false);
      }
    };
    navigator.mediaDevices?.addEventListener?.("devicechange", onDeviceChange);
    chrome.storage?.onChanged?.addListener(onChanged);
    return () => {
      mounted = false;
      navigator.mediaDevices?.removeEventListener?.("devicechange", onDeviceChange);
      chrome.storage?.onChanged?.removeListener(onChanged);
    };
  }, []);

  async function refreshMicrophoneList() {
    const listed = await navigator.mediaDevices?.enumerateDevices?.().catch(() => []);
    setMicrophones((listed ?? []).filter(({ kind, deviceId }) =>
      kind === "audioinput" && Boolean(deviceId) && deviceId !== "default" && deviceId !== "communications"
    ));
  }

  async function selectMicrophone(deviceId: string) {
    if (switchingMic || deviceId === microphone) return;
    if (busy) {
      if (phase !== "live" || !sessionRef.current) return;
      setSwitchingMic(true);
      try {
        await sessionRef.current.switchMicrophone(deviceId);
        setMicrophone(deviceId);
        onNotice("connection", "");
        await chrome.storage.local.set({ [VOICE_PREFERENCE_KEYS.microphone]: deviceId }).catch(() => {
          onNotice("storage", "保存失败，请重试");
        });
      } catch (error) {
        onNotice("connection", error instanceof Error ? error.message : "切换麦克风失败");
      } finally {
        setSwitchingMic(false);
      }
      return;
    }
    if (recording) return;
    setMicrophone(deviceId);
    try {
      await chrome.storage.local.set({ [VOICE_PREFERENCE_KEYS.microphone]: deviceId });
    } catch {
      onNotice("storage", "保存失败，请重试");
    }
  }

  async function selectStyle(next: VoiceStyle) {
    if (busy || recording || next === voiceStyle) return;
    setVoiceStyle(next);
    try {
      await chrome.storage.local.set({ [VOICE_PREFERENCE_KEYS.style]: next });
    } catch {
      onNotice("storage", "保存失败，请重试");
    }
  }

  async function applyMode(next: VoiceMode, disableConfirm = false) {
    setVoiceMode(next);
    setModeNotice(
      next === "standard"
        ? "已切换至标准语音 · 通话中按住空格说话，不怕思考停顿"
        : "已切换至实时语音 · 免提直连，可随时开口打断"
    );
    const updates: Record<string, unknown> = { [VOICE_PREFERENCE_KEYS.mode]: next };
    if (disableConfirm) {
      setConfirmLiveMode(false);
      updates[VOICE_PREFERENCE_KEYS.confirmLiveMode] = false;
    }
    try {
      await chrome.storage.local.set(updates);
    } catch {
      onNotice("storage", "保存失败，请重试");
    }
  }

  function requestModeSwitch(next: VoiceMode) {
    if (busy || recording || next === voiceMode) return;
    if (next === "live" && confirmLiveMode) {
      setDontAskLiveAgain(false);
      setLiveModalOpen(true);
      return;
    }
    void applyMode(next);
  }

  useEffect(() => {
    if (!storageStatus && !endedNotice && !modeNotice) return;
    const timer = setTimeout(() => {
      setStorageStatus("");
      setEndedNotice(false);
      setModeNotice("");
    }, 4000);
    return () => clearTimeout(timer);
  }, [storageStatus, endedNotice, modeNotice]);

  useEffect(() => {
    if (!videoId) return;
    postToHost({
      source: "tubitle-panel",
      type: "VOICE_PLAYER_STATE",
      videoId,
      visible: busy,
      input: busy ? inputLevel : 0,
      pushToTalk: busy && pushToTalk
    });
  }, [videoId, busy, inputLevel, pushToTalk, postToHost]);

  useEffect(() => {
    onBusyChange?.(busy);
  }, [busy, onBusyChange]);

  useEffect(() => () => {
    onBusyChange?.(false);
    if (videoId) postToHost({ source: "tubitle-panel", type: "VOICE_PLAYER_STATE", videoId, visible: false, input: 0, pushToTalk: false });
  }, [videoId, postToHost, onBusyChange]);

  useEffect(() => {
    if (deadline === undefined) return;
    const update = () => setRemainingSeconds(Math.ceil(Math.max(0, deadline - performance.now()) / 1000));
    update();
    const timer = setInterval(update, 250);
    return () => clearInterval(timer);
  }, [deadline]);

  useEffect(() => {
    if (!videoId) return;
    let mounted = true;
    void loadVoiceTranscripts(videoId).then((records) => {
      if (!mounted) return;
      setSaved((current) => {
        const known = new Set(current.map(({ id }) => id));
        return [...records.filter(({ id }) => !known.has(id)), ...current];
      });
    }).catch(() => { if (mounted) onNotice("storage", "无法读取已保存的对话"); });
    return () => { mounted = false; };
  }, [videoId]);

  useEffect(() => {
    if (!sentenceRequest || sentenceRequest.videoId !== videoId) return;
    onSentenceRequestHandled();
    if (!sentenceRequest.text?.trim()) {
      onNotice("connection", "当前播放位置没有可聊的字幕");
      return;
    }
    if (liveSession.current) {
      sentenceSync.current?.focus(sentenceRequest);
      liveSession.current.focusOn(sentenceRequest.text);
    } else if (sessionRef.current) {
      pendingSentence.current = sentenceRequest;
    } else {
      start(sentenceRequest);
    }
  }, [sentenceRequest, videoId]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines, saved]);

  function release() {
    setVideoMenuOpen(false);
    pendingSentence.current = undefined;
    if (replayRequest.current) {
      postToHost({ source: "tubitle-panel", type: "STOP_VOICE_CLIP", requestId: replayRequest.current });
      replayRequest.current = undefined;
    }
    setReplaying(false);
    clearTimeout(pauseRequest.current?.timer);
    pauseRequest.current = undefined;
    const session = sessionRef.current;
    const sync = sentenceSync.current;
    sessionRef.current = undefined;
    liveSession.current = undefined;
    sentenceSync.current = undefined;
    session?.close();
    sync?.finish();
  }

  function stop() {
    voiceSessionId.current = undefined;
    release();
    setSpeaking(false);
    setHoldingTalk(false);
    setPushToTalk(false);
    setDeadline(undefined);
    setEndedNotice(true);
    setPhase("ended");
  }

  useEffect(() => {
    if (phase !== "live" || !pushToTalk) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      const target = event.target as HTMLElement | null;
      if (target && (["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName) || target.closest(".voice-scope"))) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.repeat || replayRequest.current) return;
      sessionRef.current?.interrupt();
      sessionRef.current?.setMuted(false);
      setHoldingTalk(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== "Space" || (event.target instanceof Element && event.target.closest(".voice-scope"))) return;
      event.preventDefault();
      event.stopPropagation();
      sessionRef.current?.setMuted(true);
      setHoldingTalk(false);
    };
    const onBlur = () => {
      sessionRef.current?.setMuted(true);
      setHoldingTalk(false);
    };
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", onBlur);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", onBlur);
    };
  }, [phase, pushToTalk]);

  useEffect(() => {
    function receive(event: MessageEvent<TranscriptPanelHostMessage>) {
      if (event.source !== window.parent || event.origin !== "https://www.youtube.com" || event.data?.source !== "tubitle-host") return;
      const message = event.data;
      const session = sessionRef.current;
      if (message.type === "VOICE_NO_CURRENT_CAPTION") {
        onNotice("connection", "当前播放位置没有可聊的字幕");
        return;
      }
      if (!session) return;
      if (message.type === "VOICE_CLIP_STATUS") {
        if (message.requestId === replayRequest.current) session.reportReplay(message.requestId, message.status);
      } else if (message.type === "VOICE_PLAYBACK_PAUSED" && message.requestId === pauseRequest.current?.id) {
        clearTimeout(pauseRequest.current?.timer);
        pauseRequest.current = undefined;
        if (message.paused) {
          liveSession.current = session;
          session.startCapture();
        } else {
          release();
          onNotice("connection", "无法暂停当前视频");
          setPhase("error");
        }
      } else if (message.type === "VOICE_PTT") {
        if (replayRequest.current) return;
        if (message.active) {
          session.interrupt();
          session.setMuted(false);
          setHoldingTalk(true);
        } else {
          session.setMuted(true);
          setHoldingTalk(false);
        }
      } else if (message.type === "END_VOICE" || message.type === "PANEL_HIDDEN" || (message.type === "PANEL_PLAYBACK" && message.playing && !replayRequest.current && liveSession.current === session)) {
        stop();
      }
    }
    window.addEventListener("message", receive);
    window.addEventListener("pagehide", release);
    return () => {
      window.removeEventListener("message", receive);
      window.removeEventListener("pagehide", release);
      release();
    };
  }, []);

  function start(sentence: CaptionSentence | undefined, guided = false) {
    if (!snapshot?.videoId || sessionRef.current || recording) return;
    if (signedOut) {
      onNotice("connection", VOICE_SIGN_IN_REQUIRED);
      return;
    }
    const source = snapshot;
    const videoId = snapshot.videoId;
    setStorageStatus("");
    setEndedNotice(false);
    setSystemNotice("");
    const chat: SavedVoiceTranscript = phase === "error" && draft && draft.focusSentence === sentence?.text && recordedDraft.current !== draft.id
      ? { ...draft, lines }
      : { id: crypto.randomUUID(), videoId, videoTitle: snapshot.videoTitle, startedAt: Date.now(), focusSentence: sentence?.text, lines: [] };
    setDraft(chat);
    setLines(chat.lines);
    setSpeaking(false);
    setInputLevel(0);
    setInputState("listening");
    setPhase("connecting");
    postToHost({ source: "tubitle-panel", type: "PAUSE_FOR_VOICE", videoId, requestId: crypto.randomUUID() });
    type SentenceConversation = { id: string; sentence: CaptionSentence; lines: VoiceLine[] };
    const conversations: SentenceConversation[] = [];
    let focused: SentenceConversation | undefined;
    let owner = "";
    let callStartedAt: number | undefined;
    let replayStartedAt: number | undefined;
    let replayMs = 0;
    const focus = (sentence?: CaptionSentence) => {
      if (sentence?.id === focused?.sentence.id) return;
      focused = sentence ? { id: crypto.randomUUID(), sentence, lines: [] } : undefined;
      if (focused) conversations.push(focused);
    };
    focus(sentence);
    sentenceSync.current = {
      focus,
      finish: () => {
        if (callStartedAt !== undefined) {
          const now = performance.now();
          const pausedMs = replayMs + (replayStartedAt === undefined ? 0 : now - replayStartedAt);
          chat.durationSeconds = Math.ceil(Math.max(0, now - callStartedAt - pausedMs) / 1000);
        }
        if (!owner) return;
        for (const { id, sentence, lines } of conversations) {
          const record = voiceLearningRecord(id, source, sentence, lines);
          if (record) void sendMessage({ type: "LEARNING_SYNC_ENQUEUE", owner, record })
            .catch(() => onNotice("storage", "保存失败，请重试"));
        }
      }
    };
    const session = new GeminiLiveSession({
      ready: () => {
        const id = crypto.randomUUID();
        const timer = setTimeout(() => {
          release();
          onNotice("connection", "无法暂停当前视频");
          setPhase("error");
        }, 2500);
        pauseRequest.current = { id, timer };
        postToHost({ source: "tubitle-panel", type: "PAUSE_FOR_VOICE", videoId, requestId: id });
      },
      active: (remainingMs, account) => {
        owner = account;
        callStartedAt = performance.now();
        setPushToTalk(session.pushToTalk);
        setHoldingTalk(false);
        setRemainingSeconds(Math.ceil(remainingMs / 1000));
        setDeadline(performance.now() + remainingMs);
        setPhase("live");
        const next = pendingSentence.current;
        pendingSentence.current = undefined;
        if (next && next.id !== sentence?.id) {
          focus(next);
          session.focusOn(next.text);
        }
      },
      clock: ({ paused: billingPaused, remainingMs }) => {
        const now = performance.now();
        if (billingPaused) replayStartedAt ??= now;
        else if (replayStartedAt !== undefined) {
          replayMs += now - replayStartedAt;
          replayStartedAt = undefined;
        }
        setRemainingSeconds(Math.ceil(remainingMs / 1000));
        setDeadline(billingPaused ? undefined : now + remainingMs);
      },
      replay: ({ requestId, clipId }) => {
        const bounds = guidedClipBounds(source, clipId);
        if (!bounds) {
          session.reportReplay(requestId, "failed");
          return;
        }
        replayRequest.current = requestId;
        setVideoMenuOpen(false);
        setReplaying(true);
        setHoldingTalk(false);
        postToHost({ source: "tubitle-panel", type: "PLAY_VOICE_CLIP", requestId, videoId, ...bounds });
      },
      replayClosed: (requestId) => {
        if (replayRequest.current !== requestId) return;
        postToHost({ source: "tubitle-panel", type: "STOP_VOICE_CLIP", requestId });
        replayRequest.current = undefined;
        setReplaying(false);
      },
      disconnected: (message) => {
        release();
        setSpeaking(false);
        setDeadline(undefined);
        onNotice("connection", message);
        if (
          message === "本次语聊已达到时长上限" ||
          message === "超过 10 秒未检测到回应，已自动结束语聊以节省积分"
        ) {
          setSystemNotice(message);
        }
        setPhase("error");
      },
      ended: stop,
      recording: (active) => {
        if (active) recordedDraft.current = chat.id;
        setRecording(active);
      },
      recorded: async (blob) => {
        setRecording(false);
        if (!blob) {
          onNotice("recording", "无法保存语聊录音");
          return;
        }
        const record = { ...chat, recording: blob };
        setRecordingFile(record);
        try {
          const savedRecord = await saveVoiceTranscript(record);
          setSaved((current) => [...current.filter(({ id }) => id !== savedRecord.id), savedRecord].sort((a, b) => a.startedAt - b.startedAt));
          setStorageStatus("对话已保存到本机");
        } catch {
          onNotice("recording", "无法保存语聊录音");
        }
      },
      speaking: setSpeaking,
      input: setInputLevel,
      inputState: setInputState,
      transcript: (speaker, text, newLine) => {
        chat.lines = appendVoiceLine(chat.lines, speaker, text, newLine);
        if (focused) focused.lines = appendVoiceLine(focused.lines, speaker, text, newLine);
        setLines(chat.lines);
      }
    });
    sessionRef.current = session;
    if (phase !== "error" || !voiceSessionId.current) voiceSessionId.current = crypto.randomUUID();
    void session.connect(voiceReference(snapshot, sentence), voiceSessionId.current, guided);
  }

  async function save() {
    if (!videoId || !draft || !lines.length || saving) return;
    const record = { ...draft, videoId, lines };
    setSaving(true);
    setStorageStatus("");
    try {
      const savedRecord = await saveVoiceTranscript(recordingFile?.id === record.id ? { ...record, recording: recordingFile.recording } : record);
      setSaved((current) => [...current.filter(({ id }) => id !== savedRecord.id), savedRecord].sort((a, b) => a.startedAt - b.startedAt));
      setStorageStatus("对话已保存到本机");
    } catch {
      onNotice("storage", "无法保存对话，请重试");
    } finally {
      setSaving(false);
    }
  }

  function discussVideo(guided: boolean) {
    setVideoMenuOpen(false);
    if (liveSession.current) {
      sentenceSync.current?.focus();
      liveSession.current.focusOn(undefined, guided);
    }
    else start(undefined, guided);
  }

  useEffect(() => {
    if (!videoMenuOpen) return;
    videoMenu.current?.querySelector<HTMLButtonElement>("[data-voice-scope-option]")?.focus();
    const closeOutside = (event: PointerEvent) => {
      if (event.target instanceof Node && !videoMenu.current?.contains(event.target)) setVideoMenuOpen(false);
    };
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setVideoMenuOpen(false);
      videoMenuButton.current?.focus();
    };
    document.addEventListener("pointerdown", closeOutside);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOutside);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [videoMenuOpen]);

  const videoScopeTrigger = <>
    <button ref={videoMenuButton} className="voice-split-trigger" type="button"
      disabled={!videoId || phase === "connecting" || replaying || (!busy && recording)}
      aria-expanded={videoMenuOpen} aria-controls={videoMenuOpen ? "voice-scope-options" : undefined}
      title={t("选择视频语聊方式")} aria-label={t("选择视频语聊方式")}
      onClick={() => setVideoMenuOpen((open) => !open)}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><polyline points="6 9 12 15 18 9" /></svg>
    </button>
    {videoMenuOpen && <div id="voice-scope-options" className="voice-scope-options" role="group" aria-label={t("选择视频语聊方式")}>
      <button data-voice-scope-option type="button"
        disabled={!snapshot || !voiceReference(snapshot).subtitles.some((line) => line.clipId !== undefined)}
        onClick={() => discussVideo(true)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4" /></svg>
        <span>{t("带我聊重点")}</span>
      </button>
      <button data-voice-scope-option type="button" onClick={() => discussVideo(false)}>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" /></svg>
        <span>{t("聊整个主题")}</span>
      </button>
    </div>}
  </>;

  const microphonePicker = (
    <select
      className="voice-mic-select"
      aria-label={t("麦克风输入")}
      title={t("麦克风输入")}
      value={microphone}
      disabled={switchingMic || (busy ? phase !== "live" : recording)}
      onPointerDown={() => void refreshMicrophoneList()}
      onFocus={() => void refreshMicrophoneList()}
      onChange={(event) => void selectMicrophone(event.target.value)}
    >
      <option value="">{t("自动")}</option>
      {microphone && !microphones.some((device) => device.deviceId === microphone) &&
        <option value={microphone}>{t("已选麦克风不可用")}</option>}
      {microphones.map(({ deviceId, label }, index) =>
        <option key={deviceId} value={deviceId}>{label || t("麦克风 {0}", index + 1)}</option>)}
    </select>
  );

  const clock = `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, "0")}`;
  const liveStatus = phase === "connecting" ? t("正在连接…")
    : replaying ? t("正在回放片段")
    : pushToTalk
      ? (holdingTalk ? t("正在收音 · 松开发送")
        : speaking ? t("AI 正在说（按住空格可随时打断）")
        : inputState === "thinking" ? t("正在准备回复…")
        : inputState === "transcribing" ? t("正在识别语音…")
        : inputState === "retry" ? t("没听清，请再说一次")
        : t("等待你开口"))
    : speaking ? t("AI 正在说 · 可随时插话打断")
    : inputState === "thinking" ? t("正在准备回复…")
    : inputState === "transcribing" ? t("正在识别语音…")
    : inputState === "retry" ? t("没听清，请再说一次")
    : inputLevel > 0 ? t("本机检测到声音") : t("免提通话中 · 直接开口说话");
  const startHoldTalk = () => {
    if (phase !== "live" || !pushToTalk || replayRequest.current || holdingTalk) return;
    sessionRef.current?.interrupt();
    sessionRef.current?.setMuted(false);
    setHoldingTalk(true);
  };
  const stopHoldTalk = () => {
    if (!holdingTalk) return;
    sessionRef.current?.setMuted(true);
    setHoldingTalk(false);
  };
  const actionLabel = phase === "error" ? t("重新连接") : phase === "ended" ? t("再聊一次") : t("聊这一句");
  return <main className="voice-page" id="voice-panel" role="tabpanel" aria-labelledby="voice-tab">
    <div className="voice-log" ref={log}>
      {saved.filter(({ id }) => id !== draft?.id).map((record) => <section key={record.id}>
        <time className="voice-saved-date" dateTime={new Date(record.startedAt).toISOString()}>{new Date(record.startedAt).toLocaleString()}</time>
        {record.lines.map((line, index) => <VoiceMessage key={index} line={line} />)}
      </section>)}
      <div role="log" aria-label={t("对话转写")}>
        {lines.map((line, index) => <VoiceMessage key={index} line={line} />)}
        {systemNotice && (
          <p className="voice-system-notice" role="status">
            {t(systemNotice)}
          </p>
        )}
      </div>
    </div>
    <footer className="voice-controls">
      {!busy && modeNotice && <p className="voice-mode-notice" role="status">{t(modeNotice)}</p>}
      {busy ? <div className="voice-ptt-stack">
        {pushToTalk && phase === "live" && !replaying && (
          <button
            type="button"
            className="voice-ptt-btn"
            data-holding={holdingTalk}
            onPointerDown={(event) => {
              event.preventDefault();
              startHoldTalk();
            }}
            onPointerUp={stopHoldTalk}
            onPointerCancel={stopHoldTalk}
            onPointerLeave={stopHoldTalk}
          >
            <span className="voice-ptt-waves" aria-hidden="true"><i /><i /><i /></span>
            <span>{holdingTalk ? t("正在说 · 松开发送") : t("按住空格说话（或长按此按钮）")}</span>
          </button>
        )}
        <div className="voice-row voice-live-controls">
          <div className="voice-row voice-status">
            {recording && <span className="voice-rec-dot" role="status" title={t("正在录音")} aria-label={t("正在录音")} />}
            {phase === "live" && <time className="voice-clock">{clock}</time>}
            <span className="voice-state" role="status" data-live={phase === "live"} data-speaking={speaking} title={liveStatus}>{liveStatus}</span>
          </div>
          <div className="voice-row voice-live-actions">
            {microphonePicker}
            {replaying && (
              <button type="button" onClick={() => {
                if (replayRequest.current) postToHost({ source: "tubitle-panel", type: "STOP_VOICE_CLIP", requestId: replayRequest.current });
              }}>{t("跳过片段")}</button>
            )}
            <button className="voice-end" type="button" onClick={stop}>{t("结束对话")}</button>
          </div>
        </div>
      </div> : <div className="voice-row voice-idle-controls">
        <div className="voice-row voice-idle-left">
          <div className="voice-split-cta voice-scope" ref={videoMenu}>
            <button className="voice-primary" type="button" disabled={!snapshot?.videoId || recording} onClick={() => {
              if (signedOut) onNotice("connection", VOICE_SIGN_IN_REQUIRED);
              else {
                // The panel already has the active caption. Avoid a runtime message
                // round trip through YouTube before the session can start.
                let sentence = snapshot?.sentences[snapshot.activeIndex];
                if (!sentence?.text.trim() && snapshot && !snapshot.positionPending) {
                  let fallbackIndex = -1;
                  for (let index = snapshot.sentences.length - 1; index >= 0; index--) {
                    const candidate = snapshot.sentences[index];
                    if (candidate && candidate.startMs <= snapshot.currentTimeMs && candidate.text.trim()) {
                      fallbackIndex = index;
                      break;
                    }
                  }
                  if (fallbackIndex >= 0) {
                    sentence = snapshot.sentences[fallbackIndex];
                    postToHost({ source: "tubitle-panel", type: "SEEK_TO_CAPTION", index: fallbackIndex, play: false });
                  }
                }
                if (!sentence?.text.trim() || snapshot?.positionPending) {
                  onNotice("connection", "当前播放位置没有可聊的字幕");
                  return;
                }
                start(sentence);
              }
            }}>{actionLabel}</button>
            {videoScopeTrigger}
          </div>
          {lines.length > 0 && <button className="voice-icon-btn" type="button" disabled={!canSave || saving} title={t("保存对话")} aria-label={t("保存对话")} onClick={() => void save()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><polyline points="17 21 17 13 7 13 7 21" /><polyline points="7 3 7 8 15 8" /></svg>
          </button>}
          {recordingFile && <button className="voice-icon-btn" type="button" title={t("下载录音")} aria-label={t("下载录音")} onClick={() => downloadVoiceRecording(recordingFile)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
          </button>}
        </div>
        <div className="voice-row voice-idle-right">
          {microphonePicker}
          <select
            className="voice-mic-select"
            aria-label={t("AI 语气风格")}
            title={t("AI 语气风格")}
            value={voiceStyle}
            disabled={recording}
            onChange={(event) => void selectStyle(normalizeVoiceStyle(event.target.value))}
          >
            <option value="patient">{t("耐心")}</option>
            <option value="gentle">{t("温柔")}</option>
            <option value="humorous">{t("幽默")}</option>
            <option value="sarcastic">{t("毒舌")}</option>
          </select>
          <div className="voice-mode-switch" role="group" aria-label={t("语聊模式")}>
            <button
              type="button"
              aria-pressed={voiceMode === "standard"}
              disabled={recording}
              title={t("标准模式")}
              onClick={() => requestModeSwitch("standard")}
            >{t("标准语音")}</button>
            <button
              type="button"
              aria-pressed={voiceMode === "live"}
              disabled={recording}
              title={t("实时语音模式")}
              onClick={() => requestModeSwitch("live")}
            >{t("实时语音")}</button>
          </div>
        </div>
      </div>}
      {(storageStatus === "对话已保存到本机" || endedNotice) && <p className="voice-transient-status" role="status">
        {[endedNotice ? t("对话已结束，麦克风已关闭") : "", storageStatus === "对话已保存到本机" ? t(storageStatus) : ""].filter(Boolean).join(" · ")}
      </p>}
    </footer>
    {liveModalOpen && <div className="voice-modal-backdrop" role="presentation" onClick={() => setLiveModalOpen(false)}>
      <div className="voice-modal" role="dialog" aria-modal="true" aria-labelledby="voice-live-modal-title" onClick={(event) => event.stopPropagation()}>
        <h2 id="voice-live-modal-title">{t("切换到实时语音模式（Live）")}</h2>
        <ul className="voice-modal-points">
          <li>{t("免提直接开口，无需按住空格，支持随时插话打断，对话像真人通话般自然流畅。")}</li>
          <li>{t("更适合已有一定开口基础、希望练习连续自然交流的进阶用户。")}</li>
          <li>
            {t("实时语音模式仅限 Pro 会员使用，积分消耗高于标准模式，具体费率请以官网说明为准。")}
            {" "}
            <a href={learningPageUrl("pricing", getUiLanguage())} target="_blank" rel="noreferrer">{t("查看费率说明")}</a>
          </li>
        </ul>
        <p className="voice-modal-tip">
          {t("如果你需要边想边说、担心思考停顿被抢话，推荐使用标准语音（按住空格说话，松开再发送）。")}
        </p>
        <label className="voice-modal-check">
          <input type="checkbox" checked={dontAskLiveAgain} onChange={(event) => setDontAskLiveAgain(event.target.checked)} />
          <span>{t("下次不再提示（可在设置中重新开启）")}</span>
        </label>
        <div className="voice-row voice-modal-actions">
          <button type="button" onClick={() => setLiveModalOpen(false)}>{t("继续用标准语音")}</button>
          <button className="voice-primary" type="button" onClick={() => {
            setLiveModalOpen(false);
            void applyMode("live", dontAskLiveAgain);
          }}>{t("切换到 Live")}</button>
        </div>
      </div>
    </div>}
  </main>;
}


export function VoiceErrorNotice({ error, onDismiss, videoId, pauseVideo }: {
  error: string;
  onDismiss: () => void;
  videoId?: string;
  pauseVideo: () => void;
}) {
  const [opening, setOpening] = useState(false);
  const [signInFailed, setSignInFailed] = useState(false);

  async function signIn() {
    if (!videoId || opening) return;
    setOpening(true);
    setSignInFailed(false);
    try {
      pauseVideo();
      await sendMessage({ type: "OPEN_VOICE_SIGN_IN", videoId, language: getUiLanguage() });
    } catch {
      setSignInFailed(true);
    } finally {
      setOpening(false);
    }
  }

  return <PanelError message={t(error)} onDismiss={onDismiss}>
      {error.includes("麦克风") && <button className="learning-login-link" type="button" onClick={() => void chrome.tabs.create({ url: chrome.runtime.getURL("options.html#services") })}>{t("授权麦克风")}</button>}
      {error === VOICE_SIGN_IN_REQUIRED && videoId &&
        <button className="panel-sign-in" type="button" onClick={() => void signIn()} disabled={opening}>
          {t("登录后回到视频继续语聊")}
        </button>}
      {signInFailed && <span role="alert">{t("无法打开登录页面，请重试")}</span>}
      {error === "今天的免费语聊已用完，可以领取 7 天 Pro 和 300 积分" && <a className="learning-login-link" href={learningPageUrl("settings/membership", getUiLanguage())} target="_blank" rel="noreferrer">{t("领取 7 天 Pro")}</a>}
      {(error === "AI 语聊仅限 Pro 会员" || error === "实时语音模式仅限 Pro 会员") && <a className="learning-login-link" href={learningPageUrl("pricing", getUiLanguage())} target="_blank" rel="noreferrer">{t("查看 / 升级套餐")}</a>}
  </PanelError>;
}
