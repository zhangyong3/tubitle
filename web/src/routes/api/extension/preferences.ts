import { createFileRoute } from '@tanstack/react-router';
import { readLearningBody } from '@/server/learning/api';
import { authorizeExtension } from '@/server/learning/extension-auth';
import { eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '@/core/db';
import { podcastPreference, user } from '@/config/db/schema';
import { preference } from '@/modules/podcasts/service';
import { PROFICIENCY_LEVELS } from '@/lib/analysis-prompt';
import { podcastLanguages } from '@/lib/podcast';
import { respData, respErr } from '@/lib/resp';

const input = z
  .object({
    targetLanguage: z.enum(podcastLanguages).optional(),
    proficiencyLevel: z.enum(PROFICIENCY_LEVELS).optional(),
  })
  .strict()
  .refine(
    (data) => data.targetLanguage !== undefined || data.proficiencyLevel !== undefined,
    'At least one preference must be provided'
  );

export async function updateExtensionPreferences(request: Request) {
  const access = await authorizeExtension(request);
  if (access.response) return access.response;

  const headers = { 'cache-control': 'private, no-store' };
  const parsed = input.safeParse(
    await readLearningBody(request, 1024).catch(() => null)
  );
  if (!parsed.success)
    return respErr('Invalid extension preferences', {
      status: 400,
      headers,
    });

  // Capture the existing default for older accounts before changing their locale.
  await preference(access.userId);
  if (parsed.data.targetLanguage) {
    await db()
      .update(user)
      .set({ locale: parsed.data.targetLanguage })
      .where(eq(user.id, access.userId));
  }
  if (parsed.data.proficiencyLevel) {
    await db()
      .update(podcastPreference)
      .set({ proficiencyLevel: parsed.data.proficiencyLevel })
      .where(eq(podcastPreference.userId, access.userId));
  }
  return respData(parsed.data, { headers });
}

export const Route = createFileRoute('/api/extension/preferences')({
  server: {
    handlers: { POST: ({ request }) => updateExtensionPreferences(request) },
  },
});
