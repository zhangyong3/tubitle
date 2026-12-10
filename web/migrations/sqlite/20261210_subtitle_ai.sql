-- Generated with drizzle-kit from the dialect schema; additive tables only.
CREATE TABLE `subtitle_translation` (
	`id` text PRIMARY KEY NOT NULL,
	`status` text NOT NULL,
	`input` text NOT NULL,
	`model` text NOT NULL,
	`result` text DEFAULT '[]' NOT NULL,
	`progress` integer DEFAULT 0 NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`lease_token` text,
	`lease_until` integer,
	`retry_at` integer NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
CREATE INDEX `idx_subtitle_translation_pending` ON `subtitle_translation` (`status`,`retry_at`);
CREATE TABLE `subtitle_translation_access` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`translation_id` text NOT NULL,
	`charge_id` text NOT NULL,
	`status` text NOT NULL,
	`credits` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
CREATE INDEX `idx_subtitle_access_job` ON `subtitle_translation_access` (`translation_id`,`status`);
