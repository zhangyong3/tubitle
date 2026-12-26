import { useEffect, useState } from 'react';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Coins } from 'lucide-react';

import { tDynamic } from '@/core/i18n/dynamic';
import { Link } from '@/core/i18n/navigation';
import { apiGet, type PageResult } from '@/lib/api-client';
import type { CreditVideo } from '@/lib/credit-video';
import { cn } from '@/lib/utils';
import { m } from '@/paraglide/messages.js';
import { getLocale } from '@/paraglide/runtime.js';
import { CreditVideoLinks } from '@/components/credit-video-links';
import { DataTable, type Column } from '@/components/data-table';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

type CreditRow = {
  id: string;
  transactionNo: string;
  transactionType: string;
  transactionScene?: string | null;
  credits: number;
  remainingCredits: number;
  description?: string | null;
  videos?: CreditVideo[];
  status: string;
  expiresAt?: string | null;
  createdAt: string;
};

const TABS = ['all', 'grant', 'consume'] as const;
type Tab = (typeof TABS)[number];

const PAGE_SIZE = 20;
const translatedScenes = new Set(['membership_month', 'analysis', 'anki', 'pdf', 'podcast', 'subtitle', 'voice']);

function creditScene(scene: string | null | undefined) {
  return scene && translatedScenes.has(scene) ? tDynamic(`settings.credits.scene_${scene}`) : scene || '—';
}

