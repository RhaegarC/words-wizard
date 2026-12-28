CREATE TABLE `__new_profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`character_name` text NOT NULL,
	`nickname` text DEFAULT 'Friend' NOT NULL,
	`avatar` text NOT NULL,
	`current_topic_id` text,
	`xp` integer NOT NULL,
	`created_at` integer NOT NULL,
	`last_practice_at` integer NOT NULL,
	`completed_sessions` integer NOT NULL,
	`daily_streak_count` integer DEFAULT 0 NOT NULL,
	`daily_best_streak` integer DEFAULT 0 NOT NULL,
	`daily_last_complete_date` text,
	`last_monthly_review_at` integer,
	`locale` text NOT NULL,
	`role` text DEFAULT 'user' NOT NULL,
	`user_avatar_key` text,
	`coins` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`oid`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`current_topic_id`) REFERENCES `topics`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "profiles_locale" CHECK("__new_profiles"."locale" IN ('en', 'zh')),
	CONSTRAINT "profiles_role" CHECK("__new_profiles"."role" IN ('user', 'teacher', 'admin')),
	CONSTRAINT "profiles_coins" CHECK("__new_profiles"."coins" >= 0),
	CONSTRAINT "profiles_nickname" CHECK(length(trim("__new_profiles"."nickname")) > 0)
);
--> statement-breakpoint
INSERT INTO `__new_profiles` (
	`user_id`, `character_name`, `nickname`, `avatar`, `current_topic_id`, `xp`,
	`created_at`, `last_practice_at`, `completed_sessions`, `daily_streak_count`,
	`daily_best_streak`, `daily_last_complete_date`, `last_monthly_review_at`,
	`locale`, `role`, `user_avatar_key`, `coins`
)
SELECT
	`user_id`, `character_name`, `nickname`, `avatar`, `current_topic_id`, `xp`,
	`created_at`, `last_practice_at`, `completed_sessions`, `daily_streak_count`,
	`daily_best_streak`, `daily_last_complete_date`, `last_monthly_review_at`,
	`locale`, `role`, `user_avatar_key`, `coins`
FROM `profiles`;
--> statement-breakpoint
DROP TABLE `profiles`;
--> statement-breakpoint
ALTER TABLE `__new_profiles` RENAME TO `profiles`;
