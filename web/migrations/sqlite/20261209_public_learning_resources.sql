CREATE TABLE IF NOT EXISTS public_learning_resource (
  id TEXT PRIMARY KEY NOT NULL,
  kind TEXT NOT NULL,
  slug TEXT NOT NULL UNIQUE,
  channel_id TEXT REFERENCES public_learning_resource(id),
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  description_zh TEXT NOT NULL,
  practice TEXT NOT NULL,
  practice_zh TEXT NOT NULL,
  levels TEXT NOT NULL,
  topics TEXT NOT NULL,
  skills TEXT NOT NULL,
  accent TEXT,
  source_url TEXT,
  checked_on TEXT,
  status TEXT NOT NULL,
  featured INTEGER NOT NULL,
  sort INTEGER NOT NULL,
  reviewed_by TEXT,
  reviewed_at TEXT,
  version INTEGER NOT NULL DEFAULT 1,
  CONSTRAINT public_resource_kind CHECK (
    (kind = 'channel' AND channel_id IS NULL) OR
    (kind = 'video' AND channel_id IS NOT NULL)
  ),
  CONSTRAINT public_resource_status CHECK (status IN ('draft', 'published', 'retired')),
  CONSTRAINT public_resource_review CHECK (
    status != 'published' OR (
      source_url IS NOT NULL AND checked_on IS NOT NULL AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL
    )
  )
);
CREATE INDEX IF NOT EXISTS idx_public_resource_listing ON public_learning_resource(status, kind, sort);
CREATE INDEX IF NOT EXISTS idx_public_resource_channel ON public_learning_resource(channel_id);

INSERT INTO permission (id, code, resource, action, title, description)
VALUES
  ('resource-read', 'admin.resources.read', 'resources', 'read', 'Read public learning resources', 'View drafts and published resources'),
  ('resource-write', 'admin.resources.write', 'resources', 'write', 'Edit public learning resources', 'Create, edit and import resource drafts'),
  ('resource-publish', 'admin.resources.publish', 'resources', 'publish', 'Publish public learning resources', 'Review, publish and unpublish resources'),
  ('resource-delete', 'admin.resources.delete', 'resources', 'delete', 'Remove public learning resources', 'Remove and restore resources')
ON CONFLICT(code) DO NOTHING;

INSERT INTO role_permission (id, role_id, permission_id)
SELECT 'resource:' || role.id || ':' || permission.id, role.id, permission.id
FROM role CROSS JOIN permission
WHERE role.name = 'admin'
  AND permission.code IN ('admin.resources.read', 'admin.resources.write', 'admin.resources.publish', 'admin.resources.delete')
  AND NOT EXISTS (
    SELECT 1 FROM role_permission WHERE role_id = role.id AND permission_id = permission.id
  )
ON CONFLICT(id) DO NOTHING;
