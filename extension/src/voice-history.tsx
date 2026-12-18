import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { t } from "./shared/i18n";
import { loadVoiceTranscripts, subscribeVoiceTranscripts, type SavedVoiceTranscript, type VoiceLine } from "./shared/voice-transcripts";

export function VoiceMessage({ line }: { line: VoiceLine }) {
  return <div className="voice-line">
    <span>{line.speaker === "user" ? t("你") : "AI"}</span><p dir="auto">{line.text}</p>
  </div>;
}

export function downloadVoiceRecording(record: SavedVoiceTranscript) {
  if (!record.recording) return;
  const url = URL.createObjectURL(record.recording);
  const link = document.createElement("a");
  link.href = url;
  link.download = `tubetitle-${record.videoId}-${record.startedAt}.webm`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

type PlaybackChange = (element: HTMLAudioElement, playing: boolean) => void;

function SavedRecording({ record, onPlaybackChange }: { record: SavedVoiceTranscript; onPlaybackChange: PlaybackChange }) {
  const [url, setUrl] = useState("");
  const player = useRef<HTMLAudioElement>(null);
  const recording = record.recording;
  useEffect(() => {
    if (!recording) return;
    const source = URL.createObjectURL(recording);
    setUrl(source);
    return () => URL.revokeObjectURL(source);
  }, [recording]);
  useEffect(() => {
    const element = player.current;
    return () => { if (element) onPlaybackChange(element, false); };
  }, [url, onPlaybackChange]);
  return <div className="voice-history-audio">
    {url && <audio ref={player} controls preload="metadata" src={url} aria-label={t("语聊录音")}
      onPlay={(event) => onPlaybackChange(event.currentTarget, true)}
      onPause={(event) => onPlaybackChange(event.currentTarget, false)}
      onEnded={(event) => onPlaybackChange(event.currentTarget, false)} />}
    <button className="history-view" type="button" onClick={() => downloadVoiceRecording(record)}>{t("下载录音")}</button>
  </div>;
}

function VoiceHistoryEntry({ record, onPlaybackChange }: { record: SavedVoiceTranscript; onPlaybackChange: PlaybackChange }) {
  const [expanded, setExpanded] = useState(false);
  return <details className="voice-history-entry" onToggle={(event) => setExpanded(event.currentTarget.open)}>
    <summary>
      <time dateTime={new Date(record.startedAt).toISOString()}>{new Date(record.startedAt).toLocaleString()}</time>
      {record.recording && <small>{t("语聊录音")}</small>}
    </summary>
    {expanded && <>
      {record.recording && <SavedRecording record={record} onPlaybackChange={onPlaybackChange} />}
      {record.lines.map((line, index) => <VoiceMessage key={index} line={line} />)}
    </>}
  </details>;
}

export function VoiceHistory({ videoId, videoTitle, empty, onPlayingChange }: {
  videoId: string; videoTitle?: string; empty?: ReactNode; onPlayingChange: (playing: boolean) => void;
}) {
  const [records, setRecords] = useState<SavedVoiceTranscript[]>([]);
  const [failed, setFailed] = useState(false);
  const playing = useRef<HTMLAudioElement | null>(null);
  const trackPlayback = useCallback<PlaybackChange>((element, active) => {
    if (active) {
      const previous = playing.current;
      playing.current = element;
      if (previous && previous !== element) previous.pause();
      onPlayingChange(true);
    } else if (playing.current === element) {
      playing.current = null;
      onPlayingChange(false);
    }
  }, [onPlayingChange]);
  useEffect(() => {
    let mounted = true;
    const update = (record: SavedVoiceTranscript) => {
      if (record.videoId !== videoId) return;
      setRecords((current) => [record, ...current.filter(({ id }) => id !== record.id)]
        .sort((a, b) => b.startedAt - a.startedAt));
    };
    const unsubscribe = subscribeVoiceTranscripts(update);
    void loadVoiceTranscripts(videoId).then((loaded) => {
      if (!mounted) return;
      setRecords((current) => {
        const known = new Set(current.map(({ id }) => id));
        return [...current, ...loaded.filter(({ id }) => !known.has(id))]
          .sort((a, b) => b.startedAt - a.startedAt);
      });
    }).catch(() => { if (mounted) setFailed(true); });
    return () => { mounted = false; unsubscribe(); };
  }, [videoId]);

  if (!records.length && !failed) return empty ?? null;
  return <section className="voice-history history-tree" aria-labelledby="voice-history-title">
    <h2 id="voice-history-title">{t("AI 语聊")}</h2>
    {videoTitle && <p className="brand" dir="auto">{videoTitle}</p>}
    {failed && <p className="error" role="alert">{t("无法读取已保存的对话")}</p>}
    {records.map((record) => <VoiceHistoryEntry key={record.id} record={record} onPlaybackChange={trackPlayback} />)}
  </section>;
}
