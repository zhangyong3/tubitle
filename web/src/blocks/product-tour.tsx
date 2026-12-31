import { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Captions,
  Check,
  Headphones,
  History,
  Mic,
  Pause,
  Play,
  ScanText,
  Search,
  Volume2,
} from 'lucide-react';

import { Link } from '@/core/i18n/navigation';
import { podcastClock, podcastTimeAt } from '@/lib/podcast-timeline';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { reviewPodcastSamples } from '@/content/review-podcast-samples';

const libraryDemoVideo = {
  id: 'library-workspace',
  src: '/images/product/library-review-demo.mp4',
  poster: '/images/product/library-review-demo.jpg',
  width: 1280,
  height: 830,
};

export function ProductTour() {
  const [active, setActive] = useState(0);
  const [playingVideoId, setPlayingVideoId] = useState<string | null>(null);
  const videoRefs = useRef<Record<string, HTMLVideoElement | null>>({});
  const [libMode, setLibMode] = useState<'workspace' | 'practice'>('workspace');

  useEffect(() => {
    // Pause any active demo video when switching away from its tab or library mode.
    for (const [id, el] of Object.entries(videoRefs.current)) {
      if (el && !el.paused) {
        el.pause();
      }
      if (playingVideoId === id) {
        setPlayingVideoId(null);
      }
    }
  }, [active, libMode]);

  const items = [
    {
      id: 'voice',
      icon: Mic,
      label: m['tubitle.showcase.voiceLabel'](),
      title: m['tubitle.showcase.voiceTitle'](),
      text: m['tubitle.showcase.voiceText'](),
      points: [
        m['tubitle.showcase.voicePoint1'](),
        m['tubitle.showcase.voicePoint2'](),
      ],
      detail: m['tubitle.showcase.voiceDetail'](),
      image: null as string | null,
      video: {
        src: '/images/product/voice-pronunciation-demo.mp4',
        poster: '/images/product/voice-pronunciation-demo.jpg',
        hasAudio: true,
        loop: false,
        badge: 'Live',
      },
      width: 1280,
      height: 720,
    },
    {
      id: 'subtitles',
      icon: Captions,
      label: m['tubitle.showcase.tag1'](),
      title: m['tubitle.showcase.subTitle'](),
      text: m['tubitle.showcase.subText'](),
      points: null as string[] | null,
      detail: m['tubitle.showcase.subDetail'](),
      image: 'subtitles.webp',
      video: null,
      width: 494,
      height: 713,
    },
    {
      id: 'dictionary',
      icon: Search,
      label: m['tubitle.showcase.tag2'](),
      title: m['tubitle.showcase.wordTitle'](),
      text: m['tubitle.showcase.wordText'](),
      points: null as string[] | null,
      detail: m['tubitle.showcase.wordDetail'](),
      image: 'dictionary-panel.webp',
      video: null,
      width: 479,
      height: 713,
    },
    {
      id: 'sentence',
      icon: ScanText,
      label: m['tubitle.showcase.tag3'](),
      title: m['tubitle.showcase.sentenceTitle'](),
      text: m['tubitle.showcase.sentenceText'](),
      points: null as string[] | null,
      detail: m['tubitle.showcase.sentenceDetail'](),
      image: null as string | null,
      video: {
        src: '/images/product/sentence-analysis-demo.mp4',
        poster: '/images/product/sentence-analysis-demo.jpg',
        hasAudio: false,
        loop: true,
        badge: 'AI',
      },
      width: 1280,
      height: 704,
    },
    {
      id: 'history',
      icon: History,
      label: m['tubitle.showcase.history'](),
      title: m['tubitle.showcase.historyTitle'](),
      text: m['tubitle.showcase.historyText'](),
      points: null as string[] | null,
      detail: m['tubitle.showcase.historyDetail'](),
      image: 'history-panel.webp',
      video: null,
      width: 479,
      height: 713,
    },
  ];

  const practiceModes = [
    {
      num: '01',
      title: m['tubitle.showcase.pm1'](),
      desc: m['tubitle.showcase.pm1d'](),
    },
    {
      num: '02',
      title: m['tubitle.showcase.pm2'](),
      desc: m['tubitle.showcase.pm2d'](),
    },
    {
      num: '03',
      title: m['tubitle.showcase.pm3'](),
      desc: m['tubitle.showcase.pm3d'](),
    },
    {
      num: '04',
      title: m['tubitle.showcase.pm4'](),
      desc: m['tubitle.showcase.pm4d'](),
    },
  ];

  return (
    <>
      {/* 01 · Extension Panel Tour */}
      <section id="product-tour" className="tt-section tt-container tt-tour">
        <div className="tt-section-heading">
          <div>
            <p className="tt-eyebrow">{m['tubitle.showcase.eyebrow']()}</p>
            <h2>{m['tubitle.showcase.title']()}</h2>
          </div>
          <p>{m['tubitle.showcase.description']()}</p>
        </div>

        <div
          className="tt-tour-tabs"
          role="tablist"
          aria-label={m['tubitle.showcase.title']()}
        >
          {items.map((item, i) => (
            <button
              key={item.id}
              id={`tour-tab-${i}`}
              type="button"
              role="tab"
              aria-selected={active === i}
              aria-controls={`tour-panel-${i}`}
              tabIndex={active === i ? 0 : -1}
              onClick={(e) => {
                setActive(i);
                e.currentTarget.scrollIntoView({
                  behavior: 'smooth',
                  inline: 'center',
                  block: 'nearest',
                });
              }}
              onKeyDown={(e) => {
                let next = i;
                if (e.key === 'ArrowRight') next = (i + 1) % items.length;
                else if (e.key === 'ArrowLeft')
                  next = (i + items.length - 1) % items.length;
                else if (e.key === 'Home') next = 0;
                else if (e.key === 'End') next = items.length - 1;
                else return;
                e.preventDefault();
                setActive(next);
                document.getElementById(`tour-tab-${next}`)?.focus();
              }}
            >
              <item.icon size={17} aria-hidden="true" />
              <span>{item.label}</span>
            </button>
          ))}
        </div>

        <div className="tt-tour-panels">
          {items.map((selected, i) => (
            <div
              key={selected.id}
              id={`tour-panel-${i}`}
              role="tabpanel"
              aria-labelledby={`tour-tab-${i}`}
              className={
                selected.video ? 'tt-tour-panel is-wide-media' : 'tt-tour-panel'
              }
              aria-hidden={active !== i}
              inert={active !== i}
            >
              <div className="tt-tour-copy">
                <span className="tt-section-number">
                  0{i + 1} / 0{items.length}
                </span>
                <h3>{selected.title}</h3>
                <p>{selected.text}</p>
                {selected.points && (
                  <ul className="tt-tour-points">
                    {selected.points.map((point) => (
                      <li key={point}>
                        <Check size={16} aria-hidden="true" />
                        <span>{point}</span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="tt-tour-detail">
                  <selected.icon size={19} aria-hidden="true" />
                  <p>{selected.detail}</p>
                </div>
                {selected.id === 'voice' && (
                  <div>
                    <Link href="/youtube-ai-speaking" className="tt-text-link">
                      {m['tubitle.showcase.voiceExploreLink']()}
                    </Link>
                  </div>
                )}
                {selected.id === 'subtitles' && (
                  <div>
                    <Link
                      href="/youtube-bilingual-subtitles"
                      className="tt-text-link"
                    >
                      {m['tubitle.flow.link1']()}
                    </Link>
                  </div>
                )}
                {selected.id === 'dictionary' && (
                  <div>
                    <Link href="/offline-dictionary" className="tt-text-link">
                      {m['tubitle.dictionaryGuide.nav']()}
                    </Link>
                  </div>
                )}
                {selected.id === 'history' && (
                  <div>
                    <Link href="/youtube-to-anki" className="tt-text-link">
                      {m['tubitle.showcase.ankiExploreLink']()}
                    </Link>
                  </div>
                )}
              </div>

              {selected.video ? (
                <figure className="tt-tour-figure tt-tour-media-wide">
                  <div className="tt-demo-video-frame">
                    <video
                      ref={(el) => {
                        videoRefs.current[selected.id] = el;
                      }}
                      src={selected.video.src}
                      poster={selected.video.poster}
                      width={selected.width}
                      height={selected.height}
                      playsInline
                      preload="metadata"
                      loop={selected.video.loop}
                      muted={!selected.video.hasAudio}
                      controls={playingVideoId === selected.id}
                      onPlay={() => setPlayingVideoId(selected.id)}
                      onPause={() =>
                        setPlayingVideoId((cur) =>
                          cur === selected.id ? null : cur
                        )
                      }
                      onEnded={() =>
                        setPlayingVideoId((cur) =>
                          cur === selected.id ? null : cur
                        )
                      }
                    />
                    {playingVideoId !== selected.id && (
                      <button
                        type="button"
                        className="tt-demo-video-overlay"
                        aria-label={`${m['tubitle.library.play']()} · ${selected.title}`}
                        onClick={() => {
                          const el = videoRefs.current[selected.id];
                          if (!el) return;
                          el.muted = !selected.video!.hasAudio;
                          setPlayingVideoId(selected.id);
                          void el.play().catch(() => undefined);
                        }}
                      >
                        <span className="tt-demo-video-badge">
                          {selected.video.hasAudio ? (
                            <Volume2 size={13} aria-hidden="true" />
                          ) : (
                            <ScanText size={13} aria-hidden="true" />
                          )}
                          <span>{selected.video.badge}</span>
                        </span>
                        <span className="tt-demo-video-play" aria-hidden="true">
                          <Play size={26} fill="currentColor" />
                        </span>
                      </button>
                    )}
                  </div>
                </figure>
              ) : (
                <figure className="tt-tour-figure">
                  <a
                    href={`/images/product/${selected.image}`}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    <img
                      src={`/images/product/${selected.image}`}
                      alt={selected.title}
                      width={selected.width}
                      height={selected.height}
                      loading="lazy"
                    />
                  </a>
                </figure>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* 02 · Learning Library & 4 Practice Modes */}
      <section className="tt-section tt-container tt-library-story">
        <div className="tt-section-heading tt-library-heading">
          <div>
            <p className="tt-eyebrow">
              {m['tubitle.showcase.libraryEyebrow']()}
            </p>
            <h2>{m['tubitle.showcase.libraryTitle']()}</h2>
          </div>
          <div
            className="tt-library-mode-switch"
            role="group"
            aria-label={m['tubitle.showcase.libraryTitle']()}
          >
            <button
              type="button"
              aria-pressed={libMode === 'workspace'}
              onClick={() => setLibMode('workspace')}
            >
              {m['tubitle.showcase.libModeWorkspace']()}
            </button>
            <button
              type="button"
              aria-pressed={libMode === 'practice'}
              onClick={() => setLibMode('practice')}
            >
              {m['tubitle.showcase.libModePractice']()}
            </button>
          </div>
        </div>

        <div className="tt-library-evidence">
          {libMode === 'workspace' ? (
            <figure>
              <div className="tt-demo-video-frame">
                <video
                  ref={(el) => {
                    videoRefs.current[libraryDemoVideo.id] = el;
                  }}
                  src={libraryDemoVideo.src}
                  poster={libraryDemoVideo.poster}
                  width={libraryDemoVideo.width}
                  height={libraryDemoVideo.height}
                  playsInline
                  preload="metadata"
                  controls={playingVideoId === libraryDemoVideo.id}
                  onPlay={() => setPlayingVideoId(libraryDemoVideo.id)}
                  onPause={() =>
                    setPlayingVideoId((cur) =>
                      cur === libraryDemoVideo.id ? null : cur
                    )
                  }
                  onEnded={() =>
                    setPlayingVideoId((cur) =>
                      cur === libraryDemoVideo.id ? null : cur
                    )
                  }
                />
                {playingVideoId !== libraryDemoVideo.id && (
                  <button
                    type="button"
                    className="tt-demo-video-overlay"
                    aria-label={`${m['tubitle.library.play']()} · ${m['tubitle.showcase.libraryTitle']()}`}
                    onClick={() => {
                      const el = videoRefs.current[libraryDemoVideo.id];
                      if (!el) return;
                      el.muted = false;
                      setPlayingVideoId(libraryDemoVideo.id);
                      void el.play().catch(() => undefined);
                    }}
                  >
                    <span className="tt-demo-video-badge">
                      <Volume2 size={13} aria-hidden="true" />
                      <span>{m['tubitle.showcase.libraryEyebrow']()}</span>
                    </span>
                    <span className="tt-demo-video-play" aria-hidden="true">
                      <Play size={26} fill="currentColor" />
                    </span>
                  </button>
                )}
              </div>
              <figcaption>{m['tubitle.showcase.analysisCaption']()}</figcaption>
            </figure>
          ) : (
            <div className="tt-practice-showcase">
              <div className="tt-practice-mode-grid">
                {practiceModes.map((mode) => (
                  <div key={mode.num} className="tt-practice-mode-card">
                    <span>{mode.num}</span>
                    <h3>{mode.title}</h3>
                    <p>{mode.desc}</p>
                  </div>
                ))}
              </div>
              <div className="tt-practice-cloze-sample">
                <span className="tt-practice-sample-tag">
                  {m['tubitle.showcase.pmSampleTag']()}
                </span>
                <p className="tt-practice-sample-line" lang="en">
                  They have to <mark>navigate</mark> a treacherous landscape.
                </p>
                <p className="tt-practice-sample-hint">
                  {m['tubitle.showcase.pmSampleHint']()}
                </p>
              </div>
            </div>
          )}

          <div className="tt-library-list">
            {[
              m['tubitle.showcase.library1'](),
              m['tubitle.showcase.library2'](),
              m['tubitle.showcase.library3'](),
              m['tubitle.showcase.library4'](),
            ].map((text, i) => (
              <div key={text}>
                <span>0{i + 1}</span>
                <p>{text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 03 · Personalized Review Podcast */}
      <section className="tt-section tt-container tt-podcast-story">
        <div className="tt-section-heading">
          <div>
            <p className="tt-eyebrow">
              {m['tubitle.showcase.podcastEyebrow']()}
            </p>
            <h2>{m['tubitle.showcase.podcastTitle']()}</h2>
          </div>
          <p>{m['tubitle.showcase.podcastDesc']()}</p>
        </div>

        <div className="tt-podcast-card">
          <div className="tt-podcast-copy">
            <ul className="tt-podcast-points">
              {[
                m['tubitle.showcase.podcastPoint1'](),
                m['tubitle.showcase.podcastPoint2'](),
                m['tubitle.showcase.podcastPoint3'](),
              ].map((point) => (
                <li key={point}>
                  <Check size={16} aria-hidden="true" />
                  <span>{point}</span>
                </li>
              ))}
            </ul>
            <div className="mt-6">
              <Link href="/ai-review-podcast" className="tt-text-link">
                {m['tubitle.showcase.podcastExploreLink']()}
              </Link>
            </div>
          </div>

          <PodcastPreview key={getLocale()} />
        </div>
      </section>

      {/* 04 · Channel Inspiration */}
      <section className="tt-section tt-container tt-interests">
        <p className="tt-eyebrow">{m['tubitle.showcase.interestsEyebrow']()}</p>
        <h2>{m['tubitle.showcase.interestsTitle']()}</h2>
        <div className="tt-interest-list">
          {[
            {
              text: m['tubitle.showcase.interest1'](),
              name: "Luke's English Podcast",
              handle: 'LukesEnglishPodcast',
            },
            {
              text: m['tubitle.showcase.interest2'](),
              name: 'Stanford Online',
              handle: 'stanfordonline',
            },
            {
              text: m['tubitle.showcase.interest3'](),
              name: 'BBC Earth',
              handle: 'bbcearth',
            },
          ].map(({ text, name, handle }, i) => (
            <div key={text}>
              <span>
                {
                  [
                    m['tubitle.showcase.interest_category1'](),
                    m['tubitle.showcase.interest_category2'](),
                    m['tubitle.showcase.interest_category3'](),
                  ][i]
                }
              </span>
              <h3>{text.split('|')[0]}</h3>
              <p>{text.split('|')[1]}</p>
              <a
                className="tt-channel-example"
                href={`https://www.youtube.com/@${handle}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`${name} · ${m['tubitle.showcase.channelVisit']()}`}
              >
                <img
                  src={`/images/channels/${handle.toLowerCase()}.jpg`}
                  alt={`${name} logo`}
                  width="48"
                  height="48"
                  loading="lazy"
                />
                <span className="tt-channel-copy">
                  <small>{m['tubitle.showcase.channelExample']()}</small>
                  <strong>{name}</strong>
                </span>
                <ArrowUpRight size={17} aria-hidden="true" />
              </a>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}

function PodcastPreview() {
  const sample = reviewPodcastSamples[getLocale()];
  const { script, manifest, translationLanguage } = sample;
  const [podPlaying, setPodPlaying] = useState(false);
  const [podStep, setPodStep] = useState(0);
  const [offset, setOffset] = useState(0);
  const audio = useRef<HTMLAudioElement>(null);
  const transcript = useRef<HTMLDivElement>(null);
  const total = manifest.reduce((sum, part) => sum + part.durationMs, 0);
  const time = podcastTimeAt(manifest, podStep, offset);
  const tags = [
    m['tubitle.showcase.podcastLine1Tag'](),
    m['tubitle.showcase.podcastLine2Tag'](),
    m['tubitle.showcase.podcastLine3Tag'](),
  ];

  useEffect(() => {
    const list = transcript.current;
    const line = list?.children[podStep];
    if (list && line)
      list.scrollTop =
        line.getBoundingClientRect().top -
        list.getBoundingClientRect().top +
        list.scrollTop -
        (list.clientHeight - line.clientHeight) / 2;
  }, [podStep]);

  function playSegment(index: number) {
    const el = audio.current;
    if (!el) return;
    setOffset(0);
    setPodStep(index);
    el.src = `/audio/review-podcast/${translationLanguage}/${index}.mp3`;
    void el.play().catch(() => {
      if (el.paused) setPodPlaying(false);
    });
  }

  return (
    <div className="tt-podcast-player-card">
      <audio
        ref={audio}
        preload="none"
        className="hidden"
        onPlaying={() => setPodPlaying(true)}
        onPause={() => setPodPlaying(false)}
        onTimeUpdate={(e) => setOffset(e.currentTarget.currentTime * 1000)}
        onEnded={() => {
          if (podStep + 1 < manifest.length) playSegment(podStep + 1);
          else {
            setPodPlaying(false);
            setOffset(manifest[podStep].durationMs);
          }
        }}
      />
      <div className="tt-podcast-player-top">
        <div className="tt-podcast-player-meta">
          <span className="tt-podcast-icon" aria-hidden="true">
            <Headphones size={20} />
          </span>
          <div>
            <h3>{script.title}</h3>
            <p>
              {m['podcast.transcript']()} · {podcastClock(total)}
            </p>
          </div>
        </div>
        <button
          type="button"
          className="tt-podcast-play-btn"
          aria-label={
            podPlaying
              ? m['tubitle.library.pause']()
              : m['tubitle.library.play']()
          }
          aria-pressed={podPlaying}
          onClick={() => {
            const el = audio.current;
            if (!el) return;
            if (!el.paused) el.pause();
            else if (!el.src || el.ended) playSegment(0);
            else void el.play().catch(() => setPodPlaying(false));
          }}
        >
          {podPlaying ? <Pause size={16} /> : <Play size={16} />}
        </button>
      </div>

      <div className="tt-podcast-progress">
        <span>{podcastClock(time)}</span>
        <div className="tt-podcast-track" aria-hidden="true">
          <div style={{ width: (time / total) * 100 + '%' }} />
        </div>
        <span>{podcastClock(total)}</span>
      </div>

      <div ref={transcript} className="tt-podcast-transcript">
        {script.segments.map((line, idx) => (
          <button
            key={idx}
            type="button"
            className={
              idx === podStep ? 'tt-podcast-line is-active' : 'tt-podcast-line'
            }
            aria-current={idx === podStep ? 'true' : undefined}
            onClick={() => playSegment(idx)}
          >
            <div className="tt-podcast-line-meta">
              <span>
                {idx === 0
                  ? tags[0]
                  : idx === script.segments.length - 1
                    ? m['tubitle.showcase.podcastRecap']()
                    : tags[idx % 2 ? 1 : 2]}
              </span>
              <span>{podcastClock(podcastTimeAt(manifest, idx, 0))}</span>
            </div>
            <p
              className={
                idx % 2 === 1 && idx < script.segments.length - 1
                  ? 'tt-podcast-line-serif'
                  : undefined
              }
              lang={line.language}
            >
              {line.spokenText}
            </p>
          </button>
        ))}
      </div>

      <p className="tt-podcast-sample-note">
        {m['tubitle.showcase.podcastSampleNote']()}
      </p>
    </div>
  );
}
