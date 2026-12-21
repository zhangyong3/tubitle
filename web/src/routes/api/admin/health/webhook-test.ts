import { createFileRoute } from '@tanstack/react-router';
import { runAdminRoute } from '@/server/admin/execute';

export const Route = createFileRoute('/api/admin/health/webhook-test')({
  server: {
    handlers: {
      POST: (context) => runAdminRoute('health_webhook_test', context),
    },
  },
});
