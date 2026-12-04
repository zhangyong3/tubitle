import { createFileRoute } from '@tanstack/react-router';
import { authorizeLearning } from '@/server/learning/api';
import { z } from 'zod';

import { exportRecords } from '@/modules/learning/service';
import { respData, respErr } from '@/lib/resp';

const exportRange = z.object({
  start: z.iso.datetime(),
  end: z.iso.datetime(),
});

export const Route = createFileRoute('/api/learning/export')({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const access = await authorizeLearning(request);
        if (access.response) return access.response;
        try {
          const params = new URL(request.url).searchParams;
          if (params.has('start') || params.has('end')) {
            const range = exportRange.safeParse({
              start: params.get('start'),
              end: params.get('end'),
            });
            if (!range.success)
              return respErr('Invalid export range', { status: 400 });
            const start = new Date(range.data.start);
            const end = new Date(range.data.end);
            if (start >= end)
              return respErr('Invalid export range', { status: 400 });
            return respData(
              await exportRecords(access.userId!, { start, end }),
              {
                headers: { 'cache-control': 'private, no-store' },
              }
            );
          }
          return Response.json(
            {
              version: 1,
              exportedAt: new Date().toISOString(),
              records: await exportRecords(access.userId!),
            },
            {
              headers: {
                'cache-control': 'private, no-store',
                'content-disposition':
                  'attachment; filename="tubitle-learning.json"',
              },
            }
          );
        } catch {
          return respErr('Unable to export records', { status: 500 });
        }
      },
    },
  },
});
