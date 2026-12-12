import { createFileRoute } from '@tanstack/react-router';

import { PodcastLibrary } from '@/blocks/podcast-library';

function PodcastPage() {
  const { episode } = Route.useSearch();
  return <PodcastLibrary key={episode} linkedEpisodeId={episode} />;
}

export const Route = createFileRoute('/settings/podcasts')({
  validateSearch: (search: Record<string, unknown>) => ({
    episode:
      typeof search.episode === 'string' &&
      /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(search.episode)
        ? search.episode
        : undefined,
  }),
  component: PodcastPage,
  head: () => ({ meta: [{ name: 'robots', content: 'noindex' }] }),
});
