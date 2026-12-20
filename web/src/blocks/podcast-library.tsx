import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import {
  Check,
  Download,
  Headphones,
  Pause,
  Play,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { toast } from 'sonner';

import { tDynamic } from '@/core/i18n/dynamic';
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '@/lib/api-client';
import {
  MAX_PODCAST_SOURCES,
  podcastLanguages,
  type PodcastScript,
} from '@/lib/podcast';
import {
  podcastClock,
  podcastPositionAt,
  podcastTimeAt,
} from '@/lib/podcast-timeline';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { useConfirm } from '@/hooks/use-confirm';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';

export type PodcastRow = {
  id: string;
  title: string;
  status: string;
  sourceLanguage: string;
  translationLanguage: string;
  createdAt: string;
  expiresAt: string;
  publishedAt: string | null;
  durationMs: number;
  listenedMs: number;
  progress: number;
  progressOffset: number;
  completedAt: string | null;
  lastListenedAt: string | null;
  errorCode: string | null;
  script: PodcastScript | null;
  manifest: { durationMs: number }[];
};
type Library = {
  plan: 'free' | 'pro';
  quota: { limit: number; remaining: number };
  notice: boolean;
  preference: {
    language: string;
    enabled: number;
    nextDueAt: string | null;
  };
  episodes: PodcastRow[];
};
const label = (code: string) => {
  try {
    return (
      new Intl.DisplayNames([getLocale()], { type: 'language' }).of(code) ||
      code
    );
  } catch {
    return code;
  }
};
const minutes = (ms: number) =>
  `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, '0')}`;
const ACTIVE_PODCAST_STATUSES = new Set([
  'queued',
  'generating',
  'working',
  'retry',
  'deleting',
]);
const isPodcastInProgress = (status?: string) =>
  !!status && ACTIVE_PODCAST_STATUSES.has(status);
const episodeStatus = (status: string) =>
  tDynamic(`podcast.${status === 'retry' ? 'retryStatus' : status}`);
function episodeError(code: string, admin: boolean) {
  switch (code) {
    case 'INSUFFICIENT_CREDITS':
      return m['podcast.INSUFFICIENT_CREDITS']();
    case 'PODCAST_MONTHLY_LIMIT':
      return m['podcast.PODCAST_MONTHLY_LIMIT']();
    case 'AI_BUDGET_EXHAUSTED':
      return m['tubitle.membership.trial_unavailable']();
    case 'SCRIPT_TEACHING_ORDER':
      return admin ? code : m['podcast.scriptFormatError']();
    case 'SCRIPT_COVERAGE':
      return admin ? code : m['podcast.scriptIncompleteError']();
    default:
      return code;
  }
}
function showError(error: Error) {
  const key = `podcast.${error.message}`;
  toast.error(
    [
      'NOT_ENOUGH_MATERIAL',
      'CONFIRM_PODCAST_LANGUAGE',
      'INSUFFICIENT_CREDITS',
      'PODCAST_MONTHLY_LIMIT',
      'PODCAST_NOT_DUE',
      'INVALID_PODCAST_SELECTION',
      'PODCAST_ALREADY_RESERVED',
      'PODCAST_NOT_CONFIGURED',
      'PODCAST_REQUEST_FAILED',
    ].includes(error.message)
      ? tDynamic(key)
      : m['podcast.error']()
  );
}
function PodcastSettings() {
  const query = useQuery({
    queryKey: ['podcasts', 1],
    queryFn: () => apiGet<Library>('/api/podcasts?page=1'),
  });
  const client = useQueryClient();
  const save = useMutation({
    mutationKey: ['podcast-language'],
    mutationFn: (language: string) =>
      apiPatch<Library['preference']>('/api/podcasts', { language }),
    onSuccess: (preference) => {
      client.setQueriesData<Library>(
        { queryKey: ['podcasts'] },
        (data) => data && { ...data, preference, notice: false }
      );
      client.invalidateQueries({ queryKey: ['podcasts'] });
      toast.success(m['podcast.saved']());
    },
    onError: showError,
  });
  const toggle = useMutation({
    mutationFn: (enabled: boolean) => apiPatch('/api/podcasts', { enabled }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['podcasts'] }),
    onError: showError,
  });
  const autoEnabled = !!query.data?.preference.enabled;
  const nextDueAt = query.data?.preference.nextDueAt;
  const saving = save.isPending || toggle.isPending;
  const language = save.isPending
    ? save.variables
    : query.data?.notice
      ? ''
      : query.data?.preference.language || '';

  return (
    <div
      id="podcast-language"
      className="bg-card w-fit max-w-full space-y-2 rounded-lg border px-3 py-2"
    >
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="podcast-language-select"
            className="text-sm font-medium"
          >
            {m['podcast.language']()}
          </label>
          <select
            id="podcast-language-select"
            value={language}
            disabled={!query.data || saving}
            onChange={(e) => save.mutate(e.target.value)}
            className="bg-background h-7 max-w-full rounded-md border px-2 text-sm"
          >
            <option value="" disabled />
            {podcastLanguages.map((l) => (
              <option key={l} value={l}>
                {label(l)}
              </option>
            ))}
          </select>
        </div>
        {(query.data?.plan === 'pro' || autoEnabled) && (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={saving}
              onClick={() => toggle.mutate(!autoEnabled)}
            >
              {autoEnabled ? m['podcast.pause']() : m['podcast.enable']()}
            </Button>
            {autoEnabled && nextDueAt && (
              <time
                dateTime={nextDueAt}
                className="text-muted-foreground text-xs"
              >
                {new Date(nextDueAt).toLocaleString(getLocale())}
              </time>
            )}
          </div>
        )}
      </div>
      {query.isError && <p role="alert">{m['podcast.loadError']()}</p>}
    </div>
  );
}
export function PodcastLibrary({
  linkedEpisodeId,
}: { linkedEpisodeId?: string } = {}) {
  const [page, setPage] = useState(1);
  const query = useQuery({
    queryKey: ['podcasts', page],
    queryFn: () => apiGet<Library>(`/api/podcasts?page=${page}`),
    refetchInterval: ({ state }) =>
      state.status === 'error' ||
      !state.data?.episodes.some((row) => isPodcastInProgress(row.status))
        ? false
        : 10000,
  });
  const client = useQueryClient();
  const [selected, setSelected] = useState<string | null>(
    linkedEpisodeId ?? null
  );
  const detail = useRef<HTMLDivElement>(null);
  const episodes = query.data?.episodes ?? [];
  const active = episodes.find((row) => row.id === selected) ?? episodes[0];
  const activeId = selected === linkedEpisodeId ? linkedEpisodeId : active?.id;
  const activeDetail = usePodcastDetail(activeId);
  useEffect(() => {
    if (activeId && activeId !== selected) setSelected(activeId);
  }, [activeId, selected]);
  const generate = useMutation({
    mutationFn: (recordIds: string[]) =>
      apiPost<PodcastRow>('/api/podcasts', { recordIds }),
    onSuccess: (r) => {
      client.setQueryData<Library>(
        ['podcasts', 1],
        (data) =>
          data && {
            ...data,
            episodes: [
              r,
              ...data.episodes.filter((row) => row.id !== r.id),
            ].slice(0, 10),
          }
      );
      setPage(1);
      setSelected(r.id);
      client.invalidateQueries({ queryKey: ['podcasts'] });
    },
    onError: showError,
  });
  return (
    <div className="space-y-4 p-4 sm:p-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">
          {m['podcast.title']()}
        </h1>
        <p className="text-muted-foreground">{m['podcast.description']()}</p>
        <p className="text-muted-foreground text-xs italic">
          {m['podcast.retention']()}
        </p>
      </header>
      <PodcastSettings />
      {query.isPending ? (
        <p role="status">{m['tubitle.membership.loading']()}</p>
      ) : query.isError && !query.data ? (
        <div role="alert">
          <p>{m['podcast.loadError']()}</p>
          <Button onClick={() => query.refetch()}>
            {m['podcast.retry']()}
          </Button>
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <ManualPodcastMaterials
              exhausted={query.data.quota.remaining === 0}
              needsLanguage={query.data.notice}
              pending={generate.isPending}
              onGenerate={(ids) => generate.mutateAsync(ids)}
            />
            <p role="status" className="text-muted-foreground text-sm">
              {m['podcast.monthlyRemaining'](query.data.quota)}
              {query.data.quota.remaining === 0 &&
                ` ${m['podcast.PODCAST_MONTHLY_LIMIT']()}`}
            </p>
          </div>
          <div className="@container max-w-6xl">
            <div className="grid items-start gap-4 @min-[44rem]:grid-cols-[minmax(12.5rem,29%)_minmax(0,1fr)]">
              <section
                aria-labelledby="podcast-library-heading"
                className="bg-card min-w-0 overflow-hidden rounded-xl border"
              >
                <h2
                  id="podcast-library-heading"
                  className="px-3.5 py-3 text-sm font-medium"
                >
                  {m['podcast.library']()}
                </h2>
                {episodes.length ? (
                  <ul className="max-h-[min(24rem,55dvh)] divide-y overflow-y-auto border-t">
                    {episodes.map((summary) => {
                      const row =
                        activeDetail.data?.episode.id === summary.id
                          ? activeDetail.data.episode
                          : summary;
                      return (
                        <li key={row.id}>
                          <button
                            type="button"
                            aria-current={
                              activeId === row.id ? 'true' : undefined
                            }
                            aria-controls="podcast-current-episode"
                            className="hover:bg-muted/50 aria-[current=true]:bg-primary/10 focus-visible:ring-ring grid w-full cursor-pointer grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-2 px-3.5 py-2.5 text-start text-sm focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
                            onClick={(event) => {
                              setSelected(row.id);
                              const panel = detail.current;
                              if (
                                panel &&
                                panel.getBoundingClientRect().top >=
                                  event.currentTarget.getBoundingClientRect()
                                    .bottom
                              ) {
                                panel.scrollIntoView({ block: 'start' });
                              }
                            }}
                          >
                            {row.completedAt ? (
                              <Check
                                className="text-primary size-4"
                                aria-hidden="true"
                              />
                            ) : (
                              <Headphones
                                className="text-primary size-4"
                                aria-hidden="true"
                              />
                            )}
                            <span className="min-w-0">
                              <span className="block leading-snug font-medium wrap-anywhere">
                                {row.title || m['podcast.title']()}
                              </span>
                              <span className="text-muted-foreground mt-1 block text-xs">
                                <time dateTime={row.createdAt}>
                                  {new Date(row.createdAt).toLocaleDateString(
                                    getLocale()
                                  )}
                                </time>
                                {row.completedAt
                                  ? ` · ${m['podcast.completed']()}`
                                  : row.status !== 'ready' &&
                                    ` · ${episodeStatus(row.status)}`}
                              </span>
                            </span>
                            {row.status === 'ready' && (
                              <span className="text-muted-foreground text-xs tabular-nums">
                                {minutes(row.durationMs)}
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : (
                  <p className="text-muted-foreground border-t px-3.5 py-4 text-sm">
                    {m['podcast.empty']()}
                  </p>
                )}
                {(page > 1 || episodes.length >= 10) && (
                  <div className="flex flex-wrap justify-between gap-1 border-t px-2 py-1.5">
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={page === 1}
                      onClick={() => {
                        setSelected(null);
                        setPage((p) => p - 1);
                      }}
                    >
                      {m['podcast.previous']()}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      disabled={episodes.length < 10}
                      onClick={() => {
                        setSelected(null);
                        setPage((p) => p + 1);
                      }}
                    >
                      {m['podcast.next']()}
                    </Button>
                  </div>
                )}
              </section>
              {activeId && (
                <div
                  id="podcast-current-episode"
                  ref={detail}
                  className="min-w-0 scroll-mt-4"
                >
                  <PodcastEpisodeDetail
                    key={activeId}
                    id={activeId}
                    query={activeDetail}
                  />
                </div>
              )}
            </div>
          </div>
        </>
      )}
    </div>
  );
}
type ManualMaterial = {
  id: string;
  text: string;
  kind: 'word' | 'sentence';
  sourceLanguage: string;
  fingerprint: string;
};

function ManualPodcastMaterials({
  exhausted,
  needsLanguage,
  pending,
  onGenerate,
}: {
  exhausted: boolean;
  needsLanguage: boolean;
  pending: boolean;
  onGenerate: (ids: string[]) => Promise<PodcastRow>;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<'all' | 'word' | 'sentence'>('all');
  const [page, setPage] = useState(1);
  const [picked, setPicked] = useState<ManualMaterial[]>([]);
  const savingLanguage =
    useIsMutating({ mutationKey: ['podcast-language'] }) > 0;
  const material = useQuery({
    queryKey: ['manual-podcast-materials', page, kind],
    enabled: open,
    queryFn: () =>
      apiGet<{ rows: ManualMaterial[]; hasMore: boolean }>(
        `/api/podcasts/materials?page=${page}${kind === 'all' ? '' : `&kind=${kind}`}`
      ),
  });
  const sourceLanguage = picked[0]?.sourceLanguage;
  const filters = [
    ['all', m['podcast.allMaterials']()],
    ['word', m['podcast.words']()],
    ['sentence', m['podcast.sentences']()],
  ] as const;
  const remove = (id: string) =>
    setPicked((choices) => choices.filter((item) => item.id !== id));

  if (needsLanguage) {
    return (
      <Button
        disabled={savingLanguage}
        onClick={() => {
          toast.error(m['podcast.CONFIRM_PODCAST_LANGUAGE']());
          document.getElementById('podcast-language-select')?.focus();
        }}
      >
        {m['podcast.generateNow']()}
      </Button>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen, event) => {
        if (pending) {
          event.cancel();
          return;
        }
        if (nextOpen) {
          setKind('all');
          setPage(1);
          setPicked([]);
        }
        setOpen(nextOpen);
      }}
    >
      <DialogTrigger disabled={exhausted || pending} render={<Button />}>
        {m['podcast.generateNow']()}
      </DialogTrigger>
      <DialogContent
        aria-busy={pending}
        showCloseButton={false}
        className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-3xl"
      >
        <DialogHeader>
          <DialogTitle>{m['podcast.selectMaterials']()}</DialogTitle>
          <DialogDescription>
            {m['podcast.selectMaterialsHint']()}
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="space-y-2">
            <div
              role="group"
              aria-label={m['podcast.filterMaterials']()}
              className="flex flex-wrap items-center gap-1"
            >
              {filters.map(([value, text]) => (
                <Button
                  key={value}
                  size="sm"
                  variant={kind === value ? 'secondary' : 'ghost'}
                  aria-pressed={kind === value}
                  disabled={pending}
                  onClick={() => {
                    setKind(value);
                    setPage(1);
                  }}
                >
                  {text}
                </Button>
              ))}
            </div>
            {material.isPending && (
              <p role="status">{m['tubitle.membership.loading']()}</p>
            )}
            {material.isError && <p role="alert">{m['podcast.loadError']()}</p>}
            {material.isSuccess && !material.data.rows.length && (
              <p className="text-muted-foreground text-sm">
                {m['podcast.noMaterials']()}
              </p>
            )}
            <ul className="max-h-64 divide-y overflow-y-auto rounded-md border empty:hidden">
              {material.data?.rows.map((row) => {
                const existing = picked.find(
                  (item) => item.fingerprint === row.fingerprint
                );
                const checked = existing?.id === row.id;
                return (
                  <li key={row.id}>
                    <label className="flex items-start gap-2 p-2 text-sm">
                      <input
                        type="checkbox"
                        checked={checked}
                        className="mt-1"
                        disabled={
                          pending ||
                          (!checked &&
                            (!!existing ||
                              picked.length >= MAX_PODCAST_SOURCES ||
                              (!!sourceLanguage &&
                                row.sourceLanguage !== sourceLanguage)))
                        }
                        onChange={(event) => {
                          if (event.target.checked) {
                            setPicked((choices) => [...choices, row]);
                          } else {
                            remove(row.id);
                          }
                        }}
                      />
                      <span className="min-w-0 flex-1 wrap-anywhere">
                        {row.text}
                      </span>
                      <span className="text-muted-foreground text-xs">
                        {label(row.sourceLanguage)}
                      </span>
                    </label>
                  </li>
                );
              })}
            </ul>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                size="sm"
                variant="ghost"
                disabled={page === 1 || pending}
                onClick={() => setPage((p) => p - 1)}
              >
                {m['podcast.previous']()}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={!material.data?.hasMore || pending}
                onClick={() => setPage((p) => p + 1)}
              >
                {m['podcast.next']()}
              </Button>
            </div>
          </div>
          <section
            aria-labelledby="podcast-picked-heading"
            className="bg-muted/30 space-y-2 rounded-lg border p-2"
          >
            <div className="flex min-h-7 flex-wrap items-center justify-between gap-x-2">
              <h3
                id="podcast-picked-heading"
                aria-live="polite"
                className="px-1 text-sm font-medium"
              >
                {m['podcast.selectedMaterials']({ count: picked.length })}
              </h3>
              {picked.length > 0 && (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => setPicked([])}
                >
                  {m['podcast.clearMaterials']()}
                </Button>
              )}
            </div>
            {picked.length ? (
              <ul className="max-h-64 divide-y overflow-y-auto">
                {picked.map((row) => (
                  <li
                    key={row.id}
                    className="flex items-start gap-2 px-1 py-1.5"
                  >
                    <span className="min-w-0 flex-1 py-1 wrap-anywhere">
                      {row.text}
                    </span>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      aria-label={m['podcast.removeMaterial']({
                        text: row.text,
                      })}
                      disabled={pending}
                      onClick={() => remove(row.id)}
                    >
                      <X aria-hidden="true" />
                    </Button>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-muted-foreground px-1 pb-2 text-sm">
                {m['podcast.noPickedMaterials']()}
              </p>
            )}
          </section>
        </div>
        <DialogFooter>
          <DialogClose disabled={pending} render={<Button variant="outline" />}>
            {m['common.confirm.cancel']()}
          </DialogClose>
          <Button
            disabled={pending || exhausted || savingLanguage || !picked.length}
            onClick={() => {
              void onGenerate(picked.map((row) => row.id)).then(
                () => setOpen(false),
                () => {}
              );
            }}
          >
            {pending
              ? m['tubitle.membership.loading']()
              : m['podcast.generate']()}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function usePodcastDetail(id?: string, adminUserId?: string) {
  return useQuery({
    queryKey: ['podcast-detail', adminUserId, id],
    queryFn: () =>
      apiGet<{
        episode: PodcastRow;
        sources: {
          id: string;
          text: string;
          videoId?: string;
          startSeconds?: number;
        }[];
      }>(
        adminUserId
          ? `/api/admin/users/podcasts?userId=${encodeURIComponent(adminUserId)}&id=${encodeURIComponent(id!)}`
          : `/api/podcasts/${id}`
      ),
    enabled: !!id,
    refetchInterval: ({ state }) =>
      state.status === 'error' ||
      !isPodcastInProgress(state.data?.episode.status)
        ? false
        : 10000,
  });
}

export function PodcastDetail({
  id,
  adminUserId,
}: {
  id: string;
  adminUserId?: string;
}) {
  const query = usePodcastDetail(id, adminUserId);
  return (
    <PodcastEpisodeDetail id={id} adminUserId={adminUserId} query={query} />
  );
}

function PodcastEpisodeDetail({
  id,
  adminUserId,
  query,
}: {
  id: string;
  adminUserId?: string;
  query: ReturnType<typeof usePodcastDetail>;
}) {
  const admin = !!adminUserId;
  const row = query.data?.episode;
  const client = useQueryClient();
  const { confirm, dialog } = useConfirm();
  const [index, setIndex] = useState(0);
  const [rate, setRate] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [draft, setDraft] = useState<number | null>(null);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const loadedIndex = useRef(0);
  const audio = useRef<HTMLAudioElement>(null);
  const playbackClient = useRef('');
  const interacted = useRef(false);
  const seq = useRef(0);
  const last = useRef<number | null>(null);
  const elapsed = useRef(0);
  const lastFlush = useRef(0);
  const resume = useRef(false);
  const restored = useRef(false);
  const restoreOffset = useRef(0);
  useEffect(() => {
    if (row?.status === 'ready' && !restored.current && !admin) {
      restored.current = true;
      setIndex(Math.min(row.progress, row.manifest.length - 1));
      restoreOffset.current = row.progressOffset;
      setTime(
        podcastTimeAt(
          row.manifest,
          Math.min(row.progress, row.manifest.length - 1),
          row.progressOffset
        )
      );
    }
  }, [row?.status]);
  useEffect(() => {
    playbackClient.current = crypto.randomUUID();
  }, []);
  const flush = () => {
    if (admin || !row || !audio.current || !interacted.current) return;
    const deltaMs = Math.min(30000, Math.round(elapsed.current));
    elapsed.current = 0;
    lastFlush.current = performance.now();
    void apiPut(`/api/podcasts/${id}`, {
      client: playbackClient.current,
      sequence: ++seq.current,
      segment: loadedIndex.current,
      offset: Math.round(audio.current.currentTime * 1000),
      deltaMs,
    }).catch(() => undefined);
  };
  const onTime = () => {
    if (
      audio.current &&
      row &&
      audio.current.readyState > 0 &&
      loadedIndex.current === index
    )
      setTime(
        podcastTimeAt(row.manifest, index, audio.current.currentTime * 1000)
      );
    const now = performance.now();
    if (
      audio.current &&
      !audio.current.paused &&
      !audio.current.seeking &&
      last.current !== null
    ) {
      const d = now - last.current;
      if (d > 0 && d < 2000) elapsed.current += d;
    }
    last.current = now;
    if (now - lastFlush.current > 15000) flush();
  };
  useEffect(() => {
    const el = audio.current;
    if (el) {
      el.playbackRate = rate;
    }
  }, [rate]);
  const retry = useMutation({
    mutationFn: () => apiPost(`/api/podcasts/${id}`),
    onSuccess: () => client.invalidateQueries({ queryKey: ['podcast-detail'] }),
    onError: showError,
  });
  const remove = useMutation({
    mutationFn: () => apiDelete(`/api/podcasts/${id}`),
    onSuccess: () => {
      client.invalidateQueries({ queryKey: ['podcasts'] });
      client.invalidateQueries({ queryKey: ['podcast-detail'] });
    },
    onError: showError,
  });
  const choose = (n: number, offsetMs = 0, autoplay = true) => {
    flush();
    last.current = null;
    setDraft(null);
    if (!row || !audio.current) return;
    interacted.current = true;
    setTime(podcastTimeAt(row.manifest, n, offsetMs));
    resume.current = autoplay;
    if (n === index && audio.current.readyState > 0) {
      audio.current.currentTime = offsetMs / 1000;
      if (autoplay) void audio.current.play().catch(() => setPlaying(false));
      flush();
    } else {
      restoreOffset.current = offsetMs;
      setIndex(n);
    }
  };
  const seek = (target: number) => {
    if (!row) return;
    const position = podcastPositionAt(row.manifest, target);
    choose(
      position.index,
      position.offsetMs,
      !!audio.current && !audio.current.paused
    );
  };
  if (query.isPending || query.isError || !row) {
    const message = (
      <p role={query.isPending ? 'status' : 'alert'}>
        {query.isPending
          ? m['tubitle.membership.loading']()
          : m['podcast.loadError']()}
      </p>
    );
    return admin ? (
      message
    ) : (
      <Card size="sm">
        <CardContent>{message}</CardContent>
      </Card>
    );
  }
  const total = row.manifest.reduce((sum, part) => sum + part.durationMs, 0);
  const url = admin
    ? `/api/admin/podcasts/${id}/audio/${index}`
    : `/api/podcasts/${id}/audio/${index}`;
  const sources = query.data?.sources ?? [];
  const terms = sources.map((source) => source.text);
  const sourceLinks = sources.map((source) => (
    <p className={admin ? 'text-sm' : 'text-sm wrap-anywhere'} key={source.id}>
      {source.videoId ? (
        <a
          href={`https://www.youtube.com/watch?v=${encodeURIComponent(source.videoId)}&t=${source.startSeconds || 0}s`}
          target="_blank"
          rel="noreferrer"
          className="text-primary underline"
        >
          {source.text}
        </a>
      ) : (
        source.text
      )}
    </p>
  ));
  return (
    <Card size={admin ? 'default' : 'sm'}>
      <CardHeader>
        {admin ? (
          <>
            <CardTitle>{row.title || m['podcast.title']()}</CardTitle>
            <p className="text-muted-foreground text-xs">
              {m['podcast.expires']()}:{' '}
              {new Date(row.expiresAt).toLocaleString(getLocale())}
            </p>
          </>
        ) : (
          <>
            <h2 className="text-base leading-snug font-semibold wrap-anywhere">
              {row.title || m['podcast.title']()}
            </h2>
            <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <Badge variant="secondary">
                {label(row.sourceLanguage)} → {label(row.translationLanguage)}
              </Badge>
              <span>
                {m['podcast.expires']()}{' '}
                <time dateTime={row.expiresAt}>
                  {new Date(row.expiresAt).toLocaleDateString(getLocale())}
                </time>
              </span>
            </div>
          </>
        )}
      </CardHeader>
      <CardContent className={admin ? 'space-y-5' : '@container space-y-3'}>
        {row.status === 'ready' && (
          <>
            <audio
              ref={audio}
              preload="metadata"
              src={url}
              className="hidden"
              onPlay={() => {
                interacted.current = true;
                setPlaying(true);
                last.current = null;
                flush();
              }}
              onTimeUpdate={onTime}
              onSeeking={() => {
                last.current = null;
              }}
              onPause={() => {
                setPlaying(false);
                last.current = null;
                flush();
              }}
              onEnded={() => {
                if (index < row.manifest.length - 1) {
                  choose(index + 1, 0, true);
                } else {
                  setPlaying(false);
                  setTime(total);
                  flush();
                }
              }}
              onLoadedMetadata={() => {
                if (audio.current) {
                  loadedIndex.current = index;
                  audio.current.playbackRate = rate;
                  audio.current.volume = volume;
                  audio.current.muted = muted;
                  if (restoreOffset.current) {
                    audio.current.currentTime = restoreOffset.current / 1000;
                    restoreOffset.current = 0;
                  }
                  if (resume.current)
                    void audio.current.play().catch(() => setPlaying(false));
                  flush();
                }
              }}
              onError={() => {
                setPlaying(false);
                last.current = null;
              }}
            />
            <div
              className={
                admin
                  ? 'bg-muted/50 rounded-xl border p-3 sm:p-4'
                  : 'bg-background grid grid-cols-[auto_auto_minmax(0,1fr)] items-center gap-x-2 gap-y-1 rounded-lg border p-2 @min-[31rem]:grid-cols-[auto_auto_minmax(0,1fr)_auto]'
              }
            >
              <div className={admin ? 'flex items-center gap-3' : 'contents'}>
                <Button
                  variant={admin ? 'ghost' : 'default'}
                  size="icon"
                  aria-label={
                    playing
                      ? m['podcast.pauseAudio']()
                      : m['podcast.playAudio']()
                  }
                  onClick={() => {
                    const el = audio.current;
                    if (!el) return;
                    if (!el.paused) el.pause();
                    else if (time >= total) choose(0);
                    else void el.play().catch(() => setPlaying(false));
                  }}
                >
                  {playing ? (
                    <Pause className="size-5" />
                  ) : (
                    <Play className="size-5" />
                  )}
                </Button>
                <span
                  className={
                    admin
                      ? 'shrink-0 text-sm tabular-nums'
                      : 'text-muted-foreground text-xs whitespace-nowrap tabular-nums'
                  }
                >
                  {podcastClock(draft ?? time)} / {podcastClock(total)}
                </span>
                <input
                  type="range"
                  min={0}
                  max={total}
                  step={100}
                  value={draft ?? time}
                  aria-label={m['podcast.timeline']()}
                  aria-valuetext={`${podcastClock(draft ?? time)} / ${podcastClock(total)}`}
                  className="accent-primary min-w-0 flex-1 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4"
                  onChange={(e) => setDraft(Number(e.target.value))}
                  onPointerUp={(e) => seek(Number(e.currentTarget.value))}
                  onKeyUp={(e) => seek(Number(e.currentTarget.value))}
                  onBlur={(e) => {
                    if (draft !== null) seek(Number(e.currentTarget.value));
                  }}
                  onPointerCancel={() => setDraft(null)}
                />
              </div>
              <div
                className={
                  admin
                    ? 'mt-3 flex flex-wrap items-center gap-3 pl-1'
                    : 'col-span-3 flex flex-wrap items-center gap-2 @min-[31rem]:col-span-1'
                }
              >
                <Button
                  variant="ghost"
                  size={admin ? 'icon' : 'icon-sm'}
                  aria-label={
                    muted ? m['podcast.unmute']() : m['podcast.mute']()
                  }
                  onClick={() => {
                    if (audio.current) audio.current.muted = !muted;
                    setMuted(!muted);
                  }}
                >
                  {muted || volume === 0 ? (
                    <VolumeX className="size-4" />
                  ) : (
                    <Volume2 className="size-4" />
                  )}
                </Button>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={muted ? 0 : volume}
                  aria-label={m['podcast.volume']()}
                  className={
                    admin
                      ? 'accent-primary w-20 cursor-pointer'
                      : 'accent-primary w-14 cursor-pointer'
                  }
                  onChange={(e) => {
                    const value = Number(e.target.value);
                    setVolume(value);
                    setMuted(false);
                    if (audio.current) {
                      audio.current.volume = value;
                      audio.current.muted = false;
                    }
                  }}
                />
                <select
                  aria-label={m['podcast.speed']()}
                  className={
                    admin
                      ? 'bg-background rounded border p-1'
                      : 'bg-card h-7 rounded-md border px-1.5 text-xs'
                  }
                  value={rate}
                  onChange={(e) => setRate(Number(e.target.value))}
                >
                  {[0.75, 1, 1.25, 1.5].map((r) => (
                    <option key={r} value={r}>
                      {r}×
                    </option>
                  ))}
                </select>
                {admin && (
                  <span className="text-muted-foreground text-xs">
                    {m['podcast.generated']()}
                  </span>
                )}
              </div>
            </div>
          </>
        )}
        {row.errorCode && (
          <p role="status" className="text-muted-foreground text-sm">
            {episodeStatus(row.status)} · {episodeError(row.errorCode, admin)}
          </p>
        )}
        {!admin && row.status !== 'ready' && !row.errorCode && (
          <p role="status" className="text-muted-foreground text-sm">
            {episodeStatus(row.status)}
          </p>
        )}
        {(admin || row.script) && (
          <section className={admin ? 'space-y-3' : 'space-y-2'}>
            <div
              className={`flex flex-wrap items-center justify-between ${admin ? 'gap-3' : 'gap-2'}`}
            >
              <h2 className="font-medium">{m['podcast.transcript']()}</h2>
              {row.script && (
                <Button
                  size={admin ? 'default' : 'sm'}
                  variant="outline"
                  onClick={() => {
                    const text = [
                      row.title,
                      `${row.sourceLanguage} → ${row.translationLanguage}`,
                      ...row.script!.segments.map((s) => s.spokenText),
                      ...(query.data?.sources || []).map(
                        (s) =>
                          `${s.text}${s.videoId ? ` https://www.youtube.com/watch?v=${s.videoId}&t=${s.startSeconds || 0}s` : ''}`
                      ),
                    ].join('\n\n');
                    const url = URL.createObjectURL(
                      new Blob([text], { type: 'text/plain;charset=utf-8' })
                    );
                    const link = document.createElement('a');
                    link.href = url;
                    link.download = `podcast-${id}.txt`;
                    link.click();
                    setTimeout(() => URL.revokeObjectURL(url), 1000);
                  }}
                >
                  {!admin && <Download aria-hidden="true" />}
                  {m['podcast.export']()}
                </Button>
              )}
            </div>
            {admin ? (
              row.script?.segments.map((s, n) => (
                <button
                  type="button"
                  key={n}
                  onClick={() => row.status === 'ready' && choose(n)}
                  className={`block w-full rounded-lg border p-4 text-start text-sm leading-7 transition-colors ${n === index ? 'border-primary bg-primary/5' : 'hover:bg-muted'}`}
                >
                  <span className="text-muted-foreground mb-1 block text-xs">
                    {n + 1} · {label(s.language)}
                  </span>
                  <span lang={s.language}>
                    <MarkedText text={s.spokenText} terms={terms} />
                  </span>
                </button>
              ))
            ) : (
              <PodcastTranscript
                row={row}
                terms={terms}
                activeIndex={index}
                onChoose={choose}
              />
            )}
          </section>
        )}
        {admin ? (
          <section className="space-y-2">
            <h2 className="font-medium">{m['podcast.sources']()}</h2>
            {sourceLinks}
          </section>
        ) : (
          <div className="text-muted-foreground flex flex-wrap items-baseline justify-between gap-2 text-xs">
            {row.status === 'ready' && <span>{m['podcast.generated']()}</span>}
            {!!sources.length && (
              <details className="min-w-0">
                <summary className="cursor-pointer">
                  {m['podcast.sources']()}
                </summary>
                <div className="space-y-1 py-1">{sourceLinks}</div>
              </details>
            )}
          </div>
        )}
        {admin ? (
          <p className="text-sm">
            {m['podcast.listened']()}: {minutes(row.listenedMs)} ·{' '}
            {m['podcast.progress']()} {row.progress + 1} ·{' '}
            {row.completedAt
              ? m['podcast.completed']()
              : m['podcast.incomplete']()}
            {row.lastListenedAt &&
              ` · ${new Date(row.lastListenedAt).toLocaleString(getLocale())}`}
          </p>
        ) : (
          <div className="flex gap-2">
            {['failed', 'blocked'].includes(row.status) && (
              <Button
                size="sm"
                disabled={retry.isPending}
                onClick={() => retry.mutate()}
              >
                {m['podcast.retry']()}
              </Button>
            )}
            <Button
              size="sm"
              variant="destructive"
              disabled={remove.isPending}
              onClick={async () => {
                if (
                  await confirm({
                    title: m['podcast.delete'](),
                    description: m['podcast.confirmDelete'](),
                  })
                )
                  remove.mutate();
              }}
            >
              {m['podcast.delete']()}
            </Button>
          </div>
        )}
        {dialog}
      </CardContent>
    </Card>
  );
}

function PodcastTranscript({
  row,
  terms,
  activeIndex,
  onChoose,
}: {
  row: PodcastRow;
  terms: string[];
  activeIndex: number;
  onChoose: (index: number) => void;
}) {
  const segments = row.script?.segments ?? [];
  const ready = row.status === 'ready';
  const groups: number[][] = [];
  for (let start = 0; start < segments.length; start++) {
    const original = segments[start];
    const explanation = segments[start + 1];
    if (
      explanation &&
      original.language.toLowerCase() === row.sourceLanguage.toLowerCase() &&
      explanation.language.toLowerCase() ===
        row.translationLanguage.toLowerCase() &&
      original.sourceRecordIds.length === explanation.sourceRecordIds.length &&
      original.sourceRecordIds.every((id) =>
        explanation.sourceRecordIds.includes(id)
      )
    ) {
      groups.push([start, start + 1]);
      start++;
    } else {
      groups.push([start]);
    }
  }

  return (
    <ol className="divide-y border-y">
      {groups.map((group) => {
        const first = group[0];
        const current = ready && group.includes(activeIndex);
        return (
          <li
            key={first}
            className={`grid grid-cols-[2.75rem_minmax(0,1fr)] gap-1 px-1 py-1.5 ${current ? 'bg-primary/5' : ''}`}
          >
            <span
              className={`pt-1 text-center text-xs tabular-nums ${current ? 'text-primary font-medium' : 'text-muted-foreground'}`}
            >
              {ready
                ? podcastClock(podcastTimeAt(row.manifest, first, 0))
                : first + 1}
            </span>
            <div className="min-w-0 space-y-0.5">
              {group.map((n, offset) => {
                const segment = segments[n];
                const active = ready && n === activeIndex;
                const line = (
                  <>
                    {group.length === 1 && (
                      <span className="text-muted-foreground me-2 text-xs">
                        {label(segment.language)}
                      </span>
                    )}
                    <span lang={segment.language}>
                      <MarkedText text={segment.spokenText} terms={terms} />
                    </span>
                  </>
                );
                const className = `block w-full rounded-md px-1.5 py-0.5 text-start leading-relaxed wrap-anywhere ${
                  active
                    ? 'bg-primary/10 text-foreground'
                    : offset === 1
                      ? 'text-muted-foreground'
                      : 'text-foreground'
                }`;
                return ready ? (
                  <button
                    key={n}
                    type="button"
                    aria-current={active ? 'true' : undefined}
                    className={`${className} hover:bg-muted/70 focus-visible:ring-ring cursor-pointer focus-visible:ring-2 focus-visible:outline-none`}
                    onClick={() => onChoose(n)}
                  >
                    {line}
                  </button>
                ) : (
                  <p key={n} className={className}>
                    {line}
                  </p>
                );
              })}
            </div>
          </li>
        );
      })}
    </ol>
  );
}

function MarkedText({ text, terms }: { text: string; terms: string[] }) {
  const words = terms
    .filter((t) => t.trim() && t.length <= 200)
    .map((t) => t.toLocaleLowerCase())
    .sort((a, b) => b.length - a.length);
  const lower = text.toLocaleLowerCase();
  const parts: ReactNode[] = [];
  let cursor = 0;
  while (cursor < text.length) {
    let next = text.length;
    let match = '';
    for (const word of words) {
      const at = lower.indexOf(word, cursor);
      if (
        at >= 0 &&
        (at < next || (at === next && word.length > match.length))
      ) {
        next = at;
        match = word;
      }
    }
    if (!match) {
      parts.push(text.slice(cursor));
      break;
    }
    if (next > cursor) parts.push(text.slice(cursor, next));
    parts.push(
      <mark key={next} className="bg-primary/15 rounded px-0.5 text-inherit">
        {text.slice(next, next + match.length)}
      </mark>
    );
    cursor = next + match.length;
  }
  return <>{parts}</>;
}
