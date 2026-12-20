import { ArrowDown, Captions, Check, Mic, ScanText, Search } from 'lucide-react';

import { m } from '@/paraglide/messages.js';
import { ChromeInstallButton } from '@/components/chrome-install-button';

export function Hero() {
  return (
    <section className="tt-container tt-home-hero">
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
      <figure className="tt-hero-product">
        <div className="tt-product-bar">
          <span className="tt-preview-dots">
            <i />
            <i />
            <i />
          </span>
          <span>
            youtube.com <span className="tt-url-divider">/</span>{' '}
            {m['tubitle.showcase.workspace']()}
          </span>
          <Captions size={16} aria-hidden="true" />
        </div>
        <img
          src="/images/product/workspace-bbc-earth.webp"
          srcSet="/images/product/workspace-bbc-earth-960.webp 960w, /images/product/workspace-bbc-earth.webp 1765w"
          sizes="(max-width: 640px) calc(100vw - 40px), (max-width: 1216px) calc(100vw - 64px), 1040px"
          alt={m['tubitle.showcase.workspaceAlt']()}
          width="1765"
          height="710"
          fetchPriority="high"
        />
        <figcaption>
          <span>
            <span className="tt-live-dot" />
            {m['tubitle.showcase.real']()}
          </span>
          <span>{m['tubitle.showcase.heroCaption']()}</span>
        </figcaption>
      </figure>
      <div className="tt-capability-strip">
        {[
          { text: m['tubitle.showcase.tagVoice'](), icon: Mic },
          { text: m['tubitle.showcase.tag1'](), icon: Captions },
          { text: m['tubitle.showcase.tag3'](), icon: ScanText },
          { text: m['tubitle.showcase.tag2'](), icon: Search },
        ].map(({ text, icon: Icon }) => (
          <span key={text}>
            <span className="tt-capability-icon" aria-hidden="true">
              <Icon size={16} strokeWidth={1.8} />
            </span>
            <span>{text}</span>
          </span>
        ))}
      </div>
    </section>
  );
}
