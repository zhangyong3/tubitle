import { Captions, Check, History, ScanText, Search } from 'lucide-react';

import { m } from '@/paraglide/messages.js';
import { ChromeInstallButton } from '@/components/chrome-install-button';

export function Hero() {
  return (
    <section className="tt-container tt-home-hero">
      <div className="tt-home-hero-top">
        <div>
          <p className="tt-eyebrow">
            <span className="tt-dot" />
            {m['tubitle.hero.eyebrow']()}
          </p>
          <h1>{m['tubitle.hero.title']()}</h1>
          <p className="tt-lead">{m['tubitle.hero.subtitle']()}</p>
        </div>
        <div className="tt-home-intro">
          <p className="tt-lead">{m['tubitle.hero.description']()}</p>
          <ChromeInstallButton />
          <p className="tt-fine">
            <Check size={14} />
            {m['tubitle.showcase.browser']()}
          </p>
        </div>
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
          <Captions size={16} />
        </div>
        <img
          src="/images/product/workspace-bbc-earth.webp"
          srcSet="/images/product/workspace-bbc-earth-960.webp 960w, /images/product/workspace-bbc-earth.webp 1765w"
          sizes="(max-width: 640px) calc(100vw - 40px), (max-width: 1216px) calc(100vw - 64px), 1152px"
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
          { text: m['tubitle.showcase.tag1'](), icon: Captions },
          { text: m['tubitle.showcase.tag2'](), icon: Search },
          { text: m['tubitle.showcase.tag3'](), icon: ScanText },
          { text: m['tubitle.showcase.tag4'](), icon: History },
        ].map(({ text, icon: Icon }, i) => (
          <span key={text}>
            <small>0{i + 1}</small>
            <Icon size={20} strokeWidth={1.6} aria-hidden="true" />
            {text}
          </span>
        ))}
      </div>
    </section>
  );
}
