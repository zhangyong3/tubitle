import {
  authenticateAdmin,
  checkSessionOrigin,
  requirePermission,
} from '@/server/admin/auth';
import { adminErrorResponse } from '@/server/admin/execute';
import { AdminError } from '@/server/admin/types';
import { z } from 'zod';

import {
  createDraft,
  getAdminResource,
  importResourceDrafts,
  listAdminResources,
  retireResource,
  updateResource,
} from '@/modules/resources/service';
import {
  isReviewable,
  RESOURCE_PERMISSIONS as perms,
  resourceInput,
} from '@/lib/resources';
import { respData } from '@/lib/resp';

const revision = z.number().int().positive();
const update = z.object({
  item: resourceInput,
  version: revision,
  status: z.enum(['draft', 'published']),
});
const bulk = z.object({
  items: z.array(resourceInput).min(1).max(100),
  updateDrafts: z.boolean().default(false),
});

async function input(request: Request) {
  // Read only after the permission check. Cap bytes even for chunked requests.
  const stream = request.body?.getReader();
  const decoder = new TextDecoder();
  let contents = '';
  let bytes = 0;
  if (!stream) throw new AdminError('JSON body required', 400);
  while (true) {
    const { done, value } = await stream.read();
    if (done) break;
    bytes += value.byteLength;
    if (bytes > 512_000) {
      await stream.cancel();
      throw new AdminError('Import is too large', 413);
    }
    contents += decoder.decode(value, { stream: true });
  }
  try {
    return JSON.parse(contents + decoder.decode()) as unknown;
  } catch {
    throw new AdminError('Invalid JSON', 400);
  }
}

function writeError(error: unknown): never {
  const detail = [error, error instanceof Error ? error.cause : null]
    .map(String)
    .join(' ');
  if (/UNIQUE constraint|FOREIGN KEY constraint/i.test(detail))
    throw new AdminError(
      'Duplicate slug or missing parent channel. No batch changes were saved.',
      409
    );
  throw error;
}

export async function handleResourceAdmin(request: Request, importing = false) {
  try {
    const actor = await authenticateAdmin(request);
    requirePermission(actor, 'admin.access');
    checkSessionOrigin(request, actor);

    if (request.method === 'GET') {
      requirePermission(actor, perms.read);
      return respData(await listAdminResources(), {
        headers: { 'Cache-Control': 'no-store' },
      });
    }
    if (request.method === 'DELETE') {
      requirePermission(actor, perms.delete);
      const { id, version } = z
        .object({
          id: z.string().min(1).max(40),
          version: z.coerce.number().int().positive(),
        })
        .parse(Object.fromEntries(new URL(request.url).searchParams));
      if (!(await retireResource(id, version)))
        throw new AdminError('Resource changed or no longer exists', 409);
      return respData({ id });
    }

    requirePermission(actor, perms.write);
    const body = await input(request);
    if (importing) {
      const { items, updateDrafts } = bulk.parse(body);
      return respData(
        await importResourceDrafts(items, updateDrafts).catch(writeError)
      );
    }
    if (request.method === 'POST') {
      const row = await createDraft(resourceInput.parse(body)).catch(
        writeError
      );
      if (!row)
        throw new AdminError(
          'A resource with this YouTube ID or slug already exists',
          409
        );
      return respData(row, { status: 201 });
    }

    const { item, version, status } = update.parse(body);
    const previous = await getAdminResource(item.id);
    if (!previous) throw new AdminError('Resource not found', 404);
    if (previous.status === 'published' || status === 'published')
      requirePermission(actor, perms.publish);
    if (previous.status === 'retired') requirePermission(actor, perms.delete);
    if (item.kind !== previous.kind || item.slug !== previous.slug)
      throw new AdminError('YouTube identity and URL slug are permanent', 400);
    if (version !== previous.version)
      throw new AdminError('Resource changed. Reload before saving.', 409);
    if (status === 'published') {
      if (
        !isReviewable(item) ||
        item.checkedOn! > new Date().toISOString().slice(0, 10)
      )
        throw new AdminError(
          'Add a source, verification date, description and practice guidance before publishing',
          400
        );
      if (
        item.channelId &&
        (await getAdminResource(item.channelId))?.status !== 'published'
      )
        throw new AdminError('Publish the parent channel first', 409);
    }
    const row = await updateResource(
      item,
      previous,
      status,
      actor.userId
    ).catch(writeError);
    if (!row)
      throw new AdminError('Resource changed. Reload before saving.', 409);
    return respData(row);
  } catch (error) {
    return adminErrorResponse(error);
  }
}
