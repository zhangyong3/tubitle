import { m } from '@/paraglide/messages.js';
import { ChromeInstallButton } from '@/components/chrome-install-button';

export function CTA() {
  return (
    <section className="tt-container tt-final-cta">
      <p className="tt-eyebrow">{m['tubitle.cta.eyebrow']()}</p>
      <h2>{m['landing.cta.headline']()}</h2>
      <p>{m['landing.cta.subheadline']()}</p>
      <ChromeInstallButton />
      <span className="tt-final-mark" aria-hidden="true">
        ▶
        <i>
          {m['tubitle.cta.mark1']()}
          <br />
          {m['tubitle.cta.mark2']()}
        </i>
      </span>
    </section>
  );
}
