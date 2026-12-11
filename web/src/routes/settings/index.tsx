import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/settings/')({
  beforeLoad: ({ location }) => {
    throw redirect({
      to: '/learning-library',
      search: true,
      hash: location.hash,
      replace: true,
    });
  },
});
