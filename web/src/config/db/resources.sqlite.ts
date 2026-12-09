import { sql } from 'drizzle-orm';
import {
  check,
  index,
  integer,
  sqliteTable,
  text,
  type AnySQLiteColumn,
} from 'drizzle-orm/sqlite-core';

export const learningResource = sqliteTable(
  'public_learning_resource',
  {
    id: text('id').primaryKey().notNull(),
    kind: text('kind', { enum: ['channel', 'video'] }).notNull(),
    slug: text('slug').notNull().unique(),
    channelId: text('channel_id').references(
      (): AnySQLiteColumn => learningResource.id
    ),
    title: text('title').notNull(),
    description: text('description').notNull(),
    descriptionZh: text('description_zh').notNull(),
    practice: text('practice').notNull(),
    practiceZh: text('practice_zh').notNull(),
    levels: text('levels', { mode: 'json' }).$type<string[]>().notNull(),
    topics: text('topics', { mode: 'json' }).$type<string[]>().notNull(),
    skills: text('skills', { mode: 'json' }).$type<string[]>().notNull(),
    accent: text('accent'),
    sourceUrl: text('source_url'),
    checkedOn: text('checked_on'),
    status: text('status', {
      enum: ['draft', 'published', 'retired'],
    }).notNull(),
    featured: integer('featured', { mode: 'boolean' }).notNull(),
    sort: integer('sort').notNull(),
    reviewedBy: text('reviewed_by'),
    reviewedAt: text('reviewed_at'),
    version: integer('version').notNull().default(1),
  },
  (r) => [
    index('idx_public_resource_listing').on(r.status, r.kind, r.sort),
    index('idx_public_resource_channel').on(r.channelId),
    check(
      'public_resource_kind',
      sql`(${r.kind} = 'channel' and ${r.channelId} is null) or (${r.kind} = 'video' and ${r.channelId} is not null)`
    ),
    check(
      'public_resource_status',
      sql`${r.status} in ('draft', 'published', 'retired')`
    ),
    check(
      'public_resource_review',
      sql`${r.status} != 'published' or (${r.sourceUrl} is not null and ${r.checkedOn} is not null and ${r.reviewedBy} is not null and ${r.reviewedAt} is not null)`
    ),
  ]
);
