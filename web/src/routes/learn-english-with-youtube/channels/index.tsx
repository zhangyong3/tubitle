import { createFileRoute } from '@tanstack/react-router';

import { resourceSearch } from '@/lib/resources';
import { ResourceBrowsePage } from '@/components/resources/public';
import { loadResourceBrowse, resourceHead } from '@/components/resources/seo';

export const Route = createFileRoute('/learn-english-with-youtube/channels/')({
  validateSearch: (raw: Record<string, unknown>) => resourceSearch(raw),
  loaderDeps: ({ search }) => search,
  loader: ({ deps, location }) =>
    loadResourceBrowse('channels', deps, Boolean(location.searchStr)),
  head: ({ loaderData }) => resourceHead(loaderData),
  component: Page,
});

function Page() {
  return <ResourceBrowsePage data={Route.useLoaderData()} />;
}
