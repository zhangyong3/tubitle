import { createFileRoute } from '@tanstack/react-router';

import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { LearningPractice } from '@/blocks/learning-practice';

export const Route = createFileRoute('/settings/practice')({
  loader: () => ({
    title: m['tubitle.practice.title']({}, { locale: getLocale() }),
  }),
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData?.title },
      { name: 'robots', content: 'noindex' },
    ],
  }),
  component: LearningPractice,
});
