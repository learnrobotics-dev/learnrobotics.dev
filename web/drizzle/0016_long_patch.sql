CREATE TABLE `custom_theme` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`name` text NOT NULL,
	`kind` text NOT NULL,
	`monaco_base` text NOT NULL,
	`palette_json` text NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_custom_theme_user` ON `custom_theme` (`user_id`);--> statement-breakpoint
ALTER TABLE `user_config` ADD `favorite_light_theme` text;--> statement-breakpoint
ALTER TABLE `user_config` ADD `favorite_dark_theme` text;