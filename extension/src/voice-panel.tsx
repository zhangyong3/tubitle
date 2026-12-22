import { recentClip } from "./coach-audio";
import { SpeakingCoachPanel, type CoachView } from "./speaking-coach";
import { resultText } from "../../web/src/lib/coach-protocol";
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
import {
  DEFAULT_VOICE_PREFERENCES,
  getVoicePreferences,
  normalizeVoiceMode,
  VOICE_PREFERENCE_KEYS
} from "./shared/voice-preferences";
import type { VoiceMode } from "../../web/src/lib/voice-protocol";

type Phase = "idle" | "connecting" | "live" | "ended" | "error";

export type VoiceNoticeKind = "connection" | "recording" | "storage";

interface VoicePanelProps {
  snapshot?: TranscriptPanelSnapshot;
  sentenceRequest?: { videoId: string; id: string; retell?: boolean };
  onSentenceRequestHandled: () => void;
  postToHost: (message: TranscriptPanelFrameMessage) => void;
  onResume: () => void;
  onNotice: (kind: VoiceNoticeKind, message: string) => void;
}

export function VoicePanel({ snapshot, sentenceRequest, onSentenceRequestHandled, postToHost, onResume, onNotice }: VoicePanelProps) {
  const [coach,setCoach] = useState<CoachView>();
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
  const [endedNotice, setEndedNotice] = useState(false);
  const [systemNotice, setSystemNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordingFile, setRecordingFile] = useState<SavedVoiceTranscript>();
  const [paused, setPaused] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [holdingTalk, setHoldingTalk] = useState(false);
  const [pushToTalk, setPushToTalk] = useState(false);
  const [voiceMode, setVoiceMode] = useState<VoiceMode>(DEFAULT_VOICE_PREFERENCES.mode);
  const [microphone, setMicrophone] = useState(DEFAULT_VOICE_PREFERENCES.microphone);
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([]);
  const [confirmLiveMode, setConfirmLiveMode] = useState(DEFAULT_VOICE_PREFERENCES.confirmLiveMode);
  const [liveModalOpen, setLiveModalOpen] = useState(false);
  const [dontAskLiveAgain, setDontAskLiveAgain] = useState(false);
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
    if (busy || recording || deviceId === microphone) return;
    setMicrophone(deviceId);
    try {
      await chrome.storage.local.set({ [VOICE_PREFERENCE_KEYS.microphone]: deviceId });
    } catch {
      onNotice("storage", "保存失败，请重试");
    }
  }

  async function applyMode(next: VoiceMode, disableConfirm = false) {
    setVoiceMode(next);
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
    if (!storageStatus && !endedNotice) return;
    const timer = setTimeout(() => {
      setStorageStatus("");
      setEndedNotice(false);
    }, 4000);
    return () => clearTimeout(timer);
  }, [storageStatus, endedNotice]);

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

  useEffect(() => () => {
    if (videoId) postToHost({ source: "tubitle-panel", type: "VOICE_PLAYER_STATE", videoId, visible: false, input: 0, pushToTalk: false });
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
    if (sentence && liveSession.current && !coach) {
      sentenceSync.current?.focus(sentence);
      liveSession.current.focusOn(sentence.text);
    }
    if (!sessionRef.current) start(sentence?.id, sentenceRequest.retell);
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
    setHoldingTalk(false);
    setPushToTalk(false);
    setDeadline(undefined);
    setEndedNotice(true);
    setPhase("ended");
  }

  useEffect(() => {
    if (phase !== "live" || !pushToTalk) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.code !== "Space" || event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (target && ["INPUT", "TEXTAREA", "SELECT"].includes(target.tagName)) return;
      event.preventDefault();
      sessionRef.current?.interrupt();
      sessionRef.current?.setMuted(false);
      setHoldingTalk(true);
    };
    const onKeyUp = (event: KeyboardEvent) => {
      if (event.code !== "Space") return;
      event.preventDefault();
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
      } else if (message.type === "VOICE_PTT" && session.pushToTalk) {
        if (message.active) {
          session.interrupt();
          session.setMuted(false);
          setHoldingTalk(true);
        } else {
          session.setMuted(true);
          setHoldingTalk(false);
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

  function start(sentenceId: string | undefined, retell=false) {
    if (!snapshot?.videoId || sessionRef.current || recording) return;
    const source = snapshot;
    const clip=retell?recentClip(source):undefined;
    if (clip && !clip.recent.length) return;
    setCoach(undefined);
    const videoId = snapshot.videoId;
    setFocusId(sentenceId ?? null);
    setStorageStatus("");
    setEndedNotice(false);
    setSystemNotice("");
    const sentence = source.sentences.find(({ id }) => id === sentenceId);
    const chat: SavedVoiceTranscript = !retell && phase === "error" && draft && recordedDraft.current !== draft.id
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
      coach: clip ? (state,audio)=>{
        if(sessionRef.current!==session)return;
        if (state.retryText) {
          chat.lines = appendVoiceLine(chat.lines,"user",state.retryText,true);
          setLines(chat.lines);
        }
        setCoach({state,audio,hints:clip.hints,since:performance.now()});
        if(state.phase==="done" && state.target && owner){
          const first=clip.recent[0]!;
          const sentence={...first,text:state.target.text,endMs:clip.recent[clip.recent.length-1]!.endMs};
          const summary=[state.score===undefined?"":"流利度 "+state.score+"/100",state.target.cue,state.result?resultText[state.result]:""].filter(Boolean).join(" · ");
          const record=voiceLearningRecord(chat.id,source,sentence,[...chat.lines,{speaker:"assistant",text:summary}]);
          if(record)void sendMessage({type:"LEARNING_SYNC_ENQUEUE",owner,record}).catch(()=>onNotice("storage","保存失败，请重试"));
        }
      }:undefined,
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
      transcript: (speaker, text, newLine) => {
        chat.lines = appendVoiceLine(chat.lines, speaker, text, newLine);
        if (focused) focused.lines = appendVoiceLine(focused.lines, speaker, text, newLine);
        setLines(chat.lines);
      }
    });
    sessionRef.current = session;
    if (phase !== "error" || !voiceSessionId.current) voiceSessionId.current = crypto.randomUUID();
    void session.connect(clip?.video ?? voiceReference(snapshot, sentenceId), voiceSessionId.current);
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

  if(coach && (busy||coach.state.phase==="done")) {
    return <SpeakingCoachPanel view={coach} level={inputLevel} lines={lines}
      action={action=>sessionRef.current?.coachAction(action)}
      exit={()=>{stop();setCoach(undefined)}}
      resume={()=>{setCoach(undefined);onResume()}}/>;
  }
  const canRetell = !busy && snapshot && recentClip(snapshot).recent.length>0;
  const clock = `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, "0")}`;
  const liveStatus = phase === "connecting" ? t("正在连接…")
    : speaking ? t("AI 正在说")
    : pushToTalk && !holdingTalk ? t("按住空格说话")
    : inputLevel > 0 ? t("本机检测到声音") : t("正在听");
  const actionLabel = phase === "error" ? t("重新连接") : phase === "ended" ? t("再聊一次") : t("开始语音对话");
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
    {!busy && <div className="coach-entry">
      <strong>30 秒复述</strong>
      <span>{canRetell?"讲讲刚才的视频，再跟老师练一句。":"看完一段带字幕的视频后就能练习。"}</span>
      <button className="voice-primary" disabled={!canRetell || recording} onClick={()=>start(undefined,true)}>开始复述</button>
      <small>英语 · Pro Live · 20 积分/分钟</small>
    </div>}
    <footer className="voice-controls">
      {busy ? <div className="voice-row voice-live-controls">
        <div className="voice-row voice-status">
          {recording && <span className="voice-rec-dot" role="status" title={t("正在录音")} aria-label={t("正在录音")} />}
          {phase === "live" && <time className="voice-clock">{clock}</time>}
          <span className="voice-state" role="status" data-live={phase === "live"} data-speaking={speaking} title={liveStatus}>{liveStatus}</span>
        </div>
        <div className="voice-row voice-live-actions">
          <button className="voice-icon-btn" type="button" disabled={!videoId || phase === "connecting"} title={t("聊整个视频")} aria-label={t("聊整个视频")} onClick={discussVideo}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><polygon points="10 9 15 12 10 15 10 9" /></svg>
          </button>
          {pushToTalk ? (
            <button
              type="button"
              disabled={phase !== "live"}
              aria-pressed={holdingTalk}
              onPointerDown={() => {
                if (phase !== "live") return;
                sessionRef.current?.interrupt();
                sessionRef.current?.setMuted(false);
                setHoldingTalk(true);
              }}
              onPointerUp={() => {
                sessionRef.current?.setMuted(true);
                setHoldingTalk(false);
              }}
              onPointerLeave={() => {
                if (!holdingTalk) return;
                sessionRef.current?.setMuted(true);
                setHoldingTalk(false);
              }}
              onPointerCancel={() => {
                sessionRef.current?.setMuted(true);
                setHoldingTalk(false);
              }}
            >{t("按住空格说话")}</button>
          ) : (
            <button type="button" disabled={phase !== "live"} onClick={() => sessionRef.current?.finishSpeech()}>{t("说完了")}</button>
          )}
          <button className="voice-end" type="button" onClick={stop}>{t("结束对话")}</button>
        </div>
      </div> : <div className="voice-row voice-idle-controls">
        <div className="voice-row voice-idle-left">
          {paused && <button className="voice-icon-btn" type="button" title={t("继续播放")} aria-label={t("继续播放")} onClick={onResume}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><polygon points="6 4 20 12 6 20 6 4" /></svg>
          </button>}
          <button className="voice-primary" type="button" disabled={!snapshot?.videoId || recording} onClick={() => start(focusId === undefined ? snapshot?.sentences[snapshot.activeIndex]?.id : focusId ?? undefined)}>{actionLabel}</button>
          <button className="voice-icon-btn" type="button" disabled={!videoId || recording} title={t("聊整个视频")} aria-label={t("聊整个视频")} onClick={discussVideo}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="2" /><polygon points="10 9 15 12 10 15 10 9" /></svg>
          </button>
          {lines.length > 0 && <button className="voice-icon-btn" type="button" disabled={!canSave || saving} title={t("保存对话")} aria-label={t("保存对话")} onClick={() => void save()}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2z" /><polyline points="17 21 17 13 7 13 7 21" /><polyline points="7 3 7 8 15 8" /></svg>
          </button>}
          {recordingFile && <button className="voice-icon-btn" type="button" title={t("下载录音")} aria-label={t("下载录音")} onClick={() => downloadVoiceRecording(recordingFile)}>
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" /><polyline points="7 10 12 15 17 10" /><line x1="12" y1="15" x2="12" y2="3" /></svg>
          </button>}
        </div>
        <div className="voice-row voice-idle-right">
          <select
            className="voice-mic-select"
            aria-label={t("麦克风输入")}
            title={t("麦克风输入")}
            value={microphone}
            disabled={recording}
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
        <h2 id="voice-live-modal-title">{t("启用实时语音模式")}</h2>
        <p>
          {t("实时语音模式仅限 Pro 会员使用，积分消耗高于标准模式，具体费率请以官网说明为准。")}
          {" "}
          <a href={learningPageUrl("pricing", getUiLanguage())} target="_blank" rel="noreferrer">{t("查看费率说明")}</a>
        </p>
        <label className="voice-modal-check">
          <input type="checkbox" checked={dontAskLiveAgain} onChange={(event) => setDontAskLiveAgain(event.target.checked)} />
          <span>{t("下次不再提示（可在设置中重新开启）")}</span>
        </label>
        <div className="voice-row voice-modal-actions">
          <button type="button" onClick={() => setLiveModalOpen(false)}>{t("取消")}</button>
          <button className="voice-primary" type="button" onClick={() => {
            setLiveModalOpen(false);
            void applyMode("live", dontAskLiveAgain);
          }}>{t("继续启用")}</button>
        </div>
      </div>
    </div>}
  </main>;
}


export function VoiceErrorNotice({ error, onDismiss }: { error: string; onDismiss: () => void }) {
  return <PanelError message={t(error)} onDismiss={onDismiss}>
      {error.includes("麦克风") && <button className="learning-login-link" type="button" onClick={() => void chrome.tabs.create({ url: chrome.runtime.getURL("options.html#services") })}>{t("授权麦克风")}</button>}
      {error === "请先登录 Tubitle 后使用语聊" && <SignInButton />}
      {error === "今天的免费语聊已用完，可以领取 7 天 Pro 和 300 积分" && <a className="learning-login-link" href={learningPageUrl("settings/membership", getUiLanguage())} target="_blank" rel="noreferrer">{t("领取 7 天 Pro")}</a>}
      {(error === "AI 语聊仅限 Pro 会员" || error === "实时语音模式仅限 Pro 会员") && <a className="learning-login-link" href={learningPageUrl("pricing", getUiLanguage())} target="_blank" rel="noreferrer">{t("查看 / 升级套餐")}</a>}
  </PanelError>;
}
