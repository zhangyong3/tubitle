ALTER TABLE `learning_record` ADD COLUMN `source_type` text NOT NULL DEFAULT 'youtube';
ALTER TABLE `learning_record` ADD COLUMN `source_url` text;
ALTER TABLE `learning_record` ADD COLUMN `source_locator` text;
ALTER TABLE `learning_record` ADD COLUMN `context_paragraph` text;
