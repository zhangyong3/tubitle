import { createFileRoute } from '@tanstack/react-router';
import { runAdminRoute } from '@/server/admin/execute';

export const Route = createFileRoute('/api/admin/health/group')({
  server: {
    handlers: {
      GET: (context) => runAdminRoute('health_group_get', context),
      PATCH: (context) => runAdminRoute('health_group_update', context),
    },
  },
});
