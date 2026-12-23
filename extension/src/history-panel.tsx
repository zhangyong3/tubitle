import { PanelError } from "./panel-errors";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnalysisText } from "./analysis-text";
import { DictionaryLookupResults, type DictionaryLookupConfig } from "./dictionary-lookup-results";
import { HistoryDeleteButton } from "./history-delete-button";
import { VoiceHistoryDetails, type PlaybackChange } from "./voice-history";
import { getUiLanguage, t } from "./shared/i18n";
import { historyVideoTarget } from "./shared/history-navigation";
import { normalizeDictionaryText } from "./shared/dictionary-lookup";
import { sourceLanguage } from "./shared/languages";
import { groupHistoryByDate, type DictionaryHistoryEntry, type SidebarHistoryEntry } from "./shared/sidebar-history";
import { formatCaptionTime } from "./shared/transcript-notes";
import { deleteVoiceTranscripts, loadVoiceTranscripts, subscribeVoiceTranscripts, type SavedVoiceTranscript } from "./shared/voice-transcripts";

const categories = ["words", "sentences", "voice"] as const;
type Category = typeof categories[number];
type HistoryItem = { id: string; createdAt: number; title: string; metadata: string } &
  ({ record: SavedVoiceTranscript } | { entry: SidebarHistoryEntry; preview?: string });

function HistoryWordLookup({ entry, config }: { entry: DictionaryHistoryEntry; config: DictionaryLookupConfig }) {
  const [word, setWord] = useState(entry.word);
  return <section className="history-entry-detail">
    {word !== entry.word && <strong dir="auto">{word}</strong>}
    <DictionaryLookupResults word={word} config={config}
      sourceLanguage={entry.sourceLanguage || sourceLanguage(entry.context ?? "")}
      onSearch={(next) => {
        const normalized = normalizeDictionaryText(next);
        if (normalized) setWord(normalized);
      }} />
  </section>;
}

function SavedEntryDetails({ entry, config }: {
  entry: SidebarHistoryEntry;
  config: DictionaryLookupConfig;
}) {
  if (entry.type === "dictionary") return <HistoryWordLookup entry={entry} config={config} />;
  return <section className="history-entry-detail">
    <AnalysisText value={entry.result} language={entry.type === "analysis" ? entry.targetLanguage : undefined}
      plain={entry.type === "translation"} />
  </section>;
}

