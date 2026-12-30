import { SavedDictionaries } from './saved-dictionaries';
import { readDictionarySnapshots } from '@/lib/dictionary-snapshots';
import { useEffect, useEffectEvent, useMemo, useRef, useState } from 'react';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BookOpen, ChevronDown, ChevronLeft, ChevronRight, Pause, Play, Repeat, Rewind, RotateCcw, Search, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { useSession } from '@/core/auth/client';
import { apiDelete, apiGet, apiPatch } from '@/lib/api-client';
import { estimateLearningClipEnd, formatVideoTime, videoLink, type LearningList, type LearningItem, type LearningSourceType } from '@/lib/learning';
import { localizeAnalysisHeadings, localizeLearningNote } from '@/lib/analysis-headings';
import { isVoiceLearningRecord } from '@/lib/voice-learning';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { useConfirm } from '@/hooks/use-confirm';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { LearningPlayer, type LearningPlayerHandle } from './learning-player';
import { LearningContextAnchor } from './learning-context-anchor';
import { LearningExportDialog } from './learning-export-dialog';
import { WordNetDefinition } from './wordnet-definition';
import { FlashcardPronunciation } from './flashcard-pronunciation';
import { ReviewOfflineDictionary } from './review-offline-dictionary';
import { readReviewSettings } from '@/lib/review-settings';
import { playbackShortcutFromEvent, shortcutsMatch } from '../../../extension/src/content/shortcuts';
import { DEFAULT_REVIEW_SHORTCUTS, REVIEW_SHORTCUTS, type ReviewShortcut } from '../../../extension/src/shared/review-shortcuts';
import {
  REVIEW_PLAYER_ACTION, REVIEW_PLAYER_ENABLE, REVIEW_PLAYER_READY,
} from '../../../extension/src/shared/review-messages';

type PlaybackMode = 'manual' | 'stop' | 'next';
const playbackModeKey = 'tubitle.library.playbackMode';
const nextPlaybackMode = { manual: 'stop', stop: 'next', next: 'manual' } as const;
const NON_TEXT_INPUT_TYPES = new Set([
  'button', 'checkbox', 'color', 'file', 'hidden', 'image', 'radio', 'range', 'reset', 'submit',
]);

function isTextEntryTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.closest('[role="textbox"]')) return true;
  if (target instanceof HTMLTextAreaElement) return true;
  if (target instanceof HTMLInputElement) {
    return !NON_TEXT_INPUT_TYPES.has(target.type.toLowerCase());
  }
  return false;
}

function isBareSpaceKey(event: KeyboardEvent): boolean {
  return (event.code === 'Space' || event.key === ' ')
    && !event.ctrlKey && !event.altKey && !event.metaKey && !event.shiftKey;
}

