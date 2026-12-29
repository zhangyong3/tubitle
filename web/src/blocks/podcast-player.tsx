import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Download, Pause, Play, Volume2, VolumeX } from 'lucide-react';

import { apiPut } from '@/lib/api-client';
import {
  podcastClock,
  podcastPositionAt,
  podcastTimeAt,
} from '@/lib/podcast-timeline';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

import type { PodcastRow } from './podcast-library';

export const podcastLanguageLabel = (code: string) => {
  try {
    const targetCode =
      code === 'zh'
        ? 'zh-Hans'
        : code.toLowerCase() === 'zh-tw'
          ? 'zh-Hant'
          : code;
    return (
      new Intl.DisplayNames([getLocale()], { type: 'language' }).of(
        targetCode
      ) || code
    );
  } catch {
    return code;
  }
};

type PlayerEpisode = Pick<
  PodcastRow,
  | 'title'
  | 'sourceLanguage'
  | 'translationLanguage'
  | 'manifest'
  | 'script'
  | 'status'
>;
type PlayerProps = {
  sources: {
    id: string;
    text: string;
    videoId?: string;
    startSeconds?: number;
  }[];
  children?: ReactNode;
  statusMessage?: ReactNode;
} & (
  | { mode: 'admin' | 'library'; row: PodcastRow }
  | {
      mode: 'sample';
      row: PlayerEpisode;
      sampleLabel: string;
      sourcesLabel: string;
    }
);

