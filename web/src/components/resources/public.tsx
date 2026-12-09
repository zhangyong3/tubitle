import type { ReactNode } from 'react';
import { ArrowRight, ExternalLink, Play } from 'lucide-react';

import { tDynamic } from '@/core/i18n/dynamic';
import { Link } from '@/core/i18n/navigation';
import {
  ACCENTS,
  LEVELS,
  RESOURCE_HOME,
  SKILLS,
  TOPICS,
  youtubeResourceUrl,
  type PublicResource,
  type ResourceSearch,
} from '@/lib/resources';
import { m } from '@/paraglide/messages.js';
import { getLocale, localizeHref } from '@/paraglide/runtime.js';
import { Footer } from '@/blocks/footer';
import { Header } from '@/blocks/header';
import { ChromeInstallButton } from '@/components/chrome-install-button';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

const textLink =
  'inline-flex min-h-10 items-center gap-2 font-medium text-primary underline-offset-4 hover:underline';
export const resourceSelect =
  'border-input bg-background focus-visible:ring-ring min-h-10 w-full rounded-md border px-3 text-sm focus-visible:ring-2 focus-visible:outline-none';

export function tagLabel(value: string) {
  return LEVELS.some((level) => level === value)
    ? value
    : tDynamic(`resources.${value}`);
}

export function resourceCopy(row: PublicResource) {
  return {
    description: (getLocale() === 'zh' && row.descriptionZh) || row.description,
    practice: (getLocale() === 'zh' && row.practiceZh) || row.practice,
  };
}

export function ResourceLayout({ children }: { children: ReactNode }) {
  return (
    <div className="bg-background text-foreground flex min-h-screen flex-col">
      <Header />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-10 sm:px-8 sm:py-16">
        {children}
        <section className="bg-muted mt-16 flex flex-col items-start gap-5 rounded-2xl p-6 sm:flex-row sm:items-center sm:justify-between sm:p-8">
          <div>
            <h2 className="font-serif text-2xl">
              {m['resources.extension_title']()}
            </h2>
            <p className="text-muted-foreground mt-2 max-w-xl">
              {m['resources.extension_description']()}
            </p>
          </div>
          <ChromeInstallButton />
        </section>
      </main>
      <Footer />
    </div>
  );
}

export type Crumb = { title: string; path: string };

