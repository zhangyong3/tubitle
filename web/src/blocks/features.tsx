import { Bookmark, Captions, RotateCcw } from 'lucide-react';

import { Link } from '@/core/i18n/navigation';
import { m } from '@/paraglide/messages.js';

export function Features() {
  const steps = [
    {
      icon: Captions,
      title: m['tubitle.flow.1.title'](),
      text: m['tubitle.flow.1.description'](),
      href: '/youtube-bilingual-subtitles' as const,
      linkLabel: m['tubitle.flow.link1'](),
    },
    {
      icon: Bookmark,
      title: m['tubitle.flow.2.title'](),
      text: m['tubitle.flow.2.description'](),
      href: '/youtube-ai-speaking' as const,
      linkLabel: m['tubitle.flow.link2'](),
    },
    {
      icon: RotateCcw,
      title: m['tubitle.flow.3.title'](),
      text: m['tubitle.flow.3.description'](),
      href: '/learn-english-with-youtube' as const,
      linkLabel: m['tubitle.flow.link3'](),
    },
  ];
  return (
    <>
      <section id="features" className="tt-section tt-container">
        <p className="tt-eyebrow">{m['tubitle.flow.eyebrow']()}</p>
        <h2>{m['tubitle.flow.title']()}</h2>
        <div className="tt-steps">
          {steps.map((step, i) => (
            <article key={step.title} className="flex flex-col">
              <div className="tt-step-index">
                <step.icon size={22} />
                <span>0{i + 1}</span>
              </div>
              <h3>{step.title}</h3>
              <p>{step.text}</p>
              <Link
                href={step.href}
                className="text-primary mt-4 inline-flex items-center text-sm font-medium hover:underline"
              >
                {step.linkLabel}
              </Link>
            </article>
          ))}
        </div>
      </section>
    </>
  );
}