export function PodcastPlayer(props: PlayerProps) {
  const { row, sources, mode } = props;
  const admin = mode === 'admin';
  const id =
    mode === 'sample' ? 'sample-' + row.translationLanguage : props.row.id;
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
    if (mode === 'library' && row.status === 'ready' && !restored.current) {
      const { progress, progressOffset } = props.row;
      restored.current = true;
      setIndex(Math.min(progress, row.manifest.length - 1));
      restoreOffset.current = progressOffset;
      setTime(
        podcastTimeAt(
          row.manifest,
          Math.min(progress, row.manifest.length - 1),
          progressOffset
        )
      );
    }
  }, [row.status]);
  useEffect(() => {
    if (mode === 'library') playbackClient.current = crypto.randomUUID();
  }, []);
  const flush = () => {
    if (mode !== 'library' || !audio.current || !interacted.current) return;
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
  const choose = (n: number, offsetMs = 0, autoplay = true) => {
    flush();
    last.current = null;
    setDraft(null);
    if (!audio.current) return;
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
    const position = podcastPositionAt(row.manifest, target);
    choose(
      position.index,
      position.offsetMs,
      !!audio.current && !audio.current.paused
    );
  };
  const total = row.manifest.reduce((sum, part) => sum + part.durationMs, 0);
  const url =
    mode === 'sample'
      ? `/audio/review-podcast/${row.translationLanguage}/${index}.mp3`
      : admin
        ? `/api/admin/podcasts/${id}/audio/${index}`
        : `/api/podcasts/${id}/audio/${index}`;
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
        {props.mode === 'admin' ? (
          <>
            <CardTitle>{row.title || m['podcast.title']()}</CardTitle>
            <p className="text-muted-foreground text-xs">
              {m['podcast.expires']()}:{' '}
              {new Date(props.row.expiresAt).toLocaleString(getLocale())}
            </p>
          </>
        ) : (
          <>
            <h2 className="text-base leading-snug font-semibold wrap-anywhere">
              {row.title || m['podcast.title']()}
            </h2>
            <div className="text-muted-foreground flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              <Badge variant="secondary">
                {podcastLanguageLabel(row.sourceLanguage)} →{' '}
                {podcastLanguageLabel(row.translationLanguage)}
              </Badge>
              {props.mode === 'sample' ? (
                <span>{props.sampleLabel}</span>
              ) : (
                <span>
                  {m['podcast.expires']()}{' '}
                  <time dateTime={props.row.expiresAt}>
                    {new Date(props.row.expiresAt).toLocaleDateString(
                      getLocale()
                    )}
                  </time>
                </span>
              )}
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
                  : 'bg-muted/40 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2.5 gap-y-1.5 rounded-xl border border-border p-2.5 @min-[31rem]:grid-cols-[auto_auto_minmax(0,1fr)_auto] @min-[31rem]:gap-y-0 @min-[31rem]:p-3'
              }
            >
              <div className={admin ? 'flex items-center gap-3' : 'contents'}>
                <Button
                  variant={admin ? 'ghost' : 'default'}
                  size="icon"
                  className={admin ? undefined : 'size-9 shrink-0 rounded-full'}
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
                    <Pause className="size-4" />
                  ) : (
                    <Play className="size-4 translate-x-[1px]" />
                  )}
                </Button>
                <span
                  className={
                    admin
                      ? 'shrink-0 text-sm tabular-nums'
                      : 'text-muted-foreground hidden text-xs whitespace-nowrap tabular-nums @min-[31rem]:inline'
                  }
                >
                  {podcastClock(draft ?? time)} / {podcastClock(total)}
                </span>
                <div className={admin ? 'flex min-w-0 flex-1 items-center' : 'flex min-w-0 flex-col gap-1'}>
                  <input
                    type="range"
                    min={0}
                    max={total}
                    step={100}
                    value={draft ?? time}
                    aria-label={m['podcast.timeline']()}
                    aria-valuetext={`${podcastClock(draft ?? time)} / ${podcastClock(total)}`}
                    className="accent-primary h-1.5 w-full min-w-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-4"
                    onChange={(e) => setDraft(Number(e.target.value))}
                    onPointerUp={(e) => seek(Number(e.currentTarget.value))}
                    onKeyUp={(e) => seek(Number(e.currentTarget.value))}
                    onBlur={(e) => {
                      if (draft !== null) seek(Number(e.currentTarget.value));
                    }}
                    onPointerCancel={() => setDraft(null)}
                  />
                  {!admin && (
                    <div className="text-muted-foreground flex items-center justify-between text-[11px] leading-none tabular-nums @min-[31rem]:hidden">
                      <span>{podcastClock(draft ?? time)}</span>
                      <span>{podcastClock(total)}</span>
                    </div>
                  )}
                </div>
              </div>
              <div
                className={
                  admin
                    ? 'mt-3 flex flex-wrap items-center gap-3 pl-1'
                    : 'flex items-center gap-1.5'
                }
              >
                <Button
                  variant="ghost"
                  size={admin ? 'icon' : 'icon-sm'}
                  className={admin ? undefined : 'hidden @min-[31rem]:inline-flex'}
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
                      : 'accent-primary hidden w-14 cursor-pointer @min-[31rem]:block'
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
                <button
                  type="button"
                  aria-label={`${m['podcast.speed']()}: ${rate}×`}
                  title={m['podcast.speed']()}
                  className={
                    admin
                      ? 'bg-background border-border hover:border-primary/50 h-8 min-w-11 cursor-pointer rounded-md border px-2 text-xs font-semibold tabular-nums'
                      : 'bg-card border-border hover:border-primary/50 hover:text-primary h-8 min-w-11 shrink-0 cursor-pointer rounded-lg border px-2 text-xs font-semibold tabular-nums transition-colors'
                  }
                  onClick={() => {
                    const speeds = [0.75, 1, 1.25, 1.5];
                    const next =
                      speeds[(speeds.indexOf(rate) + 1) % speeds.length] ?? 1;
                    setRate(next);
                  }}
                >
                  {rate}×
                </button>
                {admin && (
                  <span className="text-muted-foreground text-xs">
                    {m['podcast.generated']()}
                  </span>
                )}
              </div>
            </div>
          </>
        )}
        {props.statusMessage}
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
                      ...sources.map(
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
                    {n + 1} · {podcastLanguageLabel(s.language)}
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
                  {props.mode === 'sample'
                    ? props.sourcesLabel
                    : m['podcast.sources']()}
                </summary>
                <div className="space-y-1 py-1">{sourceLinks}</div>
              </details>
            )}
          </div>
        )}
        {props.children}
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
  row: PlayerEpisode;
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
                        {podcastLanguageLabel(segment.language)}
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