export function HistoryPanel({ entries, checkingOwner, dictionaryConfig, onDelete, onPlayingChange, initialCategory = "words" }: {
  entries: SidebarHistoryEntry[];
  checkingOwner: boolean;
  dictionaryConfig: DictionaryLookupConfig;
  onDelete: (ids: string[]) => Promise<unknown>;
  onPlayingChange: (playing: boolean) => void;
  initialCategory?: Category;
}) {
  const [category, setCategory] = useState(initialCategory);
  const [records, setRecords] = useState<SavedVoiceTranscript[]>();
  const [voiceLoadFailed, setVoiceLoadFailed] = useState(false);
  const [expanded, setExpanded] = useState<string>();
  const [selecting, setSelecting] = useState(false);
  const [checked, setChecked] = useState<Set<string>>(new Set());
  const [pending, setPending] = useState<string[]>([]);
  const [deleting, setDeleting] = useState(false);
  const [deleteFailed, setDeleteFailed] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const selectAll = useRef<HTMLInputElement>(null);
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
    if (category !== "voice") return;
    let current = true;
    let revision = 0;
    const refresh = () => {
      const request = ++revision;
      void loadVoiceTranscripts().then((loaded) => {
        if (!current || request !== revision) return;
        setRecords(loaded);
        setVoiceLoadFailed(false);
      }).catch(() => {
        if (current && request === revision) setVoiceLoadFailed(true);
      });
    };
    const unsubscribe = subscribeVoiceTranscripts(refresh);
    refresh();
    return () => { current = false; unsubscribe(); };
  }, [category]);

  const voice = category === "voice";
  const items: HistoryItem[] = voice
    ? (records ?? []).map((record) => ({
      id: record.id, createdAt: record.startedAt, record,
      title: record.focusSentence || record.lines.find(({ speaker, text }) => speaker === "user" && text.trim())?.text || t("AI 语聊"),
      metadata: [record.videoTitle || t("原视频"), typeof record.durationSeconds === "number" ? formatCaptionTime(record.durationSeconds * 1000) : "", record.recording ? t("语聊录音") : ""].filter(Boolean).join(" · ")
    }))
    : entries.filter((entry) => category === "words" ? entry.type === "dictionary" : entry.type !== "dictionary").map((entry) => {
      const target = historyVideoTarget(entry);
      return {
        id: entry.id, createdAt: entry.createdAt, entry,
        title: entry.type === "dictionary" ? entry.word : entry.sentence,
        preview: entry.type === "dictionary" ? undefined : entry.result.replace(/\s+/g, " ").trim().slice(0, 100),
        metadata: target ? `${entry.videoTitle || t("原视频")} · ${formatCaptionTime(target.startMs)}` : t("无视频位置")
      };
    });
  const selectedIds = items.filter(({ id }) => checked.has(id)).map(({ id }) => id);
  const allSelected = items.length > 0 && selectedIds.length === items.length;
  const waiting = voice ? records === undefined && !voiceLoadFailed : checkingOwner;
  useEffect(() => {
    if (selectAll.current) selectAll.current.indeterminate = selectedIds.length > 0 && !allSelected;
  }, [selectedIds.length, allSelected, selecting]);

  function changeCategory(next: Category) {
    if (next === category) return;
    setCategory(next);
    setExpanded(undefined);
    setSelecting(false);
    setChecked(new Set());
    setDeleteFailed(false);
  }

  function confirmDelete(ids: string[]) {
    if (!ids.length) return;
    setPending(ids);
    setDeleteFailed(false);
    dialog.current?.showModal();
  }

  async function removePending() {
    if (deleting) return;
    setDeleting(true);
    setDeleteFailed(false);
    try {
      if (voice) {
        await deleteVoiceTranscripts(pending);
        const deleted = new Set(pending);
        setRecords((current) => current?.filter(({ id }) => !deleted.has(id)));
        setExpanded((current) => current && deleted.has(current) ? undefined : current);
      } else {
        await onDelete(pending);
      }
      setSelecting(false);
      setChecked(new Set());
      dialog.current?.close();
    } catch {
      dialog.current?.close();
      setDeleteFailed(true);
    } finally {
      setDeleting(false);
    }
  }

  const categoryLabels = [t("词汇"), t("句子"), t("语音聊天")];
  return <main className="history-page" id="history-panel" role="tabpanel" aria-labelledby="history-tab">
    <header className="history-header">
      <h1>{t("历史记录")}</h1>
      {(items.length > 0 || selecting) && <button type="button" className="history-bulk-toggle" aria-pressed={selecting} onClick={() => {
        setSelecting(!selecting);
        setChecked(new Set());
        setExpanded(undefined);
      }}>{selecting ? t("取消选择") : t("批量删除")}</button>}
    </header>
    <div className="history-tabs" role="tablist" aria-label={t("历史记录")} onKeyDown={(event) => {
      const index = categories.indexOf(category);
      const next = event.key === "ArrowLeft" ? (index + 2) % 3 : event.key === "ArrowRight" ? (index + 1) % 3
        : event.key === "Home" ? 0 : event.key === "End" ? 2 : -1;
      if (next === -1) return;
      event.preventDefault();
      changeCategory(categories[next]!);
      event.currentTarget.querySelectorAll("button")[next]?.focus();
    }}>
      {categories.map((name, index) => <button key={name} type="button" id={`history-tab-${name}`}
        role="tab" aria-selected={category === name} aria-controls="history-timeline"
        tabIndex={category === name ? 0 : -1} onClick={() => changeCategory(name)}>{categoryLabels[index]}</button>)}
    </div>
    <div id="history-timeline" role="tabpanel" aria-labelledby={`history-tab-${category}`}>
      {selecting && <div className="history-bulk-controls">
        <label><input ref={selectAll} type="checkbox" checked={allSelected} disabled={!items.length}
          onChange={(event) => setChecked(new Set(event.target.checked ? items.map(({ id }) => id) : []))} />{t("全选当前分类")}</label>
        <span role="status">{t("已选 {0} 条", selectedIds.length)}</span>
        <button type="button" className="collapse-panel history-confirm-delete" disabled={!selectedIds.length}
          onClick={() => confirmDelete(selectedIds)}>{t("删除所选")}</button>
      </div>}
      {voice && voiceLoadFailed && <PanelError message={t("无法读取已保存的对话")} />}
      {deleteFailed && <PanelError message={t("删除失败，请重试")}>
        <button type="button" className="learning-login-link" onClick={() => confirmDelete(pending)}>{t("重试")}</button>
      </PanelError>}
      {!waiting && !items.length && !(voice && voiceLoadFailed) && <div className="status empty">{t("暂无历史记录")}</div>}
      <div className="history-tree" key={category}>
        {groupHistoryByDate(items).map((group, index) => <details className="history-date" key={group.date} open={index === 0}>
          <summary><span>{group.date}</span><small>{t("记录数：{0}", group.entries.length)}</small></summary>
          <div className="history-date-branches history-list">
            {group.entries.map((item) => {
              const stamp = new Date(item.createdAt);
              const title = <span className="history-content"><strong dir="auto">{item.title}</strong>
                {"preview" in item && item.preview && <small dir="auto">{item.preview}</small>}
                <small dir="auto">{item.metadata}</small>
              </span>;
              const time = <time dateTime={stamp.toISOString()}>{stamp.toLocaleTimeString(getUiLanguage(), { hour: "2-digit", minute: "2-digit" })}</time>;
              return <div className="history-entry" key={item.id}>
                {selecting ? <label className="history-item history-select-item">
                  <input type="checkbox" checked={checked.has(item.id)} onChange={(event) => {
                    const selected = event.target.checked;
                    setChecked((previous) => {
                      const next = new Set(previous);
                      if (selected) next.add(item.id);
                      else next.delete(item.id);
                      return next;
                    });
                  }} />{title}{time}
                </label> : <article className="history-item history-tree-item">
                  <button type="button" className="history-jump" aria-expanded={expanded === item.id}
                    onClick={() => setExpanded(expanded === item.id ? undefined : item.id)}>{title}</button>
                  <div className="history-record-actions">
                    {time}
                    <svg className="history-disclosure" viewBox="0 0 12 12" aria-hidden="true" data-expanded={expanded === item.id}>
                      <path d={expanded === item.id ? "m3 4.5 3 3 3-3" : "m4.5 3 3 3-3 3"} />
                    </svg>
                    <HistoryDeleteButton label={t("删除记录：{0}", item.title)} onClick={() => confirmDelete([item.id])} />
                  </div>
                </article>}
                {expanded === item.id && !selecting && ("record" in item
                  ? <VoiceHistoryDetails record={item.record} onPlaybackChange={trackPlayback} />
                  : <SavedEntryDetails entry={item.entry} config={dictionaryConfig} />)}
              </div>;
            })}
          </div>
        </details>)}
      </div>
    </div>
    <dialog className="history-delete-dialog" ref={dialog} aria-labelledby="history-delete-title" onCancel={(event) => {
      if (deleting) event.preventDefault();
    }}>
      <h2 id="history-delete-title">{t("删除所选的 {0} 条记录？", pending.length)}</h2>
      <p>{voice ? t("所选语聊的对话文字及录音会从本机删除。") : t("所选记录会从本机历史中删除。")}</p>
      <div className="history-dialog-actions">
        <button className="collapse-panel" type="button" autoFocus disabled={deleting} onClick={() => dialog.current?.close()}>{t("取消")}</button>
        <button className="collapse-panel history-confirm-delete" type="button" disabled={deleting} onClick={() => void removePending()}>{t("确认删除")}</button>
      </div>
    </dialog>
  </main>;
}
