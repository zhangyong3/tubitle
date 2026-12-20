import { respData, respErr } from '@/lib/resp';

import {
  getFinanceOperationsReport,
  type FinancePeriodDays,
} from '../finance-report';
import type { AdminHandlerContext } from '../types';

const noStore = {
  headers: {
    'Cache-Control': 'no-store, no-cache, must-revalidate',
  },
};

export async function GET({ request }: AdminHandlerContext) {
  try {
    const rawDays = Number(new URL(request.url).searchParams.get('days') || '7');
    const days: FinancePeriodDays =
      rawDays === 30 ? 30 : rawDays === 14 ? 14 : 7;
    return respData(await getFinanceOperationsReport(days), noStore);
  } catch (error: any) {
    return respErr(error.message || 'Internal error');
  }
}
