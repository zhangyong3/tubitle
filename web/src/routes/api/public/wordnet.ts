import { createFileRoute } from '@tanstack/react-router';
import { z } from 'zod';

import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respData, respErr } from '@/lib/resp';
import { lookupWordNet } from '@/lib/wordnet';

export async function handlePublicWordNet(request: Request) {
  const limited = enforceMinIntervalRateLimit(request, {
    intervalMs: 200,
    burst: 6,
    keyPrefix: 'public-wordnet-ip',
  });
  if (limited) return limited;
  const word = z
    .string()
    .trim()
    .min(1)
    .max(100)
    .safeParse(new URL(request.url).searchParams.get('word'));
  if (!word.success) return respErr('Invalid word', { status: 400 });
  try {
    const result = await lookupWordNet(word.data, request.signal);
    return respData(result, {
      headers: { 'cache-control': 'public, max-age=86400' },
    });
  } catch {
    return respErr('Unable to load WordNet definitions', { status: 502 });
  }
}

export const Route = createFileRoute('/api/public/wordnet')({
  server: {
    handlers: {
      GET: ({ request }) => handlePublicWordNet(request),
    },
  },
});
