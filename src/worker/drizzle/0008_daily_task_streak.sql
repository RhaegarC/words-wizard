CREATE TABLE `__new_profiles` (
	`user_id` text PRIMARY KEY NOT NULL,
	`character_name` text NOT NULL,
	`avatar` text NOT NULL,
	`current_topic_id` text,
	`xp` integer NOT NULL,
	`created_at` integer NOT NULL,
	`last_practice_at` integer NOT NULL,
	`last_wake_at` integer,
	`frozen_days` integer NOT NULL,
	`care_tokens` integer NOT NULL,
	`sessions_since_last_token` integer NOT NULL,
	`completed_sessions` integer NOT NULL,
	`daily_streak_count` integer DEFAULT 0 NOT NULL,
	`daily_best_streak` integer DEFAULT 0 NOT NULL,
	`daily_last_complete_date` text,
	`last_monthly_review_at` integer,
	`locale` text NOT NULL,
	`role` text DEFAULT 'user' NOT NULL,
	`user_avatar_key` text,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`oid`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`current_topic_id`) REFERENCES `topics`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "profiles_locale" CHECK("__new_profiles"."locale" IN ('en', 'zh')),
	CONSTRAINT "profiles_role" CHECK("__new_profiles"."role" IN ('user', 'teacher', 'admin'))
);
--> statement-breakpoint
INSERT INTO `__new_profiles` (
	`user_id`, `character_name`, `avatar`, `current_topic_id`, `xp`, `created_at`,
	`last_practice_at`, `last_wake_at`, `frozen_days`, `care_tokens`,
	`sessions_since_last_token`, `completed_sessions`, `last_monthly_review_at`,
	`locale`, `role`, `user_avatar_key`
)
SELECT
	`user_id`, `character_name`, `avatar`, `current_topic_id`, `xp`, `created_at`,
	`last_practice_at`, `last_wake_at`, `frozen_days`, `care_tokens`,
	`sessions_since_last_token`, `completed_sessions`, `last_monthly_review_at`,
	`locale`, `role`, `user_avatar_key`
FROM `profiles`;
--> statement-breakpoint
DROP TABLE `profiles`;
--> statement-breakpoint
ALTER TABLE `__new_profiles` RENAME TO `profiles`;
