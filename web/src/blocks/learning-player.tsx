import { useEffect, useImperativeHandle, useRef, useState, type ReactNode, type Ref } from 'react';
import { PlayCircle } from 'lucide-react';
import { StudyPlayback, type StudyPlayer } from '@/lib/learning-player';
import { m } from '@/paraglide/messages.js';

type PlayerApi = { Player: new (host: HTMLElement, options: Record<string, unknown>) => StudyPlayer };
type YouTubeWindow = Window & { YT?: PlayerApi; onYouTubeIframeAPIReady?: () => void };
let apiPromise: Promise<PlayerApi> | undefined;
function loadPlayerApi() {
  const win = window as YouTubeWindow;
  if (win.YT?.Player) return Promise.resolve(win.YT);
  if (apiPromise) return apiPromise;
  apiPromise = new Promise<PlayerApi>((resolve, reject) => {
    const previous = win.onYouTubeIframeAPIReady;
    const script = document.createElement('script');
    const timeout = window.setTimeout(() => { script.remove(); apiPromise = undefined; reject(new Error('Player timeout')); }, 20000);
    win.onYouTubeIframeAPIReady = () => {
      window.clearTimeout(timeout);
      previous?.();
      if (win.YT?.Player) resolve(win.YT);
      else { apiPromise = undefined; reject(new Error('Player unavailable')); }
    };
    script.src = 'https://www.youtube.com/iframe_api';
    script.async = true;
    script.onerror = () => { window.clearTimeout(timeout); script.remove(); apiPromise = undefined; reject(new Error('Player unavailable')); };
    document.head.append(script);
  });
  return apiPromise;
}
export interface LearningPlayerHandle {
  toggle(): void;
  pause(): void;
  changeRate(direction: -1 | 0 | 1): void;
  replayEarlier(seconds: number): void;
  getFrameWindow(): Window | null;
}
export function LearningPlayer({ videoId, seconds, playRequest, idleMessage, ref, onPlayingChange, onRateChange, clipEnd, onClipEnd, listening, boundedClip = false }: {
  videoId: string;
  seconds: number;
  playRequest: number;
  idleMessage?: string;
  ref?: Ref<LearningPlayerHandle>;
  onPlayingChange?: (playing: boolean) => void;
  onRateChange?: (rate: number) => void;
  clipEnd?: number;
  onClipEnd?: () => void;
  listening?: { action?: ReactNode };
  boundedClip?: boolean;
}) {
  const useClipBounds = boundedClip || listening !== undefined;
  const autoplayClip = useClipBounds && playRequest > 0;
  const showListeningPlayer = listening !== undefined && autoplayClip;
  const host = useRef<HTMLDivElement>(null);
  const playback = useRef<StudyPlayback | null>(null);
  useImperativeHandle(ref, () => ({
    toggle: () => playback.current?.toggle(),
    pause: () => playback.current?.pause(),
    changeRate: direction => playback.current?.changeRate(direction),
    replayEarlier: seconds => playback.current?.replayEarlier(seconds),
    getFrameWindow: () => host.current?.querySelector('iframe')?.contentWindow ?? null,
  }), []);
  const rateChange = useRef(onRateChange);
  rateChange.current = onRateChange;
  const playingChange = useRef(onPlayingChange);
  playingChange.current = onPlayingChange;
  const clipEndCallback = useRef(onClipEnd);
  clipEndCallback.current = onClipEnd;
  const latest = useRef({ videoId, seconds, playRequest, clipEnd });
  latest.current = { videoId, seconds, playRequest, clipEnd };
  const [error, setError] = useState(false);
  const [ready, setReady] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [autoplayBlocked, setAutoplayBlocked] = useState(false);
  const clipRequested = useRef(false);

  function playClip(leadInSeconds = 0) {
    const current = latest.current;
    clipRequested.current = true;
    setAutoplayBlocked(false);
    playback.current?.select(current.videoId, Math.max(0, current.seconds - leadInSeconds), true, current.clipEnd);
  }
  // Record selection is deliberately absent from these dependencies: never
  // replace the iframe when a learner switches words or sentences.
  useEffect(() => {
    let cancelled = false;
    let player: StudyPlayer | undefined;
    setError(false); setReady(false);
    clipRequested.current = false;
    setAutoplayBlocked(false);
    playingChange.current?.(false);
    rateChange.current?.(1);
    const initial = latest.current;
    const element = useClipBounds && initial.videoId ? document.createElement('iframe') : document.createElement('div');
    if (element instanceof HTMLIFrameElement) {
      const params = new URLSearchParams({
        enablejsapi: '1',
        origin: window.location.origin,
        playsinline: '1',
        rel: '0',
        start: String(Math.floor(initial.seconds)),
      });
      if (initial.clipEnd !== undefined) params.set('end', String(Math.ceil(initial.clipEnd)));
      element.title = m['tubitle.library.player']();
      element.allow = 'autoplay; encrypted-media; picture-in-picture; fullscreen';
      element.allowFullscreen = true;
      element.src = `https://www.youtube.com/embed/${encodeURIComponent(initial.videoId)}?${params}`;
    }
    host.current?.append(element);
    void loadPlayerApi().then(api => {
      if (cancelled) return;
      player = new api.Player(element, {
        width: '100%', height: '100%',
        playerVars: { playsinline: 1, origin: window.location.origin, rel: 0 },
        events: {
          onReady: (event: { target: StudyPlayer }) => {
            if (cancelled) return;
            playback.current = new StudyPlayback(event.target);
            rateChange.current?.(event.target.getPlaybackRate());
            const current = latest.current;
            if (!(element instanceof HTMLIFrameElement))
              playback.current.select(current.videoId, current.seconds, !useClipBounds && current.playRequest > 0, useClipBounds ? current.clipEnd : undefined);
            setReady(true);
          },
          onStateChange: (event: { data: number }) => {
            if (cancelled) return;
            if (useClipBounds && event.data === 1) {
              clipRequested.current = true;
              setAutoplayBlocked(false);
            }
            playingChange.current?.(event.data === 1 || event.data === 3);
          },
          onAutoplayBlocked: () => { if (!cancelled && useClipBounds) setAutoplayBlocked(true); },
          onPlaybackRateChange: (event: { data: number }) => {
            if (!cancelled) rateChange.current?.(event.data);
          },
          onError: () => { if (!cancelled) { setError(true); playingChange.current?.(false); } },
        },
      });
    }).catch(() => { if (!cancelled) setError(true); });
    return () => { cancelled = true; playback.current = null; player?.destroy(); element.remove(); };
  }, [attempt, useClipBounds]);
  useEffect(() => {
    if (!useClipBounds && playback.current) {
      setError(false);
      playback.current.select(videoId, seconds, playRequest > 0);
    }
  }, [videoId, seconds, playRequest, useClipBounds]);
  useEffect(() => {
    if (showListeningPlayer) host.current?.scrollIntoView({ block: 'nearest' });
  }, [showListeningPlayer]);
  useEffect(() => {
    if (!autoplayClip || !ready || error || !host.current) return;
    let visible = false;
    const start = () => {
      if (!visible || document.hidden || clipRequested.current) return;
      playClip();
      observer.disconnect();
    };
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.intersectionRatio > 0.5;
      start();
    }, { threshold: [0.500001] });
    observer.observe(host.current);
    document.addEventListener('visibilitychange', start);
    return () => {
      observer.disconnect();
      document.removeEventListener('visibilitychange', start);
    };
  }, [autoplayClip, ready, error]);
  useEffect(() => {
    if (useClipBounds || !ready || error || !videoId || clipEnd === undefined) return;
    const timer = window.setInterval(() => {
      if (playback.current?.checkClipEnd(clipEnd)) clipEndCallback.current?.();
    }, 100);
    return () => window.clearInterval(timer);
  }, [ready, error, videoId, seconds, playRequest, clipEnd, useClipBounds]);
  return <><div className="tt-study-player" aria-label={m['tubitle.library.player']()}>
    <div ref={host} className="tt-player-host" hidden={!videoId || error} />
    {(!videoId || error || !ready) && <div className="tt-player-placeholder" role="status">
      <PlayCircle size={40} strokeWidth={1.2} />
      <p>{error ? m['tubitle.library.playerError']() : videoId ? m['tubitle.library.playerLoading']() : idleMessage ?? m['tubitle.library.selectRecord']()}</p>
      {error && <button type="button" onClick={() => setAttempt(value => value + 1)}>{m['tubitle.library.retry']()}</button>}
    </div>}
  </div>
    {useClipBounds && (
      <div className="actions">
        <button type="button" className="btn" disabled={!ready || error} onClick={() => playClip()}>
          {boundedClip ? m['tubitle.library.replay']() : autoplayBlocked ? m['tubitle.practice.playOriginalAudio']() : m['tubitle.practice.replaySentence']()}
        </button>
        {boundedClip && (
          <button type="button" className="btn" disabled={!ready || error} onClick={() => playClip(5)}>
            {m['tubitle.library.replayEarlier']({ seconds: 5 })}
          </button>
        )}
        {listening?.action}
      </div>
    )}
    {boundedClip && autoplayBlocked && (
      <p className="small muted" role="status">{m['tubitle.practice.flashAutoplayBlocked']()}</p>
    )}
  </>;
}
