import { z } from 'zod';

export const LEARNING_SOURCE_TYPES = [
  'youtube',
  'epub',
  'web',
  'dictionary',
] as const;
export type LearningSourceType = (typeof LEARNING_SOURCE_TYPES)[number];

export function isSafeHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

export interface LearningSourceLocator {
  bookHash?: string;
  bookTitle?: string;
  chapter?: string;
  cfi?: string;
  paraIndex?: number;
  domain?: string;
  textFragment?: string;
}

export function parseSourceLocator(
  raw: string | null | undefined
): LearningSourceLocator | null {
  if (!raw?.trim()) return null;
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed))
      return null;
    return parsed as LearningSourceLocator;
  } catch {
    return null;
  }
}

export const learningInput = z
  .object({
    clientRecordId: z
      .string()
      .trim()
      .min(1)
      .max(100)
      .regex(/^[\w-]+$/)
      .optional(),
    kind: z.enum(['word', 'sentence']),
    text: z.string().trim().min(1).max(2000),
    sourceLanguage: z
      .string()
      .regex(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/)
      .max(35)
      .nullable()
      .optional(),
    targetLanguage: z
      .string()
      .regex(/^[a-zA-Z]{2,3}(?:-[a-zA-Z0-9]{2,8}){0,2}$/)
      .max(35)
      .nullable()
      .optional(),
    context: z.string().trim().max(4000).default(''),
    translation: z.string().trim().max(4000).default(''),
    note: z.string().trim().max(4000).default(''),
    analysis: z.string().trim().max(50000).default(''),
    videoId: z.union([z.literal(''), z.string().regex(/^[A-Za-z0-9_-]{11}$/)]),
    videoTitle: z.string().trim().max(300).default(''),
    startSeconds: z.number().int().min(0).max(604800),
    endSeconds: z.number().int().min(0).max(604800).nullable().default(null),
    sourceType: z.enum(LEARNING_SOURCE_TYPES).optional(),
    sourceUrl: z
      .string()
      .trim()
      .max(2048)
      .refine(isSafeHttpUrl, { message: 'Source URL must be http or https' })
      .nullable()
      .optional(),
    sourceLocator: z.string().trim().max(2000).nullable().optional(),
    contextParagraph: z.string().trim().max(4000).nullable().optional(),
  })
  .strict()
  .refine((v) => v.endSeconds === null || v.endSeconds > v.startSeconds, {
    message: 'End time must be after start time',
    path: ['endSeconds'],
  });

export const learningUpdate = z
  .object({
    id: z.string().min(1).max(100),
    status: z.enum(['new', 'learning', 'mastered']),
  })
  .strict();

export type LearningInput = z.input<typeof learningInput>;
export interface LearningItem {
  id: string;
  clientRecordId: string;
  kind: 'word' | 'sentence';
  text: string;
  sourceLanguage?: string | null;
  targetLanguage?: string | null;
  context: string;
  translation: string;
  note: string;
  analysis: string | null;
  videoId: string;
  videoTitle: string;
  startSeconds: number;
  endSeconds: number | null;
  sourceType: LearningSourceType;
  sourceUrl?: string | null;
  sourceLocator?: string | null;
  contextParagraph?: string | null;
  status: 'new' | 'learning' | 'mastered';
  createdAt: string;
  updatedAt: string;
}
export interface LearningList {
  items: LearningItem[];
  total: number;
  summary: {
    total: number;
    words: number;
    sentences: number;
    mastered: number;
    videos: number;
  };
}
export function videoLink(videoId: string, seconds: number) {
  return `https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}&t=${Math.floor(seconds)}s`;
}
export function formatVideoTime(seconds: number) {
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export function estimateLearningClipEnd(record: Pick<LearningItem, 'context' | 'text' | 'startSeconds'>) {
  const length = Array.from(record.context || record.text).length;
  return record.startSeconds + Math.max(3, Math.min(15, length / 12));
}

export const learningActivityInput = z
  .object({
    type: z.literal('activity'),
    clientId: z.string().uuid(),
    days: z
      .array(
        z
          .object({
            day: z
              .string()
              .regex(/^\d{4}-\d{2}-\d{2}$/)
              .refine((value) => {
                const date = new Date(`${value}T00:00:00Z`);
                return (
                  Number.isFinite(date.getTime()) &&
                  date.toISOString().slice(0, 10) === value
                );
              }),
            sentences: z.number().int().min(0).max(1000000),
            durationMs: z
              .number()
              .int()
              .min(0)
              .max(16 * 86400000),
          })
          .strict()
      )
      .min(1)
      .max(7),
  })
  .strict();
export type LearningActivityInput = z.infer<typeof learningActivityInput>;
