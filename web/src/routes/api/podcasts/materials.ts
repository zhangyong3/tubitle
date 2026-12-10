import { createFileRoute } from '@tanstack/react-router';
import { authorizeLearning } from '@/server/learning/api';
import { z } from 'zod';

import { manualMaterials } from '@/modules/podcasts/service';
import { respData, respErr } from '@/lib/resp';

async function handle(request: Request) {
  const access = await authorizeLearning(request);
  if (access.response) return access.response;
  const headers = { 'cache-control': 'private, no-store' };
  try {
    const params = new URL(request.url).searchParams;
    const page = z.coerce.number().int().min(1).max(1000)
      .parse(params.get('page') || 1);
    const kind = z.enum(['word', 'sentence']).optional()
      .parse(params.get('kind') ?? undefined);
    return respData(await manualMaterials(access.userId!, page, kind), { headers });
  } catch {
    return respErr('Invalid podcast materials request', { status: 400, headers });
  }
}
export const Route = createFileRoute('/api/podcasts/materials')({
  server: { handlers: { GET: ({ request }) => handle(request) } },
});
