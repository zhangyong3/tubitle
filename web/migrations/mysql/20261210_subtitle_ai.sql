-- Generated with drizzle-kit from the dialect schema; additive tables only.
CREATE TABLE `subtitle_translation` (
	`id` varchar(191) NOT NULL,
	`status` varchar(191) NOT NULL,
	`input` longtext NOT NULL,
	`model` longtext NOT NULL,
	`result` longtext NOT NULL,
	`progress` int NOT NULL DEFAULT 0,
	`attempts` int NOT NULL DEFAULT 0,
	`lease_token` varchar(191),
	`lease_until` timestamp(3),
	`retry_at` timestamp(3) NOT NULL,
	`created_at` timestamp(3) NOT NULL,
	`updated_at` timestamp(3) NOT NULL,
	CONSTRAINT `subtitle_translation_id` PRIMARY KEY(`id`)
);
CREATE TABLE `subtitle_translation_access` (
	`id` varchar(191) NOT NULL,
	`user_id` varchar(191) NOT NULL,
	`translation_id` varchar(191) NOT NULL,
	`charge_id` varchar(191) NOT NULL,
	`status` varchar(191) NOT NULL,
	`credits` int NOT NULL,
	`created_at` timestamp(3) NOT NULL,
	CONSTRAINT `subtitle_translation_access_id` PRIMARY KEY(`id`)
);
ALTER TABLE `subtitle_translation_access` ADD CONSTRAINT `subtitle_translation_access_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;
CREATE INDEX `idx_subtitle_translation_pending` ON `subtitle_translation` (`status`,`retry_at`);
CREATE INDEX `idx_subtitle_access_job` ON `subtitle_translation_access` (`translation_id`,`status`);
