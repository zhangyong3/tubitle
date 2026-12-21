CREATE TABLE IF NOT EXISTS `system_error_group` (
  `id` text PRIMARY KEY NOT NULL,
  `fingerprint` text NOT NULL,
  `source` text NOT NULL,
  `severity` text DEFAULT 'error' NOT NULL,
  `code` text NOT NULL,
  `title` text NOT NULL,
  `sample_message` text DEFAULT '' NOT NULL,
  `sample_stack` text,
  `sample_context` text,
  `status` text DEFAULT 'open' NOT NULL,
  `occurrences` integer DEFAULT 1 NOT NULL,
  `first_seen_at` integer NOT NULL,
  `last_seen_at` integer NOT NULL,
  `last_alerted_at` integer,
  `resolved_at` integer
);
CREATE UNIQUE INDEX IF NOT EXISTS `system_error_group_fingerprint_unique` ON `system_error_group` (`fingerprint`);
CREATE INDEX IF NOT EXISTS `idx_sys_err_group_status_last_seen` ON `system_error_group` (`status`, `last_seen_at`);
CREATE INDEX IF NOT EXISTS `idx_sys_err_group_source_last_seen` ON `system_error_group` (`source`, `last_seen_at`);
CREATE INDEX IF NOT EXISTS `idx_sys_err_group_last_seen` ON `system_error_group` (`last_seen_at`);

CREATE TABLE IF NOT EXISTS `system_error_event` (
  `id` text PRIMARY KEY NOT NULL,
  `group_id` text NOT NULL REFERENCES `system_error_group`(`id`) ON DELETE CASCADE,
  `source` text NOT NULL,
  `severity` text DEFAULT 'error' NOT NULL,
  `code` text NOT NULL,
  `message` text DEFAULT '' NOT NULL,
  `context` text,
  `occurred_at` integer NOT NULL
);
CREATE INDEX IF NOT EXISTS `idx_sys_err_event_occurred_at` ON `system_error_event` (`occurred_at`);
CREATE INDEX IF NOT EXISTS `idx_sys_err_event_group_occurred` ON `system_error_event` (`group_id`, `occurred_at`);
CREATE INDEX IF NOT EXISTS `idx_sys_err_event_source_occurred` ON `system_error_event` (`source`, `occurred_at`);
