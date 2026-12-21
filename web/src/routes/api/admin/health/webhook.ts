import { createFileRoute } from '@tanstack/react-router';
import { runAdminRoute } from '@/server/admin/execute';

export const Route = createFileRoute('/api/admin/health/webhook')({
  server: {
    handlers: {
      POST: (context) => runAdminRoute('health_webhook_save', context),
    },
  },
});