function CreditsPage() {
  const [tab, setTab] = useState<Tab>('all');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [tab, debouncedSearch]);

  const balanceQuery = useQuery({
    queryKey: ['user-credits', 'balance'],
    queryFn: () =>
      apiGet<{ balance: number; allowance: number; resetsAt: string }>(
        '/api/credits'
      ),
  });
  const balance = balanceQuery.data?.balance ?? null;
  const balanceLoaded = !balanceQuery.isPending;

  const query = useQuery({
    queryKey: ['user-credits', page, tab, debouncedSearch],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });
      if (tab !== 'all') params.set('transactionType', tab);
      if (debouncedSearch) params.set('search', debouncedSearch);
      return apiGet<PageResult<CreditRow>>(`/api/user/credits?${params}`);
    },
    placeholderData: keepPreviousData,
  });
  const rows = query.data?.items ?? [];
  const total = query.data?.total ?? 0;

  const columns: Column<CreditRow>[] = [
    {
      header: m['settings.credits.transaction_no'](),
      cell: (r) => <span className="font-mono text-xs">{r.transactionNo}</span>,
    },
    {
      header: m['settings.credits.description_col'](),
      cell: (r) => {
        const voiceMode =
          r.transactionScene === 'voice'
            ? r.description?.includes('(Standard)')
              ? m['settings.credits.voice_mode_standard']()
              : r.description?.includes('(Live)')
                ? m['settings.credits.voice_mode_live']()
                : undefined
            : undefined;
        const duration =
          r.transactionScene === 'voice'
            ? r.description?.match(/ · (\d+:[0-5]\d)$/)?.[1]
            : undefined;
        return (
          <div className="max-w-sm min-w-48 whitespace-normal">
            {r.transactionScene && translatedScenes.has(r.transactionScene)
              ? creditScene(r.transactionScene)
              : r.description || '—'}
            {voiceMode && (
              <Badge variant="outline" className="ml-1.5 px-1.5 py-0 text-xs">
                {voiceMode}
              </Badge>
            )}
            {duration && <span className="tabular-nums"> · {duration}</span>}
            <CreditVideoLinks videos={r.videos} />
            {r.status === 'deleted' && r.transactionType === 'consume' && (
              <Badge variant="outline" className="ml-2">
                {m['settings.credits.revoked']()}
              </Badge>
            )}
          </div>
        );
      },
    },
    {
      header: m['settings.credits.type'](),
      cell: (r) => (
        <Badge
          variant={r.transactionType === 'consume' ? 'secondary' : 'default'}
        >
          {r.transactionType === 'consume' ? m['settings.credits.tab_consume']() :
            r.transactionType === 'grant' ? m['settings.credits.tab_grant']() : r.transactionType}
        </Badge>
      ),
    },
    {
      header: m['settings.credits.scene'](),
      cell: (r) => creditScene(r.transactionScene),
    },
    {
      header: m['settings.credits.credits'](),
      className: 'text-right',
      cell: (r) => (
        <span
          className={cn(
            'font-medium tabular-nums',
            r.transactionType === 'consume' && 'text-muted-foreground'
          )}
        >
          {r.credits > 0 ? `+${r.credits}` : r.credits}
        </span>
      ),
    },
    {
      header: m['settings.credits.remaining'](),
      className: 'text-right',
      cell: (r) => (
        <span className="text-muted-foreground text-sm tabular-nums">
          {r.expiresAt && new Date(r.expiresAt).getTime() <= Date.now()
            ? 0
            : r.remainingCredits}
        </span>
      ),
    },
    {
      header: m['settings.credits.expires_at'](),
      cell: (r) => (
        <span className="text-muted-foreground text-sm">
          {r.expiresAt ? new Date(r.expiresAt).toLocaleDateString(getLocale()) : '—'}
        </span>
      ),
    },
    {
      header: m['settings.credits.date'](),
      cell: (r) => (
        <span className="text-muted-foreground text-sm">
          {new Date(r.createdAt).toLocaleString(getLocale(), {
            year: 'numeric',
            month: 'numeric',
            day: 'numeric',
            hour: '2-digit',
            minute: '2-digit',
            second: '2-digit',
          })}
        </span>
      ),
    },
  ];

  return (
    <div className="space-y-6 p-4 sm:p-6">
      <div>
        <h1 className="text-2xl font-bold">{m['settings.credits.title']()}</h1>
        <p className="text-muted-foreground">
          {m['settings.credits.description']()}
        </p>
      </div>

      <Card className="max-w-md">
        <CardHeader>
          <div className="flex items-center justify-between">
            <CardTitle>{m['settings.credits.balance']()}</CardTitle>
            <Link
              href="/settings/membership"
              className={cn(
                buttonVariants({ variant: 'outline', size: 'sm' }),
                'gap-2'
              )}
            >
              <Coins className="size-4" />
              {m['tubitle.membership.title']()}
            </Link>
          </div>
        </CardHeader>
        <CardContent>
          <p className="text-3xl font-bold">
            {balanceLoaded && balanceQuery.data
              ? m['settings.credits.balancePeriod']({
                  balance: balance!,
                  allowance: balanceQuery.data.allowance,
                })
              : '…'}
          </p>
          {balanceQuery.data && (
            <p className="text-muted-foreground mt-2 text-sm">
              {m['settings.credits.resetsAt']({
                date: new Intl.DateTimeFormat(getLocale(), {
                  dateStyle: 'medium',
                  timeStyle: 'short',
                }).format(new Date(balanceQuery.data.resetsAt)),
              })}
            </p>
          )}
        </CardContent>
      </Card>

      <div className="border-border flex gap-1 overflow-x-auto overflow-y-hidden border-b">
        {TABS.map((tb) => (
          <button
            key={tb}
            onClick={() => setTab(tb)}
            className={cn(
              '-mb-px border-b-2 px-4 py-2 text-sm font-medium whitespace-nowrap transition-colors',
              tab === tb
                ? 'border-primary text-foreground'
                : 'text-muted-foreground hover:text-foreground border-transparent'
            )}
          >
            {tDynamic(`settings.credits.tab_${tb}`)}
          </button>
        ))}
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={rows}
            total={total}
            page={page}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            rowKey={(r) => r.id}
            emptyText={m['settings.credits.no_records']()}
            search={search}
            onSearchChange={setSearch}
            onRefresh={() => query.refetch()}
            loading={query.isFetching || query.isPending}
          />
        </CardContent>
      </Card>
    </div>
  );
}

export const Route = createFileRoute('/settings/credits')({
  component: CreditsPage,
});
