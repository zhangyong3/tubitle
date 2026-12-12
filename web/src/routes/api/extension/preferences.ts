import { createFileRoute } from '@tanstack/react-router';
import { readLearningBody } from '@/server/learning/api';
import { authorizeExtension } from '@/server/learning/extension-auth';
import { eq } from 'drizzle-orm';
import { z } from 'zod';

import { db } from '@/core/db';
import { user } from '@/config/db/schema';
import { preference } from '@/modules/podcasts/service';
import { podcastLanguages } from '@/lib/podcast';
import { respData, respErr } from '@/lib/resp';

const input = z.object({ targetLanguage: z.enum(podcastLanguages) }).strict();

export async function updateExtensionPreferences(request: Request) {
  const access = await authorizeExtension(request);
  if (access.response) return access.response;

  const headers = { 'cache-control': 'private, no-store' };
  const parsed = input.safeParse(
    await readLearningBody(request, 1024).catch(() => null)
  );
  if (!parsed.success)
    return respErr('Invalid extension target language', {
      status: 400,
      headers,
    });

  // Capture the existing default for older accounts before changing their locale.
  await preference(access.userId);
  await db()
    .update(user)
    .set({ locale: parsed.data.targetLanguage })
    .where(eq(user.id, access.userId));
  return respData(parsed.data, { headers });
}

export const Route = createFileRoute('/api/extension/preferences')({
  server: {
    handlers: { POST: ({ request }) => updateExtensionPreferences(request) },
  },
});
