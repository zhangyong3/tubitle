import { createFileRoute } from '@tanstack/react-router';
import { runAdminRoute } from '@/server/admin/execute';

export const Route = createFileRoute('/api/admin/invite-codes/beta')({
  server: {
    handlers: {
      POST: (context) => runAdminRoute('beta_codes_create', context),
    },
  },
});
