ALTER TABLE `user_config` DROP COLUMN `monaco_theme`;--> statement-breakpoint
ALTER TABLE `user_config` ADD `theme_kind` text;
