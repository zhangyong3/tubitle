import { useEffect, useState } from 'react';
import { useForm, useStore } from '@tanstack/react-form';
import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { Copy, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { z } from 'zod';

import { tDynamic } from '@/core/i18n/dynamic';
import { apiDelete, apiGet, apiPost, type PageResult } from '@/lib/api-client';
import { formatDateTime } from '@/lib/time';
import { cn } from '@/lib/utils';
import { m } from '@/paraglide/messages.js';
import { DataTable, type Column } from '@/components/data-table';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';

type Tab = 'all' | 'available' | 'used';
const TABS: Tab[] = ['all', 'available', 'used'];

interface InviteCodeRow {
  id: string;
  code: string;
  maxUses: number;
  usedCount: number;
  trialDays: number;
  purpose: 'registration' | 'beta';
  bonusCredits: number;
  disabledAt: string | null;
  note: string | null;
  expiresAt: string | null;
  createdAt: string;
}

const PAGE_SIZE = 20;

const inviteCodeSchema = z
  .object({
    purpose: z.enum(['registration', 'beta']),
    count: z.coerce.number().int().min(1).max(100),
    maxUses: z.coerce.number().int().min(1).max(1_000_000),
    trialDays: z.coerce.number().int().min(1).max(3650),
    bonusCredits: z.coerce.number().int().min(0).max(1_000_000),
    note: z.string(),
    expiresAt: z.string(),
  })
  .refine(
    (value) =>
      value.purpose === 'registration' ||
      +new Date(value.expiresAt) > Date.now(),
    { path: ['expiresAt'] }
  );
type InviteCodeForm = z.input<typeof inviteCodeSchema>;
const emptyForm: InviteCodeForm = {
  purpose: 'registration',
  count: '1',
  bonusCredits: '0',
  maxUses: '1',
  trialDays: '15',
  note: '',
  expiresAt: '',
};

function InviteCodesPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [tab, setTab] = useState<Tab>('all');
  const [search, setSearch] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');

  const [createOpen, setCreateOpen] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<InviteCodeRow | null>(null);
  const [createdCodes, setCreatedCodes] = useState<string[]>([]);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(search), 300);
    return () => clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    setPage(1);
  }, [debouncedSearch, tab]);

  const listQuery = useQuery({
    queryKey: ['admin-invite-codes', page, tab, debouncedSearch],
    queryFn: () => {
      const params = new URLSearchParams({
        page: String(page),
        pageSize: String(PAGE_SIZE),
      });
      if (tab !== 'all') params.set('status', tab);
      if (debouncedSearch) params.set('search', debouncedSearch);
      return apiGet<PageResult<InviteCodeRow>>(
        `/api/admin/invite-codes?${params}`
      );
    },
    placeholderData: keepPreviousData,
  });

  const createForm = useForm({
    defaultValues: emptyForm,
    validators: { onSubmit: inviteCodeSchema },
    onSubmitInvalid: () => {
      toast.error(m['admin.invite_codes.invalid_input']());
    },
    onSubmit: async ({ value }) => {
      await createMutation.mutateAsync(value);
    },
  });

  const purpose = useStore(createForm.store, (state) => state.values.purpose);

  const createMutation = useMutation({
    mutationFn: (value: InviteCodeForm) => {
      const body = {
        count: Number(value.count),
        maxUses: Number(value.maxUses),
        trialDays: Number(value.trialDays),
        note: value.note || undefined,
        expiresAt: value.expiresAt
          ? new Date(value.expiresAt).toISOString()
          : null,
      };
      return value.purpose === 'beta'
        ? apiPost<InviteCodeRow[]>('/api/admin/invite-codes/beta', {
            ...body,
            bonusCredits: Number(value.bonusCredits),
          })
        : apiPost<InviteCodeRow | InviteCodeRow[]>(
            '/api/admin/invite-codes',
            body
          );
    },
    onSuccess: (result) => {
      setCreatedCodes(
        Array.isArray(result) ? result.map((r) => r.code) : [result.code]
      );
      toast.success(m['admin.invite_codes.create_success']());
      setCreateOpen(false);
      createForm.reset();
      setPage(1);
      queryClient.invalidateQueries({ queryKey: ['admin-invite-codes'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => apiDelete(`/api/admin/invite-codes?id=${id}`),
    onSuccess: () => {
      toast.success(m['admin.invite_codes.delete_success']());
      setDeleteTarget(null);
      queryClient.invalidateQueries({ queryKey: ['admin-invite-codes'] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  function copyCode(code: string) {
    navigator.clipboard.writeText(code).then(
      () => toast.success(m['admin.invite_codes.copied']()),
      () => toast.error('Failed')
    );
  }

  const columns: Column<InviteCodeRow>[] = [
    {
      header: m['admin.invite_codes.code_col'](),
      cell: (r) => (
        <div className="flex items-center gap-2">
          <code className="font-mono text-sm">{r.code}</code>
          <Button
            variant="ghost"
            size="icon"
            className="size-6"
            disabled={!!r.disabledAt}
            onClick={() => copyCode(r.code)}
          >
            <Copy className="size-3" />
          </Button>
        </div>
      ),
    },
    {
      header: m['admin.invite_codes.usage_col'](),
      className: 'w-[120px]',
      cell: (r) => (
        <span className="tabular-nums">
          {r.usedCount} / {r.maxUses}
        </span>
      ),
    },
    {
      header: m['admin.invite_codes.purpose'](),
      cell: (r) =>
        r.purpose === 'beta' ? (
          <div>
            {m['admin.invite_codes.beta']()}
            {r.disabledAt && ` · ${m['admin.invite_codes.disabled']()}`}
          </div>
        ) : (
          m['admin.invite_codes.registration']()
        ),
    },
    {
      header: m['admin.invite_codes.reward'](),
      cell: (r) =>
        r.purpose === 'beta'
          ? m['admin.invite_codes.beta_reward']({
              days: r.trialDays,
              credits: r.bonusCredits,
            })
          : m['admin.invite_codes.registration_reward']({ days: r.trialDays }),
    },
    {
      header: m['admin.invite_codes.note_col'](),
      cell: (r) => (
        <span className="text-muted-foreground">{r.note || '—'}</span>
      ),
    },
    {
      header: m['admin.invite_codes.expires_col'](),
      cell: (r) => (
        <span className="text-muted-foreground">
          {r.expiresAt ? formatDateTime(r.expiresAt) : '—'}
        </span>
      ),
    },
    {
      header: m['admin.invite_codes.created_col'](),
      cell: (r) => (
        <span className="text-muted-foreground">
          {formatDateTime(r.createdAt)}
        </span>
      ),
    },
    {
      header: m['admin.invite_codes.actions_col'](),
      className: 'w-[80px]',
      cell: (r) => (
        <Button
          variant="ghost"
          size="icon"
          className="size-7"
          disabled={!!r.disabledAt}
          aria-label={
            r.purpose === 'beta'
              ? m['admin.invite_codes.disable']()
              : m['admin.invite_codes.delete_title']()
          }
          onClick={() => setDeleteTarget(r)}
        >
          <Trash2 className="text-destructive size-4" />
        </Button>
      ),
    },
  ];

  return (
    <div className="space-y-6 p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">
            {m['admin.invite_codes.title']()}
          </h1>
          <p className="text-muted-foreground">
            {m['admin.invite_codes.description']()}
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)} className="gap-2">
          <Plus className="size-4" />
          {m['admin.invite_codes.create_button']()}
        </Button>
      </div>

      {createdCodes.length > 0 && (
        <Button
          variant="outline"
          onClick={() => copyCode(createdCodes.join('\n'))}
        >
          <Copy className="size-4" />
          {m['admin.invite_codes.copy_batch']({ count: createdCodes.length })}
        </Button>
      )}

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
            {tDynamic(`admin.invite_codes.tab_${tb}`)}
          </button>
        ))}
      </div>

      <Card>
        <CardContent>
          <DataTable
            columns={columns}
            data={listQuery.data?.items ?? []}
            total={listQuery.data?.total ?? 0}
            page={page}
            pageSize={PAGE_SIZE}
            onPageChange={setPage}
            rowKey={(r) => r.id}
            emptyText={m['admin.invite_codes.empty']()}
            search={search}
            onSearchChange={setSearch}
            searchPlaceholder={m['admin.invite_codes.search_placeholder']()}
            onRefresh={() => listQuery.refetch()}
            loading={listQuery.isFetching || listQuery.isPending}
          />
        </CardContent>
      </Card>

      {/* Create Dialog */}
      <Dialog
        open={createOpen}
        onOpenChange={(v) => {
          setCreateOpen(v);
          if (!v) createForm.reset();
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{m['admin.invite_codes.create_title']()}</DialogTitle>
            <DialogDescription>
              {m['admin.invite_codes.create_description']()}
            </DialogDescription>
          </DialogHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              e.stopPropagation();
              createForm.handleSubmit();
            }}
          >
            <div className="space-y-4 py-2">
              <createForm.Field name="purpose">
                {(field) => (
                  <div className="space-y-1.5">
                    <Label htmlFor="invite-purpose">
                      {m['admin.invite_codes.purpose']()}
                    </Label>
                    <select
                      id="invite-purpose"
                      className="border-input bg-background h-8 w-full rounded-md border px-2"
                      value={field.state.value}
                      onChange={(e) => {
                        createForm.setFieldValue('expiresAt', '');
                        field.handleChange(
                          e.target.value === 'beta' ? 'beta' : 'registration'
                        );
                      }}
                    >
                      <option value="registration">
                        {m['admin.invite_codes.registration']()}
                      </option>
                      <option value="beta">
                        {m['admin.invite_codes.beta']()}
                      </option>
                    </select>
                  </div>
                )}
              </createForm.Field>
              <div className="grid grid-cols-2 gap-3">
                <createForm.Field name="count">
                  {(field) => (
                    <div className="space-y-1.5">
                      <Label>{m['admin.invite_codes.count_label']()}</Label>
                      <Input
                        type="number"
                        min="1"
                        max="100"
                        value={String(field.state.value)}
                        onChange={(e) => field.handleChange(e.target.value)}
                        onBlur={field.handleBlur}
                      />
                    </div>
                  )}
                </createForm.Field>
                <createForm.Field name="maxUses">
                  {(field) => (
                    <div className="space-y-1.5">
                      <Label>{m['admin.invite_codes.max_uses_label']()}</Label>
                      <Input
                        type="number"
                        min="1"
                        value={String(field.state.value)}
                        onChange={(e) => field.handleChange(e.target.value)}
                        onBlur={field.handleBlur}
                      />
                    </div>
                  )}
                </createForm.Field>
              </div>
              <createForm.Field name="trialDays">
                {(field) => (
                  <div className="space-y-1.5">
                    <Label>
                      {purpose === 'beta'
                        ? m['admin.invite_codes.pro_days']()
                        : m['admin.invite_codes.trial_days_label']()}
                    </Label>
                    <Input
                      type="number"
                      min="1"
                      value={String(field.state.value)}
                      onChange={(e) => field.handleChange(e.target.value)}
                      onBlur={field.handleBlur}
                    />
                  </div>
                )}
              </createForm.Field>
              {purpose === 'beta' && (
                <createForm.Field name="bonusCredits">
                  {(field) => (
                    <div className="space-y-1.5">
                      <Label htmlFor="invite-bonus">
                        {m['admin.invite_codes.bonus_credits']()}
                      </Label>
                      <Input
                        id="invite-bonus"
                        type="number"
                        min="0"
                        max="1000000"
                        required
                        value={String(field.state.value)}
                        onChange={(e) => field.handleChange(e.target.value)}
                      />
                    </div>
                  )}
                </createForm.Field>
              )}
              <createForm.Field name="expiresAt">
                {(field) => (
                  <div className="space-y-1.5">
                    <Label>
                      {purpose === 'beta'
                        ? m['admin.invite_codes.beta_expiry']()
                        : m['admin.invite_codes.expires_label']()}
                    </Label>
                    <Input
                      type={purpose === 'beta' ? 'datetime-local' : 'date'}
                      required={purpose === 'beta'}
                      value={String(field.state.value)}
                      onChange={(e) => field.handleChange(e.target.value)}
                      onBlur={field.handleBlur}
                    />
                  </div>
                )}
              </createForm.Field>
              <createForm.Field name="note">
                {(field) => (
                  <div className="space-y-1.5">
                    <Label>{m['admin.invite_codes.note_label']()}</Label>
                    <Input
                      value={String(field.state.value)}
                      onChange={(e) => field.handleChange(e.target.value)}
                      onBlur={field.handleBlur}
                      placeholder={m['admin.invite_codes.note_placeholder']()}
                    />
                  </div>
                )}
              </createForm.Field>
            </div>
            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => setCreateOpen(false)}
              >
                {m['admin.invite_codes.cancel']()}
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending
                  ? m['admin.invite_codes.creating']()
                  : m['admin.invite_codes.create_submit']()}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Confirm */}
      <Dialog
        open={!!deleteTarget}
        onOpenChange={(v) => !v && setDeleteTarget(null)}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {deleteTarget?.purpose === 'beta'
                ? m['admin.invite_codes.disable']()
                : m['admin.invite_codes.delete_title']()}
            </DialogTitle>
            <DialogDescription>
              {deleteTarget?.purpose === 'beta'
                ? m['admin.invite_codes.disable_description']()
                : m['admin.invite_codes.delete_description']()}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteTarget(null)}>
              {m['admin.invite_codes.cancel']()}
            </Button>
            <Button
              variant="destructive"
              disabled={deleteMutation.isPending}
              onClick={() =>
                deleteTarget && deleteMutation.mutate(deleteTarget.id)
              }
            >
              {deleteTarget?.purpose === 'beta'
                ? m['admin.invite_codes.disable']()
                : m['admin.invite_codes.delete_confirm']()}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export const Route = createFileRoute('/admin/invite-codes')({
  component: InviteCodesPage,
});
