import { useEffect, useRef, useState } from "react";
import { GeminiLiveSession, type MicrophoneDevice } from "./gemini-live-session";
import { t } from "./shared/i18n";
import { loadVoiceTranscripts, saveVoiceTranscript, type SavedVoiceTranscript, type VoiceLine } from "./shared/voice-transcripts";
import type { TranscriptPanelFrameMessage, TranscriptPanelHostMessage, TranscriptPanelSnapshot } from "./shared/types";
import { voiceReference } from "./shared/voice-context";
import { TUBITLE_SITE_URL } from "./shared/learning-sync";
import { VOICE_CREDITS_PER_MINUTE, VOICE_LIMIT_MS, type VoiceLanguage } from "../../web/src/lib/voice-protocol";

type Phase = "idle" | "connecting" | "live" | "ended" | "error";

interface VoicePanelProps {
  snapshot?: TranscriptPanelSnapshot;
  sentenceRequest?: { videoId: string; id: string };
  onSentenceRequestHandled: () => void;
  postToHost: (message: TranscriptPanelFrameMessage) => void;
  onResume: () => void;
}

export function VoicePanel({ snapshot, sentenceRequest, onSentenceRequestHandled, postToHost, onResume }: VoicePanelProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [deadline, setDeadline] = useState<number>();
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [language, setLanguage] = useState<VoiceLanguage>("auto");
  const [focusId, setFocusId] = useState<string | null | undefined>(
    sentenceRequest?.videoId === snapshot?.videoId ? sentenceRequest?.id : undefined
  );
  const [lines, setLines] = useState<VoiceLine[]>([]);
  const [saved, setSaved] = useState<SavedVoiceTranscript[]>([]);
  const [draft, setDraft] = useState<{ id: string; startedAt: number }>();
  const [storageStatus, setStorageStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [inputLevel, setInputLevel] = useState(0);
  const [microphones, setMicrophones] = useState<MicrophoneDevice[]>([]);
  const [microphoneId, setMicrophoneId] = useState("");
  const [switchingMicrophone, setSwitchingMicrophone] = useState(false);
  const [microphoneError, setMicrophoneError] = useState("");
  const [inputTranscribed, setInputTranscribed] = useState(false);
  const sessionRef = useRef<GeminiLiveSession | undefined>(undefined);
  const liveSession = useRef<GeminiLiveSession | undefined>(undefined);
  const pauseRequest = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | undefined>(undefined);
  const log = useRef<HTMLDivElement>(null);
  const busy = phase === "connecting" || phase === "live";
  const videoId = snapshot?.videoId;
  const savedDraft = saved.find(({ id }) => id === draft?.id);
  const canSave = Boolean(draft && lines.length && savedDraft?.lines !== lines);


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
    }).catch(() => { if (mounted) setStorageStatus("无法读取已保存的对话"); });
    return () => { mounted = false; };
  }, [videoId]);

  useEffect(() => {
    if (!sentenceRequest || sentenceRequest.videoId !== videoId) return;
    const sentence = snapshot?.sentences.find(({ id }) => id === sentenceRequest.id);
    onSentenceRequestHandled();
    setFocusId(sentence?.id);
    if (sentence && liveSession.current) liveSession.current.focusOn(sentence.text);
    if (!sessionRef.current) start(sentence?.id);
  }, [sentenceRequest, videoId]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines, saved]);

  function release() {
    clearTimeout(pauseRequest.current?.timer);
    pauseRequest.current = undefined;
    const session = sessionRef.current;
    sessionRef.current = undefined;
    liveSession.current = undefined;
    session?.close();
  }

  function stop() {
    release();
    setSpeaking(false);
    setDeadline(undefined);
    setPhase("ended");
  }

  useEffect(() => {
    function receive(event: MessageEvent<TranscriptPanelHostMessage>) {
      if (event.source !== window.parent || event.origin !== "https://www.youtube.com" || event.data?.source !== "tubitle-host") return;
      const message = event.data;
      const session = sessionRef.current;
      if (message.type === "PANEL_PLAYBACK" && message.playing) setPaused(false);
      if (!session) return;
      if (message.type === "VOICE_PLAYBACK_PAUSED" && message.requestId === pauseRequest.current?.id) {
        clearTimeout(pauseRequest.current?.timer);
        pauseRequest.current = undefined;
        if (message.paused) {
          liveSession.current = session;
          setPaused(true);
          session.startCapture();
        } else {
          release();
          setError("无法暂停当前视频");
          setPhase("error");
        }
      } else if (message.type === "PANEL_HIDDEN" || (message.type === "PANEL_PLAYBACK" && message.playing && liveSession.current === session)) {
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

  function start(sentenceId: string | undefined) {
    if (!snapshot?.videoId || sessionRef.current) return;
    const videoId = snapshot.videoId;
    setFocusId(sentenceId ?? null);
    setError("");
    setStorageStatus("");
    if (phase !== "error" || !draft) {
      setLines([]);
      setDraft({ id: crypto.randomUUID(), startedAt: Date.now() });
    }
    setSpeaking(false);
    setMuted(false);
    setInputLevel(0);
    setMicrophoneError("");
    setInputTranscribed(false);
    setPhase("connecting");
    const session = new GeminiLiveSession({
      ready: () => {
        const id = crypto.randomUUID();
        const timer = setTimeout(() => {
          release();
          setError("无法暂停当前视频");
          setPhase("error");
        }, 2500);
        pauseRequest.current = { id, timer };
        postToHost({ source: "tubitle-panel", type: "PAUSE_FOR_VOICE", videoId, requestId: id });
      },
      active: (remainingMs) => {
        setRemainingSeconds(Math.ceil(remainingMs / 1000));
        setDeadline(performance.now() + remainingMs);
        setPhase("live");
      },
      disconnected: (message) => {
        release();
        setSpeaking(false);
        setDeadline(undefined);
        setError(message);
        setPhase("error");
      },
      speaking: setSpeaking,
      input: setInputLevel,
      microphones: (devices, activeId) => {
        setMicrophones(devices);
        setMicrophoneId(activeId);
      },
      transcript: (speaker, text, newLine) => {
        if (speaker === "user") setInputTranscribed(true);
        setLines((current) => {
          let index = newLine ? -1 : current.length - 1;
          while (index >= 0 && current[index]?.speaker !== speaker) index--;
          if (index < 0) return [...current, { speaker, text }];
          return current.map((line, i) => i === index ? { speaker, text: line.text + text } : line);
        });
      }
    });
    sessionRef.current = session;
    void session.connect(voiceReference(snapshot, sentenceId), language);
  }

  async function switchMicrophone(deviceId: string) {
    setSwitchingMicrophone(true);
    setMicrophoneError("");
    try {
      await sessionRef.current?.switchMicrophone(deviceId);
    } catch {
      setMicrophoneError("无法切换麦克风");
    } finally {
      setSwitchingMicrophone(false);
    }
  }

  function openSettings() {
    void chrome.tabs.create({ url: chrome.runtime.getURL("options.html#services") });
  }

  async function save() {
    if (!videoId || !draft || !lines.length || saving) return;
    const record = { ...draft, videoId, lines };
    setSaving(true);
    setStorageStatus("");
    try {
      await saveVoiceTranscript(record);
      setSaved((current) => [...current.filter(({ id }) => id !== record.id), record].sort((a, b) => a.startedAt - b.startedAt));
      setStorageStatus("对话已保存到本机");
    } catch {
      setStorageStatus("无法保存对话，请重试");
    } finally {
      setSaving(false);
    }
  }

  function discussVideo() {
    setFocusId(null);
    if (liveSession.current) liveSession.current.focusOn();
    else start(undefined);
  }

  const clock = `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, "0")}`;
  const actionLabel = phase === "error" ? t("重新连接") : phase === "ended" ? t("再聊一次") : t("开始语音对话");
  return <main className="voice-page" id="voice-panel" role="tabpanel" aria-labelledby="voice-tab">
    <div className="voice-heading">
      <h1 dir="auto">{snapshot?.videoTitle || t("AI 语聊")}</h1>
      <button type="button" disabled={!videoId || phase === "connecting"} onClick={discussVideo}>{t("聊整个视频")}</button>
    </div>
    <div className="voice-log" ref={log}>
      {saved.filter(({ id }) => id !== draft?.id).map((record) => <section key={record.id}>
        <time className="voice-saved-date" dateTime={new Date(record.startedAt).toISOString()}>{new Date(record.startedAt).toLocaleString()}</time>
        {record.lines.map((line, index) => <VoiceMessage key={index} line={line} />)}
      </section>)}
      <div role="log" aria-label={t("对话转写")}>
        {lines.map((line, index) => <VoiceMessage key={index} line={line} />)}
      </div>
    </div>
    <footer className="voice-controls">
      {error && <p className="voice-error" role="alert">{t(error)}</p>}
      {phase === "live" && microphones.length > 0 && <div className="voice-row voice-input">
        <label>{t("麦克风输入")} <select value={microphoneId} disabled={switchingMicrophone}
          onChange={(event) => void switchMicrophone(event.target.value)}>
          {microphones.map((device, index) => <option key={device.id} value={device.id}>
            {device.label || t("麦克风 {0}", index + 1)}
          </option>)}
        </select></label>
        {microphoneError && <span role="alert">{t(microphoneError)}</span>}
      </div>}
      {phase === "live" && !muted && <div className="voice-row voice-input">
        <meter min={0} max={1} value={inputLevel} aria-label={t("麦克风音量")} />
        <span>{inputLevel > 0 ? t("本机检测到声音") : t("本机未检测到声音")}</span>
        {inputTranscribed && <span>{t("Gemini 已返回语音转写")}</span>}
        <button type="button" onClick={() => sessionRef.current?.finishSpeech()}>{t("说完了")}</button>
      </div>}
      <div className="voice-row voice-controls-row">
        {busy && <>
          <span className="voice-state" role="status" data-live={phase === "live" && !muted} data-speaking={speaking}>
            {phase === "connecting" ? t("正在连接…") : muted ? t("麦克风已静音") : speaking ? t("AI 正在说") : t("正在听")}
          </span>
          {phase === "live" && <time className="voice-clock">{clock}</time>}
          {speaking && <button type="button" onClick={() => sessionRef.current?.interrupt()}>{t("打断")}</button>}
          {phase === "live" && <button type="button" aria-pressed={muted} onClick={() => {
            sessionRef.current?.setMuted(!muted);
            setMuted(!muted);
          }}>{muted ? t("取消静音") : t("静音")}</button>}
          <button className="voice-end" type="button" onClick={stop}>{t("结束对话")}</button>
        </>}
        {!busy && <>
          {paused && <button type="button" onClick={onResume}>{t("继续播放")}</button>}
          <button className="voice-primary" type="button" disabled={!snapshot?.videoId} onClick={() => start(focusId === undefined ? snapshot?.sentences[snapshot.activeIndex]?.id : focusId ?? undefined)}>{actionLabel}</button>
          {error.includes("麦克风") && <button type="button" onClick={openSettings}>{t("授权麦克风")}</button>}
          {error === "请先登录 Tubitle 后使用语聊" && <button type="button" onClick={() => void chrome.tabs.create({ url: TUBITLE_SITE_URL + "/sign-in" })}>{t("登录")}</button>}
          {error === "AI 语聊仅限 Pro 会员" && <button type="button" onClick={() => void chrome.tabs.create({ url: TUBITLE_SITE_URL + "/pricing" })}>{t("查看 / 升级套餐")}</button>}
        </>}
        <label className="voice-language">{t("回复语言")} <select value={language} disabled={phase === "connecting"} onChange={(event) => {
          const next = event.target.value as VoiceLanguage;
          setLanguage(next);
          sessionRef.current?.setLanguage(next);
        }}>
          <option value="auto">{t("自动")}</option>
          <option value="source">{t("视频原语言")}</option>
          <option value="zh">中文</option>
          <option value="en">English</option>
        </select></label>
        {lines.length > 0 && <button type="button" disabled={!canSave || saving} onClick={() => void save()}>{t("保存对话")}</button>}
      </div>
      {storageStatus && <p role="status">{t(storageStatus)}</p>}
      {phase === "ended" && <p role="status">{t("对话已结束，麦克风已关闭")}</p>}
      {phase === "idle" && <p>{t("Pro 专享 · {0} 积分/分钟 · 单次最多 {1} 分钟", VOICE_CREDITS_PER_MINUTE, VOICE_LIMIT_MS / 60_000)}</p>}
      {phase === "idle" && <p>{t("开始语聊时视频会暂停。麦克风音频、视频标题和相关字幕将发送给 Gemini。")}</p>}
    </footer>
  </main>;
}

function VoiceMessage({ line }: { line: VoiceLine }) {
  return <div className="voice-line">
    <span>{line.speaker === "user" ? t("你") : "AI"}</span><p dir="auto">{line.text}</p>
  </div>;
}
