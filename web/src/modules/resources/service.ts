import { and, asc, eq, ne, sql } from 'drizzle-orm';

import { db } from '@/core/db';
import { envConfigs } from '@/config';
import { learningResource as table } from '@/config/db/resources.sqlite';
import {
  matchesResource,
  type AdminResource,
  type PublicResource,
  type ResourceInput,
  type ResourceSearch,
} from '@/lib/resources';

function supported() {
  return ['d1', 'sqlite', 'turso'].includes(envConfigs.database_provider);
}

async function orderedResources(publicOnly: boolean): Promise<AdminResource[]> {
  return db()
    .select()
    .from(table)
    .where(publicOnly ? eq(table.status, 'published') : undefined)
    .orderBy(asc(table.sort), asc(table.title), asc(table.id));
}

function publicRecord(row: AdminResource): PublicResource | undefined {
  const { status, reviewedAt, reviewedBy, version, ...resource } = row;
  if (status !== 'published' || !resource.sourceUrl || !resource.checkedOn)
    return;
  return {
    ...resource,
    sourceUrl: resource.sourceUrl,
    checkedOn: resource.checkedOn,
  };
}

export async function listPublicResources() {
  if (!supported())
    return { channels: [], videos: [] } as {
      channels: PublicResource[];
      videos: PublicResource[];
    };
  const rows = (await orderedResources(true)).flatMap(
    (row) => publicRecord(row) ?? []
  );
  const channels = rows.filter((row) => row.kind === 'channel');
  const channelIds = new Set(channels.map((row) => row.id));
  const videos = rows.filter(
    (row) => row.channelId && channelIds.has(row.channelId)
  );
  return { channels, videos };
}

export async function browseResources(
  search: ResourceSearch,
  page: 'home' | 'channels' | 'videos'
) {
  const { channels, videos } = await listPublicResources();
  const byId = new Map(channels.map((channel) => [channel.id, channel]));
  const filtered = Object.values(search).some(Boolean);
  const show = (row: PublicResource) =>
    filtered
      ? matchesResource(row, search, byId.get(row.channelId ?? '')?.title)
      : page !== 'home' || row.featured;

  const selectedChannels = page === 'videos' ? [] : channels.filter(show);
  const selectedVideos = page === 'channels' ? [] : videos.filter(show);
  const homePreview = page === 'home' && !filtered;
  return {
    channels: homePreview ? selectedChannels.slice(0, 6) : selectedChannels,
    videos: (homePreview ? selectedVideos.slice(0, 6) : selectedVideos).map(
      (video) => ({
        resource: video,
        channel: byId.get(video.channelId!)!,
      })
    ),
    populated:
      page === 'home'
        ? channels.length > 0
        : page === 'channels'
          ? channels.length > 0
          : videos.length > 0,
  };
}

export async function findPublicChannel(slug: string) {
  const { channels, videos } = await listPublicResources();
  const channel = channels.find((row) => row.slug === slug);
  if (!channel) return null;
  const related = channels
    .filter((row) => row.id !== channel.id)
    .map((row) => ({
      row,
      score:
        row.topics.filter((topic) => channel.topics.includes(topic)).length *
          2 +
        row.skills.filter((skill) => channel.skills.includes(skill)).length,
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, 3)
    .map(({ row }) => row);
  return {
    channel,
    videos: videos.filter((row) => row.channelId === channel.id),
    related,
  };
}

export function listAdminResources() {
  return orderedResources(false);
}

export async function getAdminResource(
  id: string
): Promise<AdminResource | undefined> {
  const [row] = await db()
    .select()
    .from(table)
    .where(eq(table.id, id))
    .limit(1);
  return row;
}

export async function createDraft(input: ResourceInput) {
  const [row] = await db()
    .insert(table)
    .values({ ...input, status: 'draft' })
    .onConflictDoNothing()
    .returning();
  return row;
}

export async function updateResource(
  input: ResourceInput,
  previous: AdminResource,
  status: 'draft' | 'published',
  reviewer: string
) {
  const { id, slug, kind, ...editable } = input;
  const [row] = await db()
    .update(table)
    .set({
      ...editable,
      status,
      reviewedBy: status === 'published' ? reviewer : null,
      reviewedAt: status === 'published' ? new Date().toISOString() : null,
      version: previous.version + 1,
    })
    .where(and(eq(table.id, id), eq(table.version, previous.version)))
    .returning();
  return row;
}

export async function retireResource(id: string, version: number) {
  const [row] = await db()
    .update(table)
    .set({ status: 'retired', version: version + 1 })
    .where(
      and(
        eq(table.id, id),
        eq(table.version, version),
        ne(table.status, 'retired')
      )
    )
    .returning({ id: table.id });
  return row;
}

export async function importResourceDrafts(
  items: ResourceInput[],
  updateDrafts: boolean
) {
  const unique = new Map(items.map((item) => [item.id, item]));
  const sorted = [...unique.values()].sort((a, b) =>
    a.kind.localeCompare(b.kind)
  );
  const q = db();
  const statements = sorted.map((input) => {
    const insert = q.insert(table).values({ ...input, status: 'draft' });
    if (!updateDrafts)
      return insert
        .onConflictDoNothing({ target: table.id })
        .returning({ id: table.id });
    const { id, kind, slug, ...editable } = input;
    return insert
      .onConflictDoUpdate({
        target: table.id,
        set: { ...editable, version: sql`${table.version} + 1` },
        setWhere: eq(table.status, 'draft'),
      })
      .returning({ id: table.id });
  });
  // D1 and libsql both execute the batch atomically and return one result per statement.
  const results: { id: string }[][] = await q.batch(statements);
  const written = results.filter((rows) => rows.length > 0).length;
  return { written, skipped: items.length - written };
}
