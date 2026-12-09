import { createFileRoute, notFound } from '@tanstack/react-router';
import { findResourceChannelFn } from '@/server/resources/catalog';

import { RESOURCE_HOME } from '@/lib/resources';
import { getLocale } from '@/paraglide/runtime.js';
import { ResourceChannelPage } from '@/components/resources/public';
import {
  channelsCrumb,
  homeResourceCrumb,
  resourceChannelLocales,
  resourceHead,
  siteCrumb,
} from '@/components/resources/seo';

export const Route = createFileRoute(
  '/learn-english-with-youtube/channels/$slug'
)({
  loader: async ({ params, location }) => {
    if (params.slug.length > 100) throw notFound();
    const data = await findResourceChannelFn({ data: params.slug });
    if (!data) throw notFound();
    const locale = getLocale();
    const { channel } = data;
    const path = `${RESOURCE_HOME}/channels/${channel.slug}`;
    return {
      ...data,
      path,
      locale,
      filtered: Boolean(location.searchStr),
      title: channel.title,
      description:
        (locale === 'zh' && channel.descriptionZh) || channel.description,
      indexLocales: resourceChannelLocales(channel),
      crumbs: [
        siteCrumb(locale),
        homeResourceCrumb(locale),
        channelsCrumb(locale),
        { path, title: channel.title },
      ],
    };
  },
  head: ({ loaderData }) => resourceHead(loaderData),
  component: Page,
});

function Page() {
  return <ResourceChannelPage {...Route.useLoaderData()} />;
}
