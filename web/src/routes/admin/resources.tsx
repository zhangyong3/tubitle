import { useState, type ReactNode } from 'react';
import { useForm } from '@tanstack/react-form';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { createFileRoute } from '@tanstack/react-router';
import { toast } from 'sonner';

import { matchPermission } from '@/core/auth/rbac';
import { apiDelete, apiGet, apiPost, apiPut } from '@/lib/api-client';
import {
  ACCENTS,
  LEVELS,
  RESOURCE_PERMISSIONS as perms,
  resourceInput,
  SKILLS,
  TOPICS,
  type AdminResource,
  type ResourceInput,
} from '@/lib/resources';
import { m } from '@/paraglide/messages.js';
import { useUserPermissions } from '@/hooks/use-user-permissions';
import { TextField } from '@/components/form-field';
import { resourceSelect, tagLabel } from '@/components/resources/public';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

const endpoint = '/api/admin/resources';
const queryKey = ['admin-resources'];
type Edit = { kind: ResourceInput['kind']; row?: AdminResource };
type SaveStatus = 'draft' | 'published';

export const Route = createFileRoute('/admin/resources')({
  component: AdminResources,
  head: () => ({ meta: [{ name: 'robots', content: 'noindex, nofollow' }] }),
});

function AdminResources() {
  const permissions = useUserPermissions();
  const codes = permissions.data?.permissions ?? [];
  const can = (permission: string) => matchPermission(permission, codes);
  const canRead = can(perms.read);
  const query = useQuery({
    queryKey,
    enabled: canRead,
    queryFn: () => apiGet<AdminResource[]>(endpoint),
  });
  const [edit, setEdit] = useState<Edit | null>(null);
  const [importing, setImporting] = useState(false);
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey });
  const save = useMutation({
    mutationFn: ({
      item,
      status,
      version,
    }: {
      item: ResourceInput;
      status: SaveStatus;
      version?: number;
    }) =>
      version
        ? apiPut(endpoint, { item, status, version })
        : apiPost(endpoint, item),
    onSuccess: async () => {
      setEdit(null);
      toast.success(m['resources.saved']());
      await refresh();
    },
    onError: (error) => toast.error(error.message),
  });
  const remove = useMutation({
    mutationFn: (row: AdminResource) =>
      apiDelete(
        `${endpoint}?id=${encodeURIComponent(row.id)}&version=${row.version}`
      ),
    onSuccess: async () => {
      setEdit(null);
      await refresh();
      toast.success(m['resources.saved']());
    },
    onError: (error) => toast.error(error.message),
  });
  if (permissions.isPending) return <p>{m['resources.loading']()}</p>;
  if (permissions.isError)
    return <p role="alert">{permissions.error.message}</p>;
  if (!canRead) return <p>{m['resources.forbidden']()}</p>;

  const records = query.data ?? [];
  const filtered = records.filter(
    (row) =>
      (!status || row.status === status) &&
      `${row.title} ${row.id} ${row.slug}`
        .toLowerCase()
        .includes(search.trim().toLowerCase())
  );
  const write = can(perms.write);
  const publish = can(perms.publish);
  const canRemove = can(perms.delete);
  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{m['resources.nav']()}</h1>
          <p className="text-muted-foreground mt-1 text-sm">
            {m['resources.admin_description']()}
          </p>
        </div>
        {write && (
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                setEdit({ kind: 'channel' });
                setImporting(false);
              }}
            >
              {m['resources.add_channel']()}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setEdit({ kind: 'video' });
                setImporting(false);
              }}
            >
              {m['resources.add_video']()}
            </Button>
            <Button
              variant="outline"
              onClick={() => {
                setImporting(!importing);
                setEdit(null);
              }}
            >
              {m['resources.import']()}
            </Button>
          </div>
        )}
      </header>
      {importing && (
        <ResourceImport onSuccess={refresh} close={() => setImporting(false)} />
      )}
      {edit && (
        <ResourceEditor
          key={edit.row?.id ?? edit.kind}
          edit={edit}
          channels={records.filter(
            (r) =>
              r.kind === 'channel' &&
              (r.status !== 'retired' || r.id === edit.row?.channelId)
          )}
          publish={publish}
          close={() => setEdit(null)}
          save={(item, status) =>
            save.mutateAsync({ item, status, version: edit.row?.version })
          }
        />
      )}
      <div className="flex flex-wrap gap-3">
        <label className="space-y-1 text-sm font-medium">
          <span>{m['resources.search']()}</span>
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={m['resources.search_placeholder']()}
          />
        </label>
        <label className="space-y-1 text-sm font-medium">
          <span>{m['resources.status']()}</span>
          <select
            className={resourceSelect}
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">{m['resources.all_statuses']()}</option>
            <option value="draft">{m['resources.draft']()}</option>
            <option value="published">{m['resources.published']()}</option>
            <option value="retired">{m['resources.retired']()}</option>
          </select>
        </label>
      </div>
      {query.isPending && <p>{m['resources.loading']()}</p>}
      {query.isError && <p role="alert">{query.error.message}</p>}
      {query.isSuccess && !filtered.length && <p>{m['resources.empty']()}</p>}
      <ul className="divide-y rounded-lg border">
        {filtered.map((row) => (
          <li key={row.id} className="flex flex-wrap justify-between gap-3 p-4">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-2">
                <strong>{row.title}</strong>
                <Badge variant="outline">
                  {row.kind === 'channel'
                    ? m['resources.channels']()
                    : m['resources.videos']()}
                </Badge>
                <Badge variant="secondary">
                  {row.status === 'published'
                    ? m['resources.published']()
                    : row.status === 'draft'
                      ? m['resources.draft']()
                      : m['resources.retired']()}
                </Badge>
              </div>
              <p className="text-muted-foreground text-xs break-all">
                {row.slug}
              </p>
              {row.reviewedAt && (
                <p className="text-muted-foreground text-xs">
                  {m['resources.reviewed']({
                    date: row.reviewedAt.slice(0, 10),
                  })}
                </p>
              )}
            </div>
            <div className="flex flex-wrap gap-2">
              {write &&
                (row.status === 'draft' ||
                  (row.status === 'published' && publish) ||
                  (row.status === 'retired' && canRemove)) && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      setImporting(false);
                      setEdit({ row, kind: row.kind });
                    }}
                  >
                    {m['resources.edit']()}
                  </Button>
                )}
              {canRemove && row.status !== 'retired' && (
                <Button
                  variant="ghost"
                  disabled={remove.isPending}
                  onClick={() => {
                    if (window.confirm(m['resources.retire_confirm']()))
                      remove.mutate(row);
                  }}
                >
                  {m['resources.retire']()}
                </Button>
              )}
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function ResourceEditor({
  edit,
  channels,
  publish,
  close,
  save,
}: {
  edit: Edit;
  channels: AdminResource[];
  publish: boolean;
  close: () => void;
  save: (item: ResourceInput, status: SaveStatus) => Promise<unknown>;
}) {
  const { row, kind } = edit;
  const form = useForm({
    defaultValues: {
      id: row?.id ?? '',
      slug: row?.slug ?? '',
      title: row?.title ?? '',
      channelId: row?.channelId ?? '',
      description: row?.description ?? '',
      descriptionZh: row?.descriptionZh ?? '',
      practice: row?.practice ?? '',
      practiceZh: row?.practiceZh ?? '',
      levels: [...(row?.levels ?? [])] as string[],
      topics: [...(row?.topics ?? [])] as string[],
      skills: [...(row?.skills ?? [])] as string[],
      accent: row?.accent ?? '',
      sourceUrl: row?.sourceUrl ?? '',
      checkedOn: row?.checkedOn ?? '',
      featured: row?.featured ?? false,
      sort: String(row?.sort ?? 100),
    },
    onSubmitMeta: { status: 'draft' as SaveStatus },
    onSubmit: async ({ value, meta }) => {
      const parsed = resourceInput.safeParse({
        ...value,
        kind,
        channelId: kind === 'video' ? value.channelId : null,
        accent: value.accent || null,
        sourceUrl: value.sourceUrl.trim() || null,
        checkedOn: value.checkedOn || null,
        sort: Number(value.sort),
      });
      if (!parsed.success) {
        toast.error(
          parsed.error.issues
            .map(({ path, message }) => `${path.join('.')}: ${message}`)
            .join(' · ')
        );
        return;
      }
      // The mutation surfaces errors and keeps the editor open.
      await save(parsed.data, meta.status).catch(() => undefined);
    },
  });
  const textFields = [
    ['id', m['resources.id'](), 'text'],
    ['slug', m['resources.slug'](), 'text'],
    ['title', m['resources.title'](), 'text'],
    ['sort', m['resources.sort'](), 'number'],
    ['sourceUrl', m['resources.source'](), 'url'],
    ['checkedOn', m['resources.checked_on'](), 'date'],
  ] as const;
  const textAreas = [
    ['description', m['resources.description_en']()],
    ['descriptionZh', m['resources.description_zh']()],
    ['practice', m['resources.practice_en']()],
    ['practiceZh', m['resources.practice_zh']()],
  ] as const;
  const tags = [
    ['levels', m['resources.level'](), LEVELS],
    ['topics', m['resources.topic'](), TOPICS],
    ['skills', m['resources.skill'](), SKILLS],
  ] as const;
  return (
    <form
      className="bg-card space-y-5 rounded-xl border p-5"
      onSubmit={(event) => {
        event.preventDefault();
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        void form.handleSubmit({
          status:
            submitter?.getAttribute('value') === 'published'
              ? 'published'
              : 'draft',
        });
      }}
    >
      <h2 className="text-lg font-semibold">
        {row
          ? row.title
          : kind === 'channel'
            ? m['resources.add_channel']()
            : m['resources.add_video']()}
      </h2>
      <div className="grid gap-4 sm:grid-cols-2">
        {textFields.map(([name, label, type]) => (
          <form.Field key={name} name={name}>
            {(field) => (
              <TextField
                field={field}
                label={label}
                type={type}
                required={['id', 'slug', 'title', 'sort'].includes(name)}
                disabled={!!row && (name === 'id' || name === 'slug')}
              />
            )}
          </form.Field>
        ))}
        {kind === 'video' && (
          <form.Field name="channelId">
            {(field) => (
              <Labeled label={m['resources.parent']()}>
                <select
                  className={resourceSelect}
                  required
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                >
                  <option value="">—</option>
                  {channels.map((channel) => (
                    <option key={channel.id} value={channel.id}>
                      {channel.title}
                    </option>
                  ))}
                </select>
              </Labeled>
            )}
          </form.Field>
        )}
        <form.Field name="accent">
          {(field) => (
            <Labeled label={m['resources.accent']()}>
              <select
                className={resourceSelect}
                value={field.state.value}
                onChange={(e) => field.handleChange(e.target.value)}
              >
                <option value="">—</option>
                {ACCENTS.map((accent) => (
                  <option key={accent} value={accent}>
                    {tagLabel(accent)}
                  </option>
                ))}
              </select>
            </Labeled>
          )}
        </form.Field>
        {textAreas.map(([name, label]) => (
          <form.Field key={name} name={name}>
            {(field) => (
              <Labeled label={label}>
                <Textarea
                  value={field.state.value}
                  onChange={(e) => field.handleChange(e.target.value)}
                  rows={3}
                />
              </Labeled>
            )}
          </form.Field>
        ))}
      </div>
      {tags.map(([name, label, options]) => (
        <form.Field key={name} name={name}>
          {(field) => (
            <fieldset className="flex flex-wrap gap-x-4 gap-y-2 text-sm">
              <legend className="mb-2 font-medium">{label}</legend>
              {options.map((option) => (
                <label
                  key={option}
                  className="inline-flex items-center gap-1.5"
                >
                  <input
                    type="checkbox"
                    checked={field.state.value.includes(option)}
                    onChange={(event) => {
                      field.handleChange(
                        event.target.checked
                          ? [...field.state.value, option]
                          : field.state.value.filter(
                              (value) => value !== option
                            )
                      );
                    }}
                  />
                  {tagLabel(option)}
                </label>
              ))}
            </fieldset>
          )}
        </form.Field>
      ))}
      <form.Field name="featured">
        {(field) => (
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={field.state.value}
              onChange={(e) => field.handleChange(e.target.checked)}
            />
            {m['resources.featured']()}
          </label>
        )}
      </form.Field>
      <form.Subscribe selector={(state) => state.isSubmitting}>
        {(pending) => (
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              value="draft"
              variant={row && publish ? 'outline' : 'default'}
              disabled={pending}
            >
              {row?.status === 'retired'
                ? m['resources.restore']()
                : m['resources.save']()}
            </Button>
            {row && publish && (
              <Button type="submit" value="published" disabled={pending}>
                {m['resources.publish']()}
              </Button>
            )}
            <Button type="button" variant="ghost" onClick={close}>
              {m['resources.cancel']()}
            </Button>
          </div>
        )}
      </form.Subscribe>
    </form>
  );
}

