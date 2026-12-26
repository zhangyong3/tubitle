import { createFileRoute } from '@tanstack/react-router';
import { authorizeLearning, readLearningBody } from '@/server/learning/api';
import { authorizeExtension } from '@/server/learning/extension-auth';
import { z } from 'zod';

import { getAuth } from '@/core/auth';
import { ankiExportCredits } from '@/config/learning-plans';
import { getHistory } from '@/modules/credits/service';
import { exportRecords } from '@/modules/learning/service';
import { LEARNING_SOURCE_TYPES } from '@/lib/learning';
import {
  acknowledgeMembershipReset,
  getMembershipCredits,
  MembershipCreditsError,
  withMembershipCharge,
} from '@/lib/membership-credits';
import { enforceMinIntervalRateLimit } from '@/lib/rate-limit';
import { respData, respErr, respJson } from '@/lib/resp';

const headers = { 'cache-control': 'private, no-store' };
const ankiExportFilter = z
  .object({
    start: z.iso.datetime(),
    end: z.iso.datetime(),
    kinds: z.array(z.enum(['word', 'sentence'])).min(1).max(2),
    sources: z.array(z.enum(LEARNING_SOURCE_TYPES)).min(1).max(4),
  })
  .strict();
const pdfInput = z
  .object({
    requestId: z.string().uuid(),
    action: z.enum(['pdf', 'anki']).optional(),
    exportFilter: ankiExportFilter.optional(),
    videos: z
      .array(
        z
          .object({
            videoId: z.string().regex(/^[\w-]{11}$/),
            videoTitle: z.string().trim().max(500),
          })
          .strict()
      )
      .max(8)
      .optional(),
  })
  .strict();

async function GET({ request }: { request: Request }) {
  const session = await getAuth().api.getSession({ headers: request.headers });
  if (!session?.user) return respErr('Unauthorized', { status: 401, headers });
  const { balance, allowance, resetsAt, renewalNotice } =
    await getMembershipCredits(session.user.id);
  const summary = { balance, allowance, resetsAt, renewalNotice };
  if (new URL(request.url).searchParams.has('summary'))
    return respData(summary, { headers });
  return respData(
    { ...summary, history: await getHistory(session.user.id) },
    { headers }
  );
}

async function PATCH({ request }: { request: Request }) {
  const access = await authorizeLearning(request);
  if (access.response) return access.response;
  let grantId: string;
  try {
    ({ grantId } = z
      .object({ grantId: z.string().regex(/^[a-f0-9]{64}$/) })
      .strict()
      .parse(await readLearningBody(request, 4096)));
  } catch {
    return respErr('Invalid credit notice', { status: 400, headers });
  }
  await acknowledgeMembershipReset(access.userId!, grantId);
  return respData({ acknowledged: true }, { headers });
}

export async function chargePdfDownload(request: Request) {
  const isExtension = request.headers.get('x-tubitle-extension') === '1';
  const access = isExtension
    ? await authorizeExtension(request)
    : await authorizeLearning(request);
  if (access.response) return access.response;
  if (isExtension) {
    const limited = enforceMinIntervalRateLimit(request, {
      intervalMs: 150,
      burst: 4,
      keyPrefix: 'extension-pdf',
      extraKey: access.userId,
    });
    if (limited) return limited;
  }
  let input: z.infer<typeof pdfInput>;
  try {
    input = pdfInput.parse(await readLearningBody(request, 4096));
  } catch {
    return respErr('Invalid PDF download request', { status: 400, headers });
  }
  const action = input.action ?? 'pdf';
  let credits: number | undefined;
  if (action === 'anki') {
    if (!input.exportFilter) {
      return respErr('Missing Anki export filter', { status: 400, headers });
    }
    const start = new Date(input.exportFilter.start);
    const end = new Date(input.exportFilter.end);
    if (start >= end) {
      return respErr('Invalid export range', { status: 400, headers });
    }
    const matched = await exportRecords(access.userId!, {
      start,
      end,
      kinds: input.exportFilter.kinds,
      sources: input.exportFilter.sources,
    });
    if (!matched.length) {
      return respErr('No matching records to export', { status: 400, headers });
    }
    credits = ankiExportCredits(matched.length);
  }
  try {
    await withMembershipCharge({
      userId: access.userId!,
      action,
      credits,
      videos: input.videos,
      requestId: input.requestId,
    });
    return respData({ charged: true, credits: credits ?? 1 }, { headers });
  } catch (error) {
    if (error instanceof MembershipCreditsError)
      return respJson(
        -1,
        'INSUFFICIENT_CREDITS',
        { reason: error.message },
        { status: 403, headers }
      );
    throw error;
  }
}

export const Route = createFileRoute('/api/credits')({
  server: {
    handlers: { GET, PATCH, POST: ({ request }) => chargePdfDownload(request) },
  },
});
