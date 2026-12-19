CREATE INDEX IF NOT EXISTS `idx_subtitle_access_status_job` ON `subtitle_translation_access` (`status`,`translation_id`);
CREATE INDEX IF NOT EXISTS `idx_subtitle_access_user_status` ON `subtitle_translation_access` (`user_id`,`status`);