export function LearningLibrary() {
  const { data: session } = useSession();
  const [search, setSearch] = useState('');
  const [debounced, setDebounced] = useState('');
  const [kind, setKind] = useState('');
  const [status, setStatus] = useState('');
  const [sourceType, setSourceType] = useState<'' | LearningSourceType>('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [mobileView, setMobileView] = useState<'list' | 'detail'>('list');
  const [playRequest, setPlayRequest] = useState(0);
  const [playbackMode, setPlaybackMode] = useState<PlaybackMode>('manual');
  const [bulkIds, setBulkIds] = useState<Set<string> | null>(null);
  const navigation = useRef(0);
  const modeRef = useRef<PlaybackMode>('manual');
  const playerRef = useRef<LearningPlayerHandle>(null);
  const [playing, setPlaying] = useState(false);
  const [playbackRate, setPlaybackRate] = useState(1);
  const { confirm, dialog } = useConfirm();
  const queryClient = useQueryClient();
  const { data: reviewSettings } = useQuery({
    queryKey: ['tubitle-extension-review-settings'],
    enabled: !!session?.user,
    refetchOnWindowFocus: 'always',
    queryFn: readReviewSettings,
  });
  const shortcuts = reviewSettings?.shortcuts ?? DEFAULT_REVIEW_SHORTCUTS;
  useEffect(() => {
    try {
      const saved = localStorage.getItem(playbackModeKey);
      if (saved === 'stop' || saved === 'next') {
        modeRef.current = saved;
        setPlaybackMode(saved);
      }
    } catch { /* Playback can still be controlled if storage is unavailable. */ }
  }, []);
  useEffect(() => {
    setBulkIds(null);
    return () => { navigation.current++; };
  }, [session?.user?.id, search, kind, status, sourceType]);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(search), 250);
    return () => clearTimeout(timer);
  }, [search]);
  const query = useInfiniteQuery({
    queryKey: ['learning', session?.user?.id, debounced, kind, status, sourceType],
    enabled: !!session?.user,
    initialPageParam: 1,
    queryFn: ({ pageParam }) => apiGet<LearningList>(`/api/learning?${new URLSearchParams({ search: debounced, ...(kind ? { kind } : {}), ...(status ? { status } : {}), ...(sourceType ? { sourceType } : {}), page: String(pageParam) })}`),
    getNextPageParam: (last, pages) => pages.reduce((count, page) => count + page.items.length, 0) < last.total ? pages.length + 1 : undefined,
  });
  const items = useMemo(() => {
    const unique = new Map<string, LearningItem>();
    for (const page of query.data?.pages || []) for (const item of page.items) unique.set(item.id, item);
    return [...unique.values()];
  }, [query.data]);
  const active = items.find(item => item.id === selectedId) || items[0];
  const voiceConversation = isVoiceLearningRecord(active?.clientRecordId);
  const activeIndex = active ? items.findIndex(item => item.id === active.id) : -1;
  const selected = bulkIds ? items.filter(item => bulkIds.has(item.id)) : [];
  const clipEnd = active && playbackMode !== 'manual'
    ? active.endSeconds ?? estimateLearningClipEnd(active)
    : undefined;
  const playbackModeLabels: Record<PlaybackMode, string> = {
    manual: m['tubitle.library.playbackManual'](),
    stop: m['tubitle.library.playbackStop'](),
    next: m['tubitle.library.playbackNext'](),
  };
  const switchModeHint = m['tubitle.library.switchPlaybackMode']({ mode: playbackModeLabels[nextPlaybackMode[playbackMode]] });
  const groups = useMemo(() => {
    const result = new Map<string, LearningItem[]>();
    for (const item of items) {
      const date = new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(item.createdAt));
      result.set(date, [...(result.get(date) || []), item]);
    }
    return [...result.entries()];
  }, [items]);
  const statusLabels = { new: m['tubitle.library.new'](), learning: m['tubitle.library.learning'](), mastered: m['tubitle.library.mastered']() };
  const mutation = useMutation({
    mutationFn: (value: { id: string; status?: string }) => value.status ? apiPatch('/api/learning', value) : apiDelete(`/api/learning?id=${encodeURIComponent(value.id)}`),
    onSuccess: (_, value) => {
      void queryClient.invalidateQueries({ queryKey: ['learning'] });
      toast.success(value.status ? m['tubitle.library.updated']() : m['tubitle.library.deleted']());
    },
    onError: () => toast.error(m['tubitle.library.saveError']()),
  });
  const batchDelete = useMutation({
    mutationFn: (ids: string[]) => apiDelete('/api/learning', { ids }),
    onSuccess: async () => {
      setBulkIds(null);
      await queryClient.invalidateQueries({ queryKey: ['learning'] });
      toast.success(m['tubitle.library.bulkDeleted']());
    },
    onError: () => toast.error(m['tubitle.library.bulkDeleteError']()),
  });
  const select = (item: LearningItem) => {
    navigation.current++;
    setSelectedId(item.id);
    setPlayRequest(value => value + 1);
    setMobileView('detail');
    if (typeof window !== 'undefined' && window.innerWidth <= 800) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };
  const next = async (automatic = false) => {
    if (!active || batchDelete.isPending) return;
    const request = ++navigation.current;
    let item: LearningItem | undefined = items[activeIndex + 1];
    if (!item && query.hasNextPage) {
      const result = await query.fetchNextPage({ cancelRefetch: false });
      if (request !== navigation.current || result.isError || (automatic && modeRef.current !== 'next')) return;
      const loaded = result.data?.pages.flatMap(page => page.items) ?? [];
      const from = loaded.findIndex(item => item.id === active.id);
      if (from < 0) return;
      const seen = new Set(items.map(item => item.id));
      item = loaded.slice(from + 1).find(item => !seen.has(item.id));
    }
    if (item) select(item);
  };
  const runReviewShortcut = useEffectEvent((action: ReviewShortcut) => {
    if (!active || !session?.user || document.activeElement?.closest('[role="dialog"]')) return false;
    const previous = items[activeIndex - 1];
    const actions = {
      previous: previous ? () => select(previous) : undefined,
      next: activeIndex + 1 < items.length || query.hasNextPage ? () => void next() : undefined,
      repeat: active.videoId ? () => select(active) : undefined,
      slower: active.videoId ? () => playerRef.current?.changeRate(-1) : undefined,
      normalSpeed: active.videoId ? () => playerRef.current?.changeRate(0) : undefined,
      faster: active.videoId ? () => playerRef.current?.changeRate(1) : undefined,
    };
    if (!actions[action]) return false;
    actions[action]();
    return true;
  });
  const matchReviewShortcut = useEffectEvent((event: KeyboardEvent) => {
    const key = playbackShortcutFromEvent(event);
    return key ? REVIEW_SHORTCUTS.find(name => shortcuts[name] && shortcutsMatch(key, shortcuts[name])) : undefined;
  });
  const handleSpacePlayback = useEffectEvent((event: KeyboardEvent) => {
    if (!session?.user || event.isComposing) return false;
    if (!isBareSpaceKey(event)) return false;
    if (document.activeElement?.closest('[role="dialog"]')) return false;
    const target = event.composedPath()[0] ?? event.target;
    if (isTextEntryTarget(target) || isTextEntryTarget(document.activeElement)) return false;
    event.preventDefault();
    event.stopPropagation();
    if (!event.repeat && active?.videoId) {
      playerRef.current?.toggle();
    }
    return true;
  });
  useEffect(() => {
    let spaceCaptured = false;
    function onKeyDownCapture(event: KeyboardEvent) {
      if (handleSpacePlayback(event)) {
        spaceCaptured = true;
      }
    }
    function onKeyUpCapture(event: KeyboardEvent) {
      if (spaceCaptured && (event.code === 'Space' || event.key === ' ')) {
        spaceCaptured = false;
        event.preventDefault();
        event.stopPropagation();
      }
    }
    function onWindowBlur() {
      spaceCaptured = false;
    }
    function onKeyDown(event: KeyboardEvent) {
      const action = matchReviewShortcut(event);
      if (action && runReviewShortcut(action)) event.preventDefault();
    }
    function onPlayerMessage(event: MessageEvent) {
      const frameWindow = playerRef.current?.getFrameWindow();
      if (!frameWindow || event.source !== frameWindow || event.origin !== 'https://www.youtube.com') return;
      const data = event.data;
      if (data?.type === REVIEW_PLAYER_READY) {
        frameWindow.postMessage({ type: REVIEW_PLAYER_ENABLE }, event.origin);
      } else if (data?.type === REVIEW_PLAYER_ACTION && REVIEW_SHORTCUTS.includes(data.action)) {
        runReviewShortcut(data.action);
      }
    }
    window.addEventListener('keydown', onKeyDownCapture, true);
    window.addEventListener('keyup', onKeyUpCapture, true);
    window.addEventListener('blur', onWindowBlur);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('message', onPlayerMessage);
    return () => {
      window.removeEventListener('keydown', onKeyDownCapture, true);
      window.removeEventListener('keyup', onKeyUpCapture, true);
      window.removeEventListener('blur', onWindowBlur);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('message', onPlayerMessage);
    };
  }, []);
  const changeMode = (mode: PlaybackMode) => {
    if (mode !== modeRef.current) navigation.current++;
    modeRef.current = mode;
    setPlaybackMode(mode);
    try { localStorage.setItem(playbackModeKey, mode); } catch { /* Keep the current session mode. */ }
  };
  const deleteSelection = async () => {
    const ids = selected.map(item => item.id);
    if (!ids.length || !(await confirm({
      title: m['tubitle.library.bulkDeleteTitle']({ count: ids.length }),
      description: m['tubitle.library.bulkDeleteDescription'](),
      confirmLabel: m['tubitle.library.delete'](),
      destructive: true,
    }))) return;
    if (active && ids.includes(active.id)) {
      navigation.current++;
      playerRef.current?.pause();
      setPlayRequest(0);
    }
    batchDelete.mutate(ids);
  };
  const summary = query.data?.pages[0]?.summary;
  const totalCount = query.data?.pages[0]?.total;
  const effectiveMobileView = mobileView === 'detail' && active ? 'detail' : 'list';
  return <div className="tt-library tt-study-workspace" data-mobile-view={effectiveMobileView}>
    <a className="tt-skip" href="#study-detail">{m['tubitle.library.skip']()}</a>
    <div className="tt-study-mobile-switcher" role="tablist" aria-label={m['tubitle.library.title']()}>
      <button
        type="button"
        role="tab"
        aria-selected={effectiveMobileView === 'list'}
        onClick={() => setMobileView('list')}
      >
        {m['tubitle.library.history']()}
        {totalCount != null && <span className="tt-study-mobile-count">{totalCount}</span>}
      </button>
      <button
        type="button"
        role="tab"
        aria-selected={effectiveMobileView === 'detail'}
        disabled={!active}
        onClick={() => setMobileView('detail')}
      >
        {m['tubitle.library.review']()}
        {active && totalCount != null && <span className="tt-study-mobile-count">{activeIndex + 1}/{totalCount}</span>}
      </button>
    </div>
    <aside className="tt-study-sidebar" aria-label={m['tubitle.library.history']()}>
      <header className="tt-study-overview">
        <div className="tt-study-title"><h1>{m['tubitle.library.title']()}</h1><LearningExportDialog /></div>
        <div className="tt-study-stats" aria-busy={query.isPending}>
          {[
            { label: m['tubitle.library.total'](), value: summary?.total },
            { label: m['tubitle.library.word'](), value: summary?.words },
            { label: m['tubitle.library.sentence'](), value: summary?.sentences },
            { label: m['tubitle.library.mastered'](), value: summary?.mastered },
          ].map(stat => <div key={stat.label}><strong>{stat.value ?? '·'}</strong><span>{stat.label}</span></div>)}
        </div>
      </header>
      <section className="tt-study-history" aria-label={m['tubitle.library.manage']()}>
        <div className="tt-study-filters">
          <div className="tt-search"><Search size={16} aria-hidden="true" /><Input value={search} maxLength={100} onChange={event => setSearch(event.target.value)} placeholder={m['tubitle.library.search']()} aria-label={m['tubitle.library.search']()} /></div>
          <div className="tt-study-filter-row">
            <div className="tt-study-tabs" role="group" aria-label={m['tubitle.library.all']()}>
              {[{ value: '', label: m['tubitle.library.all']() }, { value: 'word', label: m['tubitle.library.word']() }, { value: 'sentence', label: m['tubitle.library.sentence']() }].map(tab => <button type="button" key={tab.value} aria-pressed={kind === tab.value} onClick={() => setKind(tab.value)}>{tab.label}</button>)}
            </div>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <select
              aria-label={m['tubitle.library.statusLabel']()}
              value={status}
              onChange={event => setStatus(event.target.value)}
              className="w-full"
            >
              <option value="">{m['tubitle.library.anyStatus']()}</option>
              {Object.entries(statusLabels).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
            <select
              aria-label={m['tubitle.library.sourceAll']()}
              value={sourceType}
              onChange={event => setSourceType(event.target.value)}
              className="w-full"
            >
              <option value="">{m['tubitle.library.sourceAll']()}</option>
              <option value="youtube">{m['tubitle.library.sourceYoutube']()}</option>
              <option value="epub">{m['tubitle.library.sourceEpub']()}</option>
              <option value="web">{m['tubitle.library.sourceWeb']()}</option>
              <option value="dictionary">{m['tubitle.library.sourceDictionary']()}</option>
            </select>
          </div>
          <div className="tt-study-history-label">
            <div className="tt-study-history-meta">
              <h2>{m['tubitle.library.history']()}</h2>
              <span>{query.data ? m['tubitle.library.count']({ count: query.data.pages[0].total }) : ''}</span>
            </div>
            {!!items.length && !bulkIds && (
              <Button size="xs" variant="outline" disabled={batchDelete.isPending} onClick={() => setBulkIds(new Set())}>
                {m['tubitle.library.bulkSelect']()}
              </Button>
            )}
          </div>
          {!!items.length && bulkIds && (
            <div className="tt-study-bulk-actions">
              <label>
                <Checkbox
                  aria-label={m['tubitle.library.selectLoaded']()}
                  checked={selected.length === items.length}
                  indeterminate={selected.length > 0 && selected.length < items.length}
                  disabled={batchDelete.isPending}
                  onCheckedChange={checked => setBulkIds(new Set(checked ? items.map(item => item.id) : []))}
                />
                {m['tubitle.library.selectLoaded']()}
              </label>
              <Button size="xs" variant="destructive" disabled={!selected.length || batchDelete.isPending} onClick={() => void deleteSelection()}>
                {m['tubitle.library.bulkDelete']({ count: selected.length })}
              </Button>
              <Button size="xs" variant="ghost" disabled={batchDelete.isPending} onClick={() => setBulkIds(null)}>
                {m['common.confirm.cancel']()}
              </Button>
            </div>
          )}
        </div>
        <div className="tt-study-tree">
          {query.isError && query.data && <div className="tt-study-message" role="alert"><p>{m['tubitle.library.refreshError']()}</p><Button variant="outline" disabled={query.isFetching} onClick={() => void query.refetch()}>{m['tubitle.library.retry']()}</Button></div>}
          {query.isPending ? <p className="tt-study-message" role="status">{m['tubitle.library.loading']()}</p> : query.isError && !query.data ? <div className="tt-study-message" role="alert"><p>{m['tubitle.library.error']()}</p><Button variant="outline" onClick={() => void query.refetch()}>{m['tubitle.library.retry']()}</Button></div> : !items.length ? <div className="tt-study-message"><BookOpen size={24} /><p>{search || kind || status || sourceType ? m['tubitle.library.noResults']() : m['tubitle.library.empty']()}</p><p>{m['tubitle.library.emptyText']()}</p></div> : groups.map(([date, records]) => <details className="tt-study-date" key={date} open>
            <summary><ChevronDown size={14} /><time dateTime={date}>{new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium' }).format(new Date(records[0].createdAt))}</time><span>{records.length}</span></summary>
            <ul>{records.map(item => <li key={item.id}>
              {bulkIds ? <label className="tt-study-entry tt-study-entry-select"><Checkbox aria-label={item.text} checked={bulkIds.has(item.id)} disabled={batchDelete.isPending} onCheckedChange={checked => setBulkIds(current => {
                if (!current) return current;
                const next = new Set(current);
                if (checked) next.add(item.id);
                else next.delete(item.id);
                return next;
              })} /><span className="tt-study-entry-text" lang="en" title={item.text}>{item.text}</span></label> : <button type="button" className="tt-study-entry" aria-current={active?.id === item.id ? 'true' : undefined} onClick={() => select(item)}>
              <span className="tt-study-entry-text" lang="en" title={item.text}>{item.text}</span><span className="tt-study-entry-trailing"><time className="tt-study-entry-time" dateTime={item.createdAt} title={new Intl.DateTimeFormat(getLocale(), { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(item.createdAt))}>{new Intl.DateTimeFormat(getLocale(), { hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date(item.createdAt))}</time><ChevronRight className="tt-study-entry-chevron" size={14} aria-hidden="true" /></span>
            </button>}</li>)}</ul>
          </details>)}
          {query.hasNextPage && <Button className="tt-study-more" variant="ghost" disabled={query.isFetchingNextPage} onClick={() => void query.fetchNextPage()}>{query.isFetchingNextPage ? m['tubitle.library.loading']() : m['tubitle.library.loadMore']()}</Button>}
        </div>
      </section>
      <p className="tt-study-privacy">{m['tubitle.library.privacy']()}</p>
    </aside>
    <section className="tt-study-main" id="study-detail" aria-label={m['tubitle.library.review']()}>
      <div className="tt-study-mobile-detail-bar">
        <Button type="button" variant="ghost" size="sm" className="tt-study-mobile-back" onClick={() => setMobileView('list')}>
          <ChevronLeft size={16} aria-hidden="true" />
          {m['tubitle.library.history']()}
        </Button>
        <span className="tt-study-position">{active && totalCount != null ? `${activeIndex + 1} / ${totalCount}` : ''}</span>
      </div>
      {active && !active.videoId ? (
        <LearningContextAnchor item={active} />
      ) : (
        <LearningPlayer
          ref={playerRef}
          videoId={active?.videoId || ''}
          seconds={active?.startSeconds || 0}
          playRequest={playRequest}
          onPlayingChange={setPlaying}
          onRateChange={setPlaybackRate}
          clipEnd={clipEnd}
          onClipEnd={() => { if (modeRef.current === 'next') void next(true); }}
        />
      )}
      <div className="tt-study-controls" aria-label={m['tubitle.library.playback']()}>
        <Button variant="outline" disabled={activeIndex <= 0} onClick={() => select(items[activeIndex - 1])}><ChevronLeft size={16} />{m['tubitle.library.previousRecord']()}</Button>
        <Button variant="outline" disabled={!active || (activeIndex === items.length - 1 && !query.hasNextPage) || query.isFetchingNextPage} onClick={() => void next()}>{m['tubitle.library.nextRecord']()}<ChevronRight size={16} /></Button>
        <Button variant="ghost" disabled={!active?.videoId} onClick={() => playerRef.current?.toggle()}>{playing ? <Pause size={15} /> : <Play size={15} />}{playing ? m['tubitle.library.pause']() : m['tubitle.library.play']()}</Button>
        <Button variant="ghost" disabled={!active?.videoId} onClick={() => { if (active) select(active); }}><RotateCcw size={15} />{m['tubitle.library.replay']()}</Button>
        <Button variant="ghost" disabled={!active?.videoId} onClick={() => {
          navigation.current++;
          playerRef.current?.replayEarlier(5);
        }}><Rewind size={15} />{m['tubitle.library.replayEarlier']({ seconds: 5 })}</Button>
        <div className="tt-study-speed" role="group" aria-label={m['tubitle.library.speed']()}>
          <Button variant="ghost" disabled={!active?.videoId} onClick={() => playerRef.current?.changeRate(-1)}>{m['tubitle.library.slower']()}</Button>
          <Button variant="ghost" disabled={!active?.videoId} onClick={() => playerRef.current?.changeRate(0)}>{m['tubitle.library.normalSpeed']()}</Button>
          <Button variant="ghost" disabled={!active?.videoId} onClick={() => playerRef.current?.changeRate(1)}>{m['tubitle.library.faster']()}</Button>
          <span className="tt-study-rate" role="status">{playbackRate}×</span>
        </div>
        <Button
          type="button"
          variant="secondary"
          className="tt-study-playback-mode"
          aria-label={m['tubitle.library.currentPlaybackMode']({ mode: playbackModeLabels[playbackMode] })}
          title={active && clipEnd !== undefined && active.endSeconds == null
            ? `${switchModeHint}\n${m['tubitle.library.estimatedClipEnd']()}`
            : switchModeHint}
          onClick={() => changeMode(nextPlaybackMode[modeRef.current])}
        >
          <Repeat size={13} aria-hidden />
          <span aria-live="polite">{playbackModeLabels[playbackMode]}</span>
        </Button>
        <span className="tt-study-position">{active ? `${activeIndex + 1} / ${query.data?.pages[0].total}` : ''}</span>
      </div>
      {active ? <article className="tt-study-detail">
        <div className="tt-study-detail-top"><div className="tt-study-detail-meta"><span>{active.kind === 'word' ? m['tubitle.library.word']() : m['tubitle.library.sentence']()}</span>{active.videoId ? <span className="tt-video-time">{formatVideoTime(active.startSeconds)}</span> : <span className="tt-video-time">{active.sourceType === 'epub' ? m['tubitle.library.sourceEpub']() : active.sourceType === 'web' ? m['tubitle.library.sourceWeb']() : m['tubitle.library.sourceDictionary']()}</span>}</div><div className="tt-record-actions"><select aria-label={`${m['tubitle.library.statusLabel']()}: ${active.text}`} value={active.status} disabled={mutation.isPending} onChange={event => mutation.mutate({ id: active.id, status: event.target.value })}>{Object.entries(statusLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select><Button variant="ghost" size="icon" aria-label={`${m['tubitle.library.delete']()}: ${active.text}`} disabled={mutation.isPending} onClick={async () => { if (await confirm({ title: m['tubitle.library.deleteTitle'](), description: m['tubitle.library.deleteDescription'](), destructive: true })) mutation.mutate({ id: active.id }); }}><Trash2 size={16} /></Button></div></div>
        <div className="tt-study-headword">
          <h2 lang={active.sourceLanguage || (active.kind === 'sentence' ? 'en' : undefined)}>{active.text}</h2>
          {active.kind === 'word' && <FlashcardPronunciation key={active.id} word={active.text} language={active.sourceLanguage ?? undefined} active={false} />}
        </div>
        {active.translation && <section className="tt-study-explanation"><h3>{m['tubitle.library.meaning']()}</h3><p>{active.translation}</p></section>}
        {active.analysis && !readDictionarySnapshots(active.analysis).length && <section className="tt-study-explanation">
          <h3>{voiceConversation ? m['tubitle.library.voiceChat']() : m['tubitle.library.analysis']()}</h3>
          <div className={voiceConversation ? 'whitespace-pre-wrap break-words' : undefined} dir={voiceConversation ? 'auto' : undefined}>{active.kind === 'sentence' && !voiceConversation ? localizeAnalysisHeadings(active.analysis, {
            翻译: m['tubitle.library.analysis.translation'](),
            结构: m['tubitle.library.analysis.structure'](),
            词汇: m['tubitle.library.analysis.vocabulary'](),
            短语: m['tubitle.library.analysis.phrases'](),
            语境背景: m['tubitle.library.analysis.context'](),
          }) : active.analysis}</div>
        </section>}
        {active.context && <section className="tt-study-explanation"><h3>{m['tubitle.library.contextLabel']()}</h3><p>{active.context}</p></section>}
        {active.note && <section className="tt-study-explanation"><h3>{m['tubitle.library.noteLabel']()}</h3><p>{localizeLearningNote(active.note, text => m['tubitle.library.contextTranslation']({ text }))}</p></section>}
        {active.kind === 'word' && reviewSettings?.dictionaryUrl && <ReviewOfflineDictionary word={active.text} url={reviewSettings.dictionaryUrl} />}
        {active.kind === 'word' && (readDictionarySnapshots(active.analysis).length ? <SavedDictionaries value={active.analysis!} /> : <WordNetDefinition key={active.text} word={active.text} />)}
        {active.kind !== 'word' && !active.translation && !active.analysis && <p className="tt-study-message">{m['tubitle.library.noExplanation']()}</p>}
        {active.videoTitle && <footer className="tt-study-video-source">
          {active.videoId
            ? <a href={videoLink(active.videoId, active.startSeconds)} target="_blank" rel="noreferrer">{active.videoTitle}</a>
            : active.videoTitle}
        </footer>}
      </article> : <div className="tt-study-no-selection"><BookOpen size={30} /><h2>{m['tubitle.library.selectRecord']()}</h2><p>{m['tubitle.library.emptyText']()}</p></div>}
    </section>
    {dialog}
  </div>;
}
