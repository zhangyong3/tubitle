import { createFileRoute } from '@tanstack/react-router';
import { runAdminRoute } from '@/server/admin/execute';

export const Route = createFileRoute('/api/admin/users/learning')({
  server: {
    handlers: { GET: (context) => runAdminRoute('users_learning', context) },
  },
});
