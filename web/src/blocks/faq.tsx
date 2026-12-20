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

export function FAQ({ billingOnly = false }: { billingOnly?: boolean }) {
  const format = new Intl.NumberFormat(getLocale());
  const sentencesPerCycle = Math.floor(
    MONTHLY_MEMBERSHIP_CREDITS.pro / MEMBERSHIP_CREDIT_COSTS.analysis
  );
  const creditQuestion = {
    q: m['tubitle.faq.7.q'](),
    a: m['tubitle.faq.7.a']({
      free: MONTHLY_MEMBERSHIP_CREDITS.free,
      pro: MONTHLY_MEMBERSHIP_CREDITS.pro,
      analysis: MEMBERSHIP_CREDIT_COSTS.analysis,
      pdf: MEMBERSHIP_CREDIT_COSTS.pdf,
      podcast: MEMBERSHIP_CREDIT_COSTS.podcast,
      dailyLibrary: LEARNING_FREE_LIMITS.daily,
      dailyAnalysis: ANALYSIS_DAILY_LIMITS.free,
    }),
  };
  const voiceQuestion = {
    q: m['tubitle.faq.voice.q'](),
    a: m['tubitle.faq.voice.a'](),
  };
  const items = billingOnly
    ? [
        creditQuestion,
        voiceQuestion,
        {
          q: m['tubitle.faq.analysisBudget.q']({
            credits: format.format(MONTHLY_MEMBERSHIP_CREDITS.pro),
          }),
          a: m['tubitle.faq.analysisBudget.a']({
            credits: format.format(MONTHLY_MEMBERSHIP_CREDITS.pro),
            sentences: format.format(sentencesPerCycle),
            atTen: format.format(Math.floor(sentencesPerCycle / 10)),
            atThirty: format.format(Math.floor(sentencesPerCycle / 30)),
          }),
        },
        { q: m['tubitle.faq.subtitle.q'](), a: m['tubitle.faq.subtitle.a']() },
        { q: m['tubitle.faq.payment.q'](), a: m['tubitle.faq.payment.a']() },
        { q: m['tubitle.faq.cancel.q'](), a: m['tubitle.faq.cancel.a']() },
        {
          q: m['tubitle.faq.refund.q'](),
          a: m['tubitle.faq.refund.a'](),
          terms: true,
        },
      ]
    : [
        { q: m['tubitle.faq.4.q'](), a: m['tubitle.faq.4.a']() },
        voiceQuestion,
        { q: m['tubitle.faq.5.q'](), a: m['tubitle.faq.5.a']() },
        { q: m['tubitle.faq.9.q'](), a: m['tubitle.faq.9.a']() },
        { q: m['tubitle.faq.1.q'](), a: m['tubitle.faq.1.a']() },
        { q: m['tubitle.faq.2.q'](), a: m['tubitle.faq.2.a']() },
        { q: m['tubitle.faq.6.q'](), a: m['tubitle.faq.6.a']() },
        creditQuestion,
        { q: m['tubitle.faq.subtitle.q'](), a: m['tubitle.faq.subtitle.a']() },
        { q: m['tubitle.faq.8.q'](), a: m['tubitle.faq.8.a']() },
      ];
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
