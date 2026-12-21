import { createFileRoute } from '@tanstack/react-router';
import { runAdminRoute } from '@/server/admin/execute';

export const Route = createFileRoute('/api/admin/health')({
  server: {
    handlers: {
      GET: (context) => runAdminRoute('health_report', context),
    },
  },
});
