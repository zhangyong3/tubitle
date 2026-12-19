import { SignInButton } from "./sign-in-button";
import { PanelError } from "./panel-errors";
import { useEffect, useRef, useState } from "react";
import { GeminiLiveSession } from "./gemini-live-session";
import { getUiLanguage, t } from "./shared/i18n";
import { downloadVoiceRecording, VoiceMessage } from "./voice-history";
import { loadVoiceTranscripts, saveVoiceTranscript, type SavedVoiceTranscript, type VoiceLine } from "./shared/voice-transcripts";
import type { TranscriptPanelFrameMessage, TranscriptPanelHostMessage, TranscriptPanelSentence, TranscriptPanelSnapshot } from "./shared/types";
import { voiceReference } from "./shared/voice-context";
import { learningPageUrl } from "./shared/learning-sync";
import { appendVoiceLine, voiceLearningRecord } from "./shared/voice-learning";
import { sendMessage } from "./shared/messaging";

type Phase = "idle" | "connecting" | "live" | "ended" | "error";

export type VoiceNoticeKind = "connection" | "recording" | "storage";

interface VoicePanelProps {
  snapshot?: TranscriptPanelSnapshot;
  sentenceRequest?: { videoId: string; id: string };
  onSentenceRequestHandled: () => void;
  postToHost: (message: TranscriptPanelFrameMessage) => void;
  onResume: () => void;
  onNotice: (kind: VoiceNoticeKind, message: string) => void;
}

