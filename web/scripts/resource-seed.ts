import { readFileSync } from 'node:fs';
import { z } from 'zod';

import {
  isReviewable,
  resourceInput,
  type ResourceInput,
} from '../src/lib/resources';

const seedFile = new URL('../seeds/english-youtube.json', import.meta.url);

export function loadResourceSeed() {
  const rows = z
    .array(resourceInput)
    .parse(JSON.parse(readFileSync(seedFile, 'utf8')));
  const ids = new Set(rows.map((row) => row.id));
  const slugs = new Set(rows.map((row) => row.slug));
  if (ids.size !== rows.length || slugs.size !== rows.length)
    throw new Error('Duplicate ID or slug in seed');
  const channels = new Set(
    rows.filter((row) => row.kind === 'channel').map((row) => row.id)
  );
  for (const row of rows) {
    if (
      !isReviewable(row) ||
      (row.checkedOn && row.checkedOn > new Date().toISOString().slice(0, 10))
    )
      throw new Error(`Missing or invalid editorial evidence for ${row.slug}`);
    if (row.channelId && !channels.has(row.channelId))
      throw new Error(`Missing seed channel for ${row.slug}`);
  }
  return rows;
}

function literal(value: string | number | boolean | string[] | null) {
  if (value === null) return 'NULL';
  if (typeof value === 'number' || typeof value === 'boolean')
    return String(Number(value));
  const text = Array.isArray(value) ? JSON.stringify(value) : value;
  return "'" + text.replaceAll("'", "''") + "'";
}

export function resourceSeedSql(rows: ResourceInput[]) {
  const ordered = [...rows].sort((a, b) => a.kind.localeCompare(b.kind));
  // IDs and slugs are stable. Reruns preserve editorial changes and removals.
  return ordered
    .map((row) => {
      const values = [
        row.id,
        row.kind,
        row.slug,
        row.channelId,
        row.title,
        row.description,
        row.descriptionZh,
        row.practice,
        row.practiceZh,
        row.levels,
        row.topics,
        row.skills,
        row.accent,
        row.sourceUrl,
        row.checkedOn,
        'published',
        row.featured,
        row.sort,
        'initial-editorial-seed',
        row.checkedOn,
      ]
        .map(literal)
        .join(', ');
      return `INSERT INTO public_learning_resource
(id, kind, slug, channel_id, title, description, description_zh, practice, practice_zh, levels, topics, skills, accent, source_url, checked_on, status, featured, sort, reviewed_by, reviewed_at)
VALUES (${values}) ON CONFLICT(id) DO NOTHING;`;
    })
    .join('\n');
}
