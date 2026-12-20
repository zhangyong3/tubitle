import { m } from '@/paraglide/messages.js';

type PartnerItem = {
  id: string;
  name: string;
  role: () => string;
  href: string;
  logo: string;
  darkInvert?: boolean;
};

const PARTNERS: PartnerItem[] = [
  {
    id: 'gemini',
    name: 'Google Gemini',
    role: () => m['tubitle.poweredBy.role.gemini'](),
    href: 'https://ai.google.dev/',
    logo: '/images/partners/gemini.svg',
  },
  {
    id: 'deepseek',
    name: 'DeepSeek',
    role: () => m['tubitle.poweredBy.role.deepseek'](),
    href: 'https://www.deepseek.com/',
    logo: '/images/partners/deepseek.ico',
  },
  {
    id: 'deepgram',
    name: 'Deepgram',
    role: () => m['tubitle.poweredBy.role.deepgram'](),
    href: 'https://deepgram.com/',
    logo: '/images/partners/deepgram.svg',
  },
  {
    id: 'azure',
    name: 'Azure Speech',
    role: () => m['tubitle.poweredBy.role.azure'](),
    href: 'https://azure.microsoft.com/products/ai-services/ai-speech',
    logo: '/images/partners/azure.svg',
  },
  {
    id: 'gcloud',
    name: 'Google Cloud',
    role: () => m['tubitle.poweredBy.role.gcloud'](),
    href: 'https://cloud.google.com/text-to-speech',
    logo: '/images/partners/gcloud.svg',
  },
  {
    id: 'cloudflare',
    name: 'Cloudflare',
    role: () => m['tubitle.poweredBy.role.cloudflare'](),
    href: 'https://www.cloudflare.com/',
    logo: '/images/partners/cloudflare.png',
  },
  {
    id: 'dictionary',
    name: 'FreeDictionaryAPI',
    role: () => m['tubitle.poweredBy.role.dictionary'](),
    href: 'https://freedictionaryapi.com/',
    logo: '/images/partners/dictionary.png',
    darkInvert: true,
  },
  {
    id: 'waffo',
    name: 'Waffo',
    role: () => m['tubitle.poweredBy.role.waffo'](),
    href: 'https://www.waffo.com/',
    logo: '/images/partners/waffo.png',
  },
];

export function PoweredBy() {
  return (
    <section
      className="border-border/70 border-t py-10"
      aria-label={m['tubitle.poweredBy.label']()}
    >
      <div className="tt-container flex flex-col gap-5 md:flex-row md:items-center md:gap-8">
        <p className="text-muted-foreground shrink-0 text-xs font-semibold tracking-[0.14em] uppercase md:w-28">
          {m['tubitle.poweredBy.label']()}
        </p>
        <div className="flex flex-wrap items-center gap-3">
          {PARTNERS.map((partner) => (
            <a
              key={partner.id}
              href={partner.href}
              target="_blank"
              rel="noopener noreferrer"
              className="group border-border bg-card/80 hover:border-foreground/25 hover:bg-card inline-flex items-center gap-3 rounded-lg border px-3.5 py-2 transition-colors"
            >
              <span className="bg-muted/60 border-border/60 flex size-8 shrink-0 items-center justify-center rounded-md border p-1.5">
                <img
                  src={partner.logo}
                  alt={partner.name}
                  width={20}
                  height={20}
                  loading="lazy"
                  decoding="async"
                  className={
                    partner.darkInvert
                      ? 'size-5 object-contain dark:invert'
                      : 'size-5 object-contain'
                  }
                />
              </span>
              <span className="flex flex-col leading-tight">
                <span className="text-muted-foreground text-[10px] font-medium tracking-wider uppercase">
                  {partner.role()}
                </span>
                <span className="text-foreground text-sm font-semibold tracking-tight">
                  {partner.name}
                </span>
              </span>
            </a>
          ))}
        </div>
      </div>
    </section>
  );
}
