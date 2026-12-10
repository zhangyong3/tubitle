import { createFileRoute } from '@tanstack/react-router';
import { handleSubtitleAi } from '@/server/subtitle-ai/api';

export const Route = createFileRoute('/api/extension/subtitle-ai')({
  server: {
    handlers: {
      GET: ({ request }) => handleSubtitleAi(request),
      POST: ({ request }) => handleSubtitleAi(request),
    },
  },
});
