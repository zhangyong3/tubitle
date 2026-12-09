import { createFileRoute } from '@tanstack/react-router';
import { handleResourceAdmin } from '@/server/resources/admin';

export const Route = createFileRoute('/api/admin/resources/')({
  server: {
    handlers: {
      GET: ({ request }) => handleResourceAdmin(request),
      POST: ({ request }) => handleResourceAdmin(request),
      PUT: ({ request }) => handleResourceAdmin(request),
      DELETE: ({ request }) => handleResourceAdmin(request),
    },
  },
});
