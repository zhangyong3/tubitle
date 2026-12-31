import { useEffect, useRef, useState } from 'react';
import { ArrowDown, Check, Pause, Play } from 'lucide-react';

import { getLocale } from '@/paraglide/runtime.js';
import { m } from '@/paraglide/messages.js';
import { ChromeInstallButton } from '@/components/chrome-install-button';

export function Hero() {
  const locale = getLocale();
  const language = locale === 'en' ? 'ko' : locale.toLowerCase();

  return (
    <section className="tt-container tt-home-hero tt-home-intro">
      <div className="tt-home-hero-top">
        <p className="tt-eyebrow tt-eyebrow-pill">
          <span className="tt-dot" aria-hidden="true" />
          {m['tubitle.hero.eyebrow']()}
        </p>
        <h1>{m['tubitle.hero.title']()}</h1>
        <p className="tt-lead">{m['tubitle.hero.subtitle']()}</p>
        <div className="tt-home-hero-actions">
          <ChromeInstallButton />
          <a href="#product-tour" className="tt-button tt-button-secondary">
            {m['tubitle.showcase.explore']()}
            <ArrowDown size={16} aria-hidden="true" />
          </a>
        </div>
        <p className="tt-fine">
          <Check size={14} aria-hidden="true" />
          {m['tubitle.showcase.browser']()}
        </p>
      </div>
      <HomeDemo key={language} language={language} />
    </section>
  );
}

function HomeDemo({ language }: { language: string }) {
  const demo = `/images/product/home-demo-${language}`;
  const ref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);

  const paused = useRef(false);

  useEffect(() => {
    const video = ref.current!;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let visible = false;
    paused.current = motion.matches;

    function syncPlayback() {
      if (visible && !paused.current && !document.hidden) {
        void video.play().catch(() => setPlaying(false));
      } else {
        video.pause();
      }
    }

    function onMotionChange() {
      paused.current = motion.matches;
      syncPlayback();
    }
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      syncPlayback();
    });
    observer.observe(video);
    motion.addEventListener('change', onMotionChange);
    document.addEventListener('visibilitychange', syncPlayback);
    return () => {
      observer.disconnect();
      motion.removeEventListener('change', onMotionChange);
      document.removeEventListener('visibilitychange', syncPlayback);
    };
  }, []);

  const Icon = playing ? Pause : Play;
  return (
    <figure className="tt-hero-product relative bg-white">
      <video
        ref={ref}
        className="block h-auto w-full"
        width="1600"
        height="800"
        muted
        playsInline
        loop
        preload="none"
        poster={`${demo}.jpg`}
        src={`${demo}.mp4`}
        aria-label={m['tubitle.hero.subtitle']()}
        onPlaying={() => setPlaying(true)}
        onPause={() => setPlaying(false)}
      />
      <button
        type="button"
        onClick={() => {
          const video = ref.current!;
          paused.current = !video.paused;
          if (paused.current) video.pause();
          else void video.play().catch(() => setPlaying(false));
        }}
        className="absolute inset-0 cursor-pointer focus-visible:ring-4 focus-visible:ring-inset focus-visible:ring-primary"
        aria-label={playing ? m['tubitle.library.pause']() : m['tubitle.library.play']()}
      >
        <span className="absolute top-[4%] right-[39%] grid size-7 place-items-center rounded-full bg-black/60 text-white sm:size-9">
          <Icon size={16} fill="currentColor" aria-hidden="true" />
        </span>
      </button>
    </figure>
  );
}
