CREATE TABLE `dictation_sessions` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`topic_id` text NOT NULL,
	`topic_title` text NOT NULL,
	`topic_title_zh` text NOT NULL,
	`words` text NOT NULL,
	`photo_key` text NOT NULL,
	`photo_type` text NOT NULL,
	`photo_bytes` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`oid`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "dictation_photo_type" CHECK(`dictation_sessions`.`photo_type` IN ('image/jpeg', 'image/png', 'image/webp')),
	CONSTRAINT "dictation_photo_bytes" CHECK(`dictation_sessions`.`photo_bytes` > 0)
);
--> statement-breakpoint
CREATE INDEX `dictation_sessions_user` ON `dictation_sessions` (`user_id`,`created_at` DESC);
