import { z } from 'zod';

export const RESOURCE_HOME = '/learn-english-with-youtube';
export const RESOURCE_PERMISSIONS = {
  read: 'admin.resources.read',
  write: 'admin.resources.write',
  publish: 'admin.resources.publish',
  delete: 'admin.resources.delete',
} as const;

export const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] as const;
export const TOPICS = [
  'everyday',
  'work',
  'exams',
  'news',
  'science',
  'culture',
  'travel',
] as const;
export const SKILLS = [
  'listening',
  'speaking',
  'pronunciation',
  'vocabulary',
  'grammar',
] as const;
export const ACCENTS = [
  'british',
  'american',
  'canadian',
  'australian',
  'varied',
] as const;

const slug = z
  .string()
  .max(100)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);
const channelId = z.string().regex(/^UC[A-Za-z0-9_-]{22}$/);
const videoId = z.string().regex(/^[A-Za-z0-9_-]{11}$/);
const source = z
  .url()
  .max(1000)
  .refine((value) => {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password;
  }, 'Use a public HTTPS source URL');

function unique<T>(items: T[]): T[] {
  return [...new Set(items)];
}

const fields = {
  slug,
  title: z.string().trim().min(1).max(160),
  description: z.string().trim().max(800).default(''),
  descriptionZh: z.string().trim().max(800).default(''),
  practice: z.string().trim().max(1600).default(''),
  practiceZh: z.string().trim().max(1600).default(''),
  levels: z.array(z.enum(LEVELS)).max(6).transform(unique).default([]),
  topics: z.array(z.enum(TOPICS)).max(7).transform(unique).default([]),
  skills: z.array(z.enum(SKILLS)).max(5).transform(unique).default([]),
  accent: z.enum(ACCENTS).nullable().default(null),
  sourceUrl: source.nullable().default(null),
  checkedOn: z.iso.date().nullable().default(null),
  featured: z.boolean().default(false),
  sort: z.number().int().min(0).max(100000).default(100),
};

export const resourceInput = z.discriminatedUnion('kind', [
  z.object({
    ...fields,
    kind: z.literal('channel'),
    id: channelId,
    channelId: z.null().default(null),
  }),
  z.object({ ...fields, kind: z.literal('video'), id: videoId, channelId }),
]);

export type ResourceInput = z.output<typeof resourceInput>;
export type ResourceStatus = 'draft' | 'published' | 'retired';
export type AdminResource = ResourceInput & {
  status: ResourceStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  version: number;
};
export type PublicResource = ResourceInput & {
  sourceUrl: string;
  checkedOn: string;
};

export function isReviewable(r: ResourceInput) {
  return Boolean(r.sourceUrl && r.checkedOn && r.description && r.practice);
}

export function youtubeResourceUrl(r: Pick<ResourceInput, 'id' | 'kind'>) {
  if (r.kind === 'video') return `https://www.youtube.com/watch?v=${r.id}`;
  return `https://www.youtube.com/channel/${r.id}`;
}

function optionalFilter<T extends string>(
  values: readonly T[],
  value: unknown
): T | undefined {
  return values.find((option) => option === value);
}

export function resourceSearch(search: Record<string, unknown>) {
  return {
    q:
      typeof search.q === 'string'
        ? search.q.trim().slice(0, 120) || undefined
        : undefined,
    level: optionalFilter(LEVELS, search.level),
    topic: optionalFilter(TOPICS, search.topic),
    skill: optionalFilter(SKILLS, search.skill),
    accent: optionalFilter(ACCENTS, search.accent),
  };
}

export type ResourceSearch = ReturnType<typeof resourceSearch>;

export function matchesResource(
  r: PublicResource,
  search: ResourceSearch,
  channelTitle = ''
) {
  const text = [
    r.title,
    r.description,
    r.descriptionZh,
    r.practice,
    r.practiceZh,
    channelTitle,
    ...r.topics,
    ...r.skills,
  ]
    .join(' ')
    .toLowerCase();
  return (
    (!search.q ||
      search.q
        .toLowerCase()
        .split(/\s+/)
        .every((word) => text.includes(word))) &&
    (!search.level || r.levels.includes(search.level)) &&
    (!search.topic || r.topics.includes(search.topic)) &&
    (!search.skill || r.skills.includes(search.skill)) &&
    (!search.accent || r.accent === search.accent)
  );
}
