import { z } from 'zod';

import { loadResourceSeed } from './resource-seed';

const resultSchema = z.object({
  items: z.array(
    z.object({
      id: z.string(),
      snippet: z.object({ channelId: z.string().optional() }).optional(),
      status: z.object({ privacyStatus: z.string().optional() }).optional(),
    })
  ),
});

async function verify() {
  const key = process.env.YOUTUBE_DATA_API_KEY;
  if (!key)
    throw new Error(
      'Set YOUTUBE_DATA_API_KEY to run the optional YouTube Data API check'
    );
  const seed = loadResourceSeed();
  let flagged = 0;
  for (const kind of ['channel', 'video'] as const) {
    const rows = seed.filter((row) => row.kind === kind);
    for (let offset = 0; offset < rows.length; offset += 50) {
      const batch = rows.slice(offset, offset + 50);
      const url = new URL(`https://youtube.googleapis.com/youtube/v3/${kind}s`);
      url.searchParams.set(
        'part',
        kind === 'channel' ? 'id,status' : 'snippet,status'
      );
      url.searchParams.set('id', batch.map((row) => row.id).join(','));
      url.searchParams.set(
        'fields',
        'items(id,snippet/channelId,status/privacyStatus)'
      );
      url.searchParams.set('key', key);
      const response = await fetch(url, {
        signal: AbortSignal.timeout(15_000),
      }).catch(() => null);
      if (!response?.ok)
        throw new Error(
          `YouTube ${kind} request failed (${response?.status ?? 'network error'})`
        );
      const { items } = resultSchema.parse(await response.json());
      const byId = new Map(items.map((item) => [item.id, item]));
      for (const row of batch) {
        const item = byId.get(row.id);
        if (
          !item ||
          item.status?.privacyStatus !== 'public' ||
          (row.kind === 'video' && item.snippet?.channelId !== row.channelId)
        ) {
          console.error(
            `Review ${row.slug} (${row.id}): missing, non-public, or channel mismatch`
          );
          flagged++;
        }
      }
    }
  }
  console.log(
    `Checked ${seed.length} YouTube IDs. Flagged ${flagged} for review.`
  );
  if (flagged) process.exitCode = 1;
}

await verify().catch((error: unknown) => {
  console.error(
    error instanceof Error ? error.message : 'YouTube verification failed'
  );
  process.exitCode = 1;
});