export function VoicePanel({ snapshot, sentenceRequest, onSentenceRequestHandled, postToHost, onResume, onNotice }: VoicePanelProps) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [deadline, setDeadline] = useState<number>();
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [focusId, setFocusId] = useState<string | null | undefined>(
    sentenceRequest?.videoId === snapshot?.videoId ? sentenceRequest?.id : undefined
  );
  const [lines, setLines] = useState<VoiceLine[]>([]);
  const [saved, setSaved] = useState<SavedVoiceTranscript[]>([]);
  const [draft, setDraft] = useState<SavedVoiceTranscript>();
  const recordedDraft = useRef<string | undefined>(undefined);
  const [storageStatus, setStorageStatus] = useState("");
  const [saving, setSaving] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingFile, setRecordingFile] = useState<SavedVoiceTranscript>();
  const [paused, setPaused] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [inputLevel, setInputLevel] = useState(0);
  const voiceSessionId = useRef<string | undefined>(undefined);
  const sessionRef = useRef<GeminiLiveSession | undefined>(undefined);
  const liveSession = useRef<GeminiLiveSession | undefined>(undefined);
  const sentenceSync = useRef<{ focus: (sentence?: TranscriptPanelSentence) => void; finish: () => void } | undefined>(undefined);
  const pauseRequest = useRef<{ id: string; timer: ReturnType<typeof setTimeout> } | undefined>(undefined);
  const log = useRef<HTMLDivElement>(null);
  const busy = phase === "connecting" || phase === "live";
  const videoId = snapshot?.videoId;
  const savedDraft = saved.find(({ id }) => id === draft?.id);
  const canSave = Boolean(draft && lines.length && savedDraft?.lines !== lines);

  useEffect(() => {
    if (!videoId) return;
    postToHost({ source: "tubitle-panel", type: "VOICE_PLAYER_STATE", videoId, visible: busy, input: busy ? inputLevel : 0 });
  }, [videoId, busy, inputLevel, postToHost]);

  useEffect(() => () => {
    if (videoId) postToHost({ source: "tubitle-panel", type: "VOICE_PLAYER_STATE", videoId, visible: false, input: 0 });
  }, [videoId, postToHost]);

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
    const sentence = snapshot?.sentences.find(({ id }) => id === sentenceRequest.id);
    onSentenceRequestHandled();
    setFocusId(sentence?.id);
    if (sentence && liveSession.current) {
      sentenceSync.current?.focus(sentence);
      liveSession.current.focusOn(sentence.text);
    }
    if (!sessionRef.current) start(sentence?.id);
  }, [sentenceRequest, videoId]);

  useEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [lines, saved]);

  function release() {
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
          onNotice("connection", "无法暂停当前视频");
          setPhase("error");
        }
      } else if (message.type === "END_VOICE" || message.type === "PANEL_HIDDEN" || (message.type === "PANEL_PLAYBACK" && message.playing && liveSession.current === session)) {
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
    if (!snapshot?.videoId || sessionRef.current || recording) return;
    const source = snapshot;
    const videoId = snapshot.videoId;
    setFocusId(sentenceId ?? null);
    setStorageStatus("");
    const sentence = source.sentences.find(({ id }) => id === sentenceId);
    const chat: SavedVoiceTranscript = phase === "error" && draft && recordedDraft.current !== draft.id
      ? { ...draft, lines }
      : { id: crypto.randomUUID(), videoId, videoTitle: snapshot.videoTitle, startedAt: Date.now(), focusSentence: sentence?.text, lines: [] };
    setDraft(chat);
    setLines(chat.lines);
    setSpeaking(false);
    setInputLevel(0);
    setPhase("connecting");
    type SentenceConversation = { id: string; sentence: TranscriptPanelSentence; lines: VoiceLine[] };
    const conversations: SentenceConversation[] = [];
    let focused: SentenceConversation | undefined;
    let owner = "";
    let callStartedAt: number | undefined;
    const focus = (sentence?: TranscriptPanelSentence) => {
      if (sentence?.id === focused?.sentence.id) return;
      focused = sentence ? { id: crypto.randomUUID(), sentence, lines: [] } : undefined;
      if (focused) conversations.push(focused);
    };
    focus(sentence);
    sentenceSync.current = {
      focus,
      finish: () => {
        if (callStartedAt !== undefined) {
          chat.durationSeconds = Math.ceil((performance.now() - callStartedAt) / 1000);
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
        setRemainingSeconds(Math.ceil(remainingMs / 1000));
        setDeadline(performance.now() + remainingMs);
        setPhase("live");
      },
      disconnected: (message) => {
        release();
        setSpeaking(false);
        setDeadline(undefined);
        onNotice("connection", message);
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
      transcript: (speaker, text, newLine) => {
        chat.lines = appendVoiceLine(chat.lines, speaker, text, newLine);
        if (focused) focused.lines = appendVoiceLine(focused.lines, speaker, text, newLine);
        setLines(chat.lines);
      }
    });
    sessionRef.current = session;
    if (phase !== "error" || !voiceSessionId.current) voiceSessionId.current = crypto.randomUUID();
    void session.connect(voiceReference(snapshot, sentenceId), voiceSessionId.current);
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

  function discussVideo() {
    setFocusId(null);
    if (liveSession.current) {
      sentenceSync.current?.focus();
      liveSession.current.focusOn();
    }
    else start(undefined);
  }

  const clock = `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, "0")}`;
  const liveStatus = phase === "connecting" ? t("正在连接…")
    : speaking ? t("AI 正在说")
    : inputLevel > 0 ? t("本机检测到声音") : t("正在听");
  const actionLabel = phase === "error" ? t("重新连接") : phase === "ended" ? t("再聊一次") : t("开始语音对话");
  return <main className="voice-page" id="voice-panel" role="tabpanel" aria-labelledby="voice-tab">
    <div className="voice-heading">
      <h1 dir="auto">{snapshot?.videoTitle || t("AI 语聊")}</h1>
      <button type="button" disabled={!videoId || phase === "connecting" || (!busy && recording)} onClick={discussVideo}>{t("聊整个视频")}</button>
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
      {busy ? <div className="voice-row voice-live-controls">
        <div className="voice-row voice-status">
          <span className="voice-state" role="status" data-live={phase === "live"} data-speaking={speaking}>{liveStatus}</span>
          {recording && <span role="status">{t("正在录音")}</span>}
          {phase === "live" && <time className="voice-clock">{clock}</time>}
        </div>
        <div className="voice-row">
          <button type="button" disabled={phase !== "live"} onClick={() => sessionRef.current?.finishSpeech()}>{t("说完了")}</button>
          <button className="voice-end" type="button" onClick={stop}>{t("结束对话")}</button>
        </div>
      </div> : <div className="voice-row">
          {paused && <button type="button" onClick={onResume}>{t("继续播放")}</button>}
          <button className="voice-primary" type="button" disabled={!snapshot?.videoId || recording} onClick={() => start(focusId === undefined ? snapshot?.sentences[snapshot.activeIndex]?.id : focusId ?? undefined)}>{actionLabel}</button>
          {lines.length > 0 && <button type="button" disabled={!canSave || saving} onClick={() => void save()}>{t("保存对话")}</button>}
          {recordingFile && <button type="button" onClick={() => downloadVoiceRecording(recordingFile)}>{t("下载录音")}</button>}
        </div>}
      {storageStatus === "对话已保存到本机" && <p role="status">{t(storageStatus)}</p>}
      {phase === "ended" && <p role="status">{t("对话已结束，麦克风已关闭")}</p>}
    </footer>
  </main>;
}


export function VoiceErrorNotice({ error, onDismiss }: { error: string; onDismiss: () => void }) {
  return <PanelError message={t(error)} onDismiss={onDismiss}>
      {error.includes("麦克风") && <button className="learning-login-link" type="button" onClick={() => void chrome.tabs.create({ url: chrome.runtime.getURL("options.html#services") })}>{t("授权麦克风")}</button>}
      {error === "请先登录 Tubitle 后使用语聊" && <SignInButton />}
      {error === "今天的免费语聊已用完，可以领取 7 天 Pro 和 300 积分" && <a className="learning-login-link" href={learningPageUrl("settings/membership", getUiLanguage())} target="_blank" rel="noreferrer">{t("领取 7 天 Pro")}</a>}
      {error === "AI 语聊仅限 Pro 会员" && <a className="learning-login-link" href={learningPageUrl("pricing", getUiLanguage())} target="_blank" rel="noreferrer">{t("查看 / 升级套餐")}</a>}
  </PanelError>;
}
