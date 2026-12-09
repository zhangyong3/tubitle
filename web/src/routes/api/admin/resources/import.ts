import { createFileRoute } from '@tanstack/react-router';
import { handleResourceAdmin } from '@/server/resources/admin';

export const Route = createFileRoute('/api/admin/resources/import')({
  server: {
    handlers: { POST: ({ request }) => handleResourceAdmin(request, true) },
  },
});
