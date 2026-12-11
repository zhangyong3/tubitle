import { createFileRoute, Outlet } from '@tanstack/react-router';

import { AccountLayout } from '@/components/account-layout';

export const Route = createFileRoute('/settings')({
  component: () => (
    <AccountLayout>
      <Outlet />
    </AccountLayout>
  ),
});
