import { ANALYSIS_DAILY_LIMITS } from '@/config/learning-plans';
import { m } from '@/paraglide/messages.js';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';

export function FAQ() {
  const items = [
    { q: m['tubitle.faq.4.q'](), a: m['tubitle.faq.4.a']() },
    { q: m['tubitle.faq.5.q'](), a: m['tubitle.faq.5.a']() },
    { q: m['tubitle.faq.9.q'](), a: m['tubitle.faq.9.a']() },
    { q: m['tubitle.faq.1.q'](), a: m['tubitle.faq.1.a']() },
    { q: m['tubitle.faq.2.q'](), a: m['tubitle.faq.2.a']() },
    { q: m['tubitle.faq.6.q'](), a: m['tubitle.faq.6.a']() },
    {
      q: m['tubitle.faq.7.q'](),
      a: m['tubitle.faq.7.a']({
        free: ANALYSIS_DAILY_LIMITS.free,
        pro: ANALYSIS_DAILY_LIMITS.pro,
      }),
    },
    { q: m['tubitle.faq.8.q'](), a: m['tubitle.faq.8.a']() },
    { q: m['tubitle.faq.3.q'](), a: m['tubitle.faq.3.a']() },
  ];
  return (
    <section className="tt-section tt-container tt-faq">
      <div>
        <p className="tt-eyebrow">FAQ</p>
        <h2>{m['tubitle.faq.title']()}</h2>
      </div>
      <Accordion>
        {items.map((item, i) => (
          <AccordionItem key={i} value={String(i)}>
            <AccordionTrigger className="py-5 text-left text-base">
              {item.q}
            </AccordionTrigger>
            <AccordionContent
              keepMounted
              className="text-muted-foreground pb-5 leading-relaxed"
            >
              {item.a}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}
