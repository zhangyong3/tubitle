import { Link } from '@/core/i18n/navigation';
import {
  ANALYSIS_DAILY_LIMITS,
  LEARNING_FREE_LIMITS,
  MEMBERSHIP_CREDIT_COSTS,
  MONTHLY_MEMBERSHIP_CREDITS,
} from '@/config/learning-plans';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';

export type FaqEntry = {
  q: string;
  a: string;
  terms?: boolean;
};

export function getBillingFaqItems(locale: string): FaqEntry[] {
  const opts = { locale: locale as any };
  const format = new Intl.NumberFormat(locale);
  const sentencesPerCycle = Math.floor(
    MONTHLY_MEMBERSHIP_CREDITS.pro / MEMBERSHIP_CREDIT_COSTS.analysis
  );
  return [
    {
      q: m['tubitle.faq.7.q']({}, opts),
      a: m['tubitle.faq.7.a'](
        {
          free: MONTHLY_MEMBERSHIP_CREDITS.free,
          pro: MONTHLY_MEMBERSHIP_CREDITS.pro,
          analysis: MEMBERSHIP_CREDIT_COSTS.analysis,
          pdf: MEMBERSHIP_CREDIT_COSTS.pdf,
          podcast: MEMBERSHIP_CREDIT_COSTS.podcast,
          dailyLibrary: LEARNING_FREE_LIMITS.daily,
          dailyAnalysis: ANALYSIS_DAILY_LIMITS.free,
        },
        opts
      ),
    },
    {
      q: m['tubitle.faq.voice.q']({}, opts),
      a: m['tubitle.faq.voice.a']({}, opts),
    },
    {
      q: m['tubitle.faq.analysisBudget.q'](
        { credits: format.format(MONTHLY_MEMBERSHIP_CREDITS.pro) },
        opts
      ),
      a: m['tubitle.faq.analysisBudget.a'](
        {
          credits: format.format(MONTHLY_MEMBERSHIP_CREDITS.pro),
          sentences: format.format(sentencesPerCycle),
          atTen: format.format(Math.floor(sentencesPerCycle / 10)),
          atThirty: format.format(Math.floor(sentencesPerCycle / 30)),
        },
        opts
      ),
    },
    {
      q: m['tubitle.faq.subtitle.q']({}, opts),
      a: m['tubitle.faq.subtitle.a']({}, opts),
    },
    {
      q: m['tubitle.faq.payment.q']({}, opts),
      a: m['tubitle.faq.payment.a']({}, opts),
    },
    {
      q: m['tubitle.faq.cancel.q']({}, opts),
      a: m['tubitle.faq.cancel.a']({}, opts),
    },
    {
      q: m['tubitle.faq.refund.q']({}, opts),
      a: m['tubitle.faq.refund.a']({}, opts),
      terms: true,
    },
  ];
}

export function getHomeFaqItems(locale: string): FaqEntry[] {
  const opts = { locale: locale as any };
  const billingItems = getBillingFaqItems(locale);
  const creditQuestion = billingItems[0];
  const voiceQuestion = billingItems[1];
  return [
    { q: m['tubitle.faq.4.q']({}, opts), a: m['tubitle.faq.4.a']({}, opts) },
    voiceQuestion,
    { q: m['tubitle.faq.5.q']({}, opts), a: m['tubitle.faq.5.a']({}, opts) },
    { q: m['tubitle.faq.9.q']({}, opts), a: m['tubitle.faq.9.a']({}, opts) },
    { q: m['tubitle.faq.1.q']({}, opts), a: m['tubitle.faq.1.a']({}, opts) },
    { q: m['tubitle.faq.2.q']({}, opts), a: m['tubitle.faq.2.a']({}, opts) },
    { q: m['tubitle.faq.6.q']({}, opts), a: m['tubitle.faq.6.a']({}, opts) },
    creditQuestion,
    {
      q: m['tubitle.faq.subtitle.q']({}, opts),
      a: m['tubitle.faq.subtitle.a']({}, opts),
    },
    { q: m['tubitle.faq.8.q']({}, opts), a: m['tubitle.faq.8.a']({}, opts) },
  ];
}

export function FAQ({ billingOnly = false }: { billingOnly?: boolean }) {
  const locale = getLocale();
  const items = billingOnly
    ? getBillingFaqItems(locale)
    : getHomeFaqItems(locale);
  return (
    <section className="tt-section tt-container tt-faq" id="faq">
      <div>
        <p className="tt-eyebrow">FAQ</p>
        <h2>
          {billingOnly
            ? m['tubitle.faq.billingTitle']()
            : m['tubitle.faq.title']()}
        </h2>
      </div>
      <Accordion>
        {items.map((item) => (
          <AccordionItem key={item.q} value={item.q}>
            <AccordionTrigger className="py-5 text-left text-base">
              {item.q}
            </AccordionTrigger>
            <AccordionContent
              keepMounted
              className="text-muted-foreground pb-5 leading-relaxed"
            >
              <p>{item.a}</p>
              {'terms' in item && (
                <Link href="/terms-of-service" className="tt-text-link mt-2">
                  {m['tubitle.faq.refund.link']()}
                </Link>
              )}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}
