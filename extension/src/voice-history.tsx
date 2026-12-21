import { PanelError } from "./panel-errors";
import { useEffect, useRef, useState } from "react";
import { t } from "./shared/i18n";
import { type SavedVoiceTranscript, type VoiceLine } from "./shared/voice-transcripts";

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

export type PlaybackChange = (element: HTMLAudioElement, playing: boolean) => void;
type FixWebmDuration = typeof import("webm-duration-fix").default;

function SavedRecording({ record, onPlaybackChange }: { record: SavedVoiceTranscript; onPlaybackChange: PlaybackChange }) {
  const [status, setStatus] = useState<"loading" | "ready" | "unseekable" | "failed">("loading");
  const player = useRef<HTMLAudioElement>(null);
  const recording = record.recording;
  useEffect(() => {
    const element = player.current;
    if (!element || !recording) return;
    const originalUrl = URL.createObjectURL(recording);
    let repairedUrl: string | undefined;
    let disposed = false;
    let attemptedRepair = false;
    setStatus("loading");

    const useOriginalPlayback = () => {
      setStatus("unseekable");
      if (!repairedUrl) return;
      element.src = originalUrl;
      URL.revokeObjectURL(repairedUrl);
      repairedUrl = undefined;
    };
    const onMetadata = () => {
      if (Number.isFinite(element.duration) && element.duration > 0) {
        setStatus("ready");
        return;
      }
      if (attemptedRepair || !recording.type.startsWith("audio/webm")) {
        useOriginalPlayback();
        return;
      }
      // Older MediaRecorder blobs contain the audio but lack the seek metadata.
      attemptedRepair = true;
      void import("webm-duration-fix").then(({ default: fix }) => {
        // The CommonJS build can wrap its default export in the module object.
        const repair = typeof fix === "function" ? fix : (fix as { default: FixWebmDuration }).default;
        return repair(recording);
      }).then((fixed) => {
        if (disposed) return;
        repairedUrl = URL.createObjectURL(fixed);
        element.src = repairedUrl;
      }).catch(() => {
        if (!disposed) useOriginalPlayback();
      });
    };
    const onError = () => {
      if (repairedUrl) useOriginalPlayback();
      else setStatus("failed");
    };
    element.addEventListener("loadedmetadata", onMetadata);
    element.addEventListener("error", onError);
    element.src = originalUrl;
    return () => {
      disposed = true;
      element.removeEventListener("loadedmetadata", onMetadata);
      element.removeEventListener("error", onError);
      element.removeAttribute("src");
      element.load();
      URL.revokeObjectURL(originalUrl);
      if (repairedUrl) URL.revokeObjectURL(repairedUrl);
    };
  }, [recording]);
  useEffect(() => {
    const element = player.current;
    return () => { if (element) onPlaybackChange(element, false); };
  }, [recording, onPlaybackChange]);
  return <div className="voice-history-audio">
    {status === "loading" && <span className="brand" role="status">{t("正在加载…")}</span>}
    {status === "failed" && <PanelError message={t("音频播放失败，该格式可能不受浏览器支持。")} />}
    <audio ref={player} controls={status !== "loading" && status !== "failed"} hidden={status === "loading" || status === "failed"} preload="metadata"
      className={status === "unseekable" ? "voice-audio-unseekable" : undefined} aria-label={t("语聊录音")}
      onPlay={(event) => onPlaybackChange(event.currentTarget, true)}
      onPause={(event) => onPlaybackChange(event.currentTarget, false)}
      onEnded={(event) => onPlaybackChange(event.currentTarget, false)} />
    <button className="history-view" type="button" onClick={() => downloadVoiceRecording(record)}>{t("下载录音")}</button>
  </div>;
}

export function VoiceHistoryDetails({ record, onPlaybackChange }: { record: SavedVoiceTranscript; onPlaybackChange: PlaybackChange }) {
  return <section className="history-entry-detail" aria-label={t("对话转写")}>
    {record.recording && <SavedRecording record={record} onPlaybackChange={onPlaybackChange} />}
    {record.lines.map((line, index) => <VoiceMessage key={index} line={line} />)}
  </section>;
}