export function ResourceBreadcrumbs({ items }: { items: Crumb[] }) {
  return (
    <nav
      aria-label={m['resources.breadcrumb']()}
      className="text-muted-foreground mb-6 text-sm"
    >
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1">
        {items.map((item, index) => (
          <li key={item.path} className="flex items-center gap-2">
            {index > 0 && <span aria-hidden="true">/</span>}
            {index === items.length - 1 ? (
              <span aria-current="page">{item.title}</span>
            ) : (
              <Link
                href={item.path}
                className="underline-offset-4 hover:underline"
              >
                {item.title}
              </Link>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function ResourceFilters({
  path,
  search,
}: {
  path: string;
  search: ResourceSearch;
}) {
  const selectFields = [
    ['level', m['resources.level'](), LEVELS],
    ['topic', m['resources.topic'](), TOPICS],
    ['accent', m['resources.accent'](), ACCENTS],
    ['skill', m['resources.skill'](), SKILLS],
  ] as const;
  return (
    <form
      action={localizeHref(path)}
      method="get"
      className="bg-card my-8 space-y-4 rounded-xl border p-4 sm:p-6"
      role="search"
    >
      <label className="block space-y-1.5 text-sm font-medium">
        <span>{m['resources.search']()}</span>
        <Input
          name="q"
          defaultValue={search.q}
          maxLength={120}
          className="h-10"
          placeholder={m['resources.search_placeholder']()}
        />
      </label>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        {selectFields.map(([name, label, options]) => (
          <label key={name} className="space-y-1.5 text-sm font-medium">
            <span>{label}</span>
            <select
              name={name}
              defaultValue={search[name] ?? ''}
              className={resourceSelect}
            >
              <option value="">{m['resources.any']()}</option>
              {options.map((value) => (
                <option key={value} value={value}>
                  {tagLabel(value)}
                </option>
              ))}
            </select>
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-x-4">
        <Button type="submit" className="h-10">
          {m['resources.apply']()}
        </Button>
        <Link href={path} className={textLink}>
          {m['resources.clear']()}
        </Link>
      </div>
    </form>
  );
}

export function ResourceTags({ row }: { row: PublicResource }) {
  const tags = [
    ...row.levels,
    ...(row.accent ? [row.accent] : []),
    ...row.skills,
    ...row.topics,
  ];
  if (!tags.length) return null;
  return (
    <ul className="flex flex-wrap gap-1.5">
      {tags.map((tag) => (
        <li key={tag}>
          <Badge variant="secondary">{tagLabel(tag)}</Badge>
        </li>
      ))}
    </ul>
  );
}

export function ResourceSource({ row }: { row: PublicResource }) {
  return (
    <p className="text-muted-foreground flex flex-wrap gap-x-3 gap-y-1 text-sm">
      <a
        href={row.sourceUrl}
        className="underline underline-offset-4"
        target="_blank"
        rel="noopener noreferrer"
      >
        {m['resources.source']()}
      </a>
      <span>{m['resources.checked']({ date: row.checkedOn })}</span>
    </p>
  );
}

export function ChannelList({ rows }: { rows: PublicResource[] }) {
  return (
    <ul className="grid gap-x-8 md:grid-cols-2">
      {rows.map((row) => (
        <li key={row.id} className="space-y-2 border-b py-5">
          <h3 className="font-serif text-xl leading-snug sm:text-2xl">
            <Link
              href={`${RESOURCE_HOME}/channels/${row.slug}`}
              className="group hover:text-primary flex items-center justify-between gap-3"
            >
              {row.title}
              <ArrowRight
                className="text-primary size-4 shrink-0"
                aria-hidden="true"
              />
            </Link>
          </h3>
          <p className="text-muted-foreground">
            {resourceCopy(row).description}
          </p>
          <ResourceTags row={row} />
        </li>
      ))}
    </ul>
  );
}

export function VideoList({
  rows,
}: {
  rows: { resource: PublicResource; channel: PublicResource }[];
}) {
  return (
    <ul className="grid gap-x-8 md:grid-cols-2">
      {rows.map(({ resource: row, channel }) => (
        <li key={row.id} className="space-y-3 border-b py-5">
          <Link
            href={`${RESOURCE_HOME}/channels/${channel.slug}`}
            className="text-primary text-sm font-medium underline-offset-4 hover:underline"
          >
            {channel.title}
          </Link>
          <h3 className="font-serif text-xl leading-snug sm:text-2xl">
            {row.title}
          </h3>
          <ResourceTags row={row} />
          <p className="text-muted-foreground">
            {resourceCopy(row).description}
          </p>
          <p>{resourceCopy(row).practice}</p>
          <ResourceSource row={row} />
          <a
            href={youtubeResourceUrl(row)}
            className={textLink}
            target="_blank"
            rel="noopener noreferrer"
          >
            <Play className="size-4" aria-hidden="true" />
            {m['resources.watch']()}
          </a>
        </li>
      ))}
    </ul>
  );
}

export function ResourceChannelPage({
  channel,
  videos,
  related,
  crumbs,
}: {
  channel: PublicResource;
  videos: PublicResource[];
  related: PublicResource[];
  crumbs: Crumb[];
}) {
  const { description, practice } = resourceCopy(channel);
  return (
    <ResourceLayout>
      <ResourceBreadcrumbs items={crumbs} />
      <header className="max-w-3xl space-y-4">
        <h1 className="font-serif text-4xl leading-tight sm:text-5xl">
          {channel.title}
        </h1>
        <p className="text-muted-foreground text-lg leading-relaxed">
          {description}
        </p>
        <ResourceTags row={channel} />
        <ResourceSource row={channel} />
        <a
          href={youtubeResourceUrl(channel)}
          className={textLink}
          target="_blank"
          rel="noopener noreferrer"
        >
          {m['resources.visit_channel']()}
          <ExternalLink className="size-4" aria-hidden="true" />
        </a>
      </header>
      <section className="mt-8 max-w-3xl border-t pt-6">
        <h2 className="font-serif text-2xl">{m['resources.practice']()}</h2>
        <p className="mt-3 leading-relaxed whitespace-pre-line">{practice}</p>
        <p className="text-muted-foreground mt-3 text-sm">
          {m['resources.level_note']()}
        </p>
      </section>
      {videos.length > 0 && (
        <section className="mt-10">
          <h2 className="font-serif text-3xl">
            {m['resources.featured_videos']()}
          </h2>
          <VideoList rows={videos.map((resource) => ({ resource, channel }))} />
        </section>
      )}
      {related.length > 0 && (
        <section className="mt-10">
          <h2 className="font-serif text-3xl">{m['resources.related']()}</h2>
          <ChannelList rows={related} />
        </section>
      )}
    </ResourceLayout>
  );
}

export function ResourceBrowsePage({
  data,
}: {
  data: {
    title: string;
    description: string;
    path: string;
    crumbs: Crumb[];
    search: ResourceSearch;
    channels: PublicResource[];
    videos: { resource: PublicResource; channel: PublicResource }[];
    populated: boolean;
  };
}) {
  return (
    <ResourceLayout>
      <ResourceBreadcrumbs items={data.crumbs} />
      <header className="max-w-3xl">
        <h1 className="font-serif text-4xl leading-tight sm:text-5xl">
          {data.title}
        </h1>
        <p className="text-muted-foreground mt-4 text-lg leading-relaxed">
          {data.description}
        </p>
      </header>
      <nav
        className="mt-4 flex flex-wrap gap-x-6"
        aria-label={m['resources.nav']()}
      >
        <Link
          href={`${RESOURCE_HOME}/channels`}
          aria-current={data.path.endsWith('/channels') ? 'page' : undefined}
          className={textLink}
        >
          {m['resources.all_channels']()}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
        <Link
          href={`${RESOURCE_HOME}/videos`}
          aria-current={data.path.endsWith('/videos') ? 'page' : undefined}
          className={textLink}
        >
          {m['resources.all_videos']()}
          <ArrowRight className="size-4" aria-hidden="true" />
        </Link>
      </nav>
      <ResourceFilters
        key={JSON.stringify(data.search)}
        path={data.path}
        search={data.search}
      />
      <p className="text-muted-foreground text-sm">
        {m['resources.level_note']()}
      </p>
      {data.channels.length > 0 && (
        <section className="mt-8">
          <h2 className="font-serif text-3xl">
            {data.path === RESOURCE_HOME &&
            !Object.values(data.search).some(Boolean)
              ? m['resources.featured_channels']()
              : m['resources.channels']()}
          </h2>
          <ChannelList rows={data.channels} />
        </section>
      )}
      {data.videos.length > 0 && (
        <section className="mt-8">
          <h2 className="font-serif text-3xl">
            {m['resources.featured_videos']()}
          </h2>
          <VideoList rows={data.videos} />
        </section>
      )}
      {data.channels.length === 0 && data.videos.length === 0 && (
        <p className="text-muted-foreground my-8 rounded-lg border px-4 py-6">
          {data.populated
            ? m['resources.empty']()
            : m['resources.empty_catalog']()}
        </p>
      )}
    </ResourceLayout>
  );
}