function Labeled({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1.5 text-sm font-medium">
      <span>{label}</span>
      {children}
    </label>
  );
}

function ResourceImport({
  onSuccess,
  close,
}: {
  onSuccess: () => Promise<unknown>;
  close: () => void;
}) {
  const [json, setJson] = useState('');
  const [updateDrafts, setUpdateDrafts] = useState(false);
  const batch = useMutation({
    mutationFn: (items: unknown[]) =>
      apiPost<{ written: number; skipped: number }>(`${endpoint}/import`, {
        items,
        updateDrafts,
      }),
    onSuccess: async (result) => {
      toast.success(
        m['resources.import_result']({
          written: result.written,
          skipped: result.skipped,
        })
      );
      setJson('');
      await onSuccess();
    },
    onError: (error) => toast.error(error.message),
  });
  return (
    <form
      className="bg-card space-y-4 rounded-xl border p-5"
      onSubmit={(event) => {
        event.preventDefault();
        try {
          const items: unknown = JSON.parse(json);
          if (!Array.isArray(items)) throw new Error();
          batch.mutate(items);
        } catch {
          toast.error(m['resources.invalid_json']());
        }
      }}
    >
      <Labeled label={m['resources.import']()}>
        <Textarea
          className="font-mono"
          rows={6}
          value={json}
          onChange={(event) => setJson(event.target.value)}
          placeholder={
            '[{ "kind": "channel", "id": "UC…", "slug": "…", "title": "…" }]'
          }
          required
        />
      </Labeled>
      <p className="text-muted-foreground text-sm">
        {m['resources.import_help']()}
      </p>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={updateDrafts}
          onChange={(event) => setUpdateDrafts(event.target.checked)}
        />
        {m['resources.update_drafts']()}
      </label>
      <div className="flex gap-2">
        <Button type="submit" disabled={batch.isPending}>
          {m['resources.import']()}
        </Button>
        <Button type="button" variant="ghost" onClick={close}>
          {m['resources.cancel']()}
        </Button>
      </div>
    </form>
  );
}
