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
	`coin_cents` integer DEFAULT 0 NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`oid`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`current_topic_id`) REFERENCES `topics`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "profiles_locale" CHECK("__new_profiles"."locale" IN ('en', 'zh')),
	CONSTRAINT "profiles_role" CHECK("__new_profiles"."role" IN ('user', 'teacher', 'admin')),
	CONSTRAINT "profiles_coin_cents" CHECK("__new_profiles"."coin_cents" >= 0),
	CONSTRAINT "profiles_nickname" CHECK(length(trim("__new_profiles"."nickname")) > 0)
);
--> statement-breakpoint
INSERT INTO `__new_profiles` (
	`user_id`, `character_name`, `nickname`, `avatar`, `current_topic_id`, `xp`,
	`created_at`, `last_practice_at`, `completed_sessions`, `daily_streak_count`,
	`daily_best_streak`, `daily_last_complete_date`, `last_monthly_review_at`,
	`locale`, `role`, `user_avatar_key`, `coin_cents`
)
SELECT
	`user_id`, `character_name`, `nickname`, `avatar`, `current_topic_id`, `xp`,
	`created_at`, `last_practice_at`, `completed_sessions`, `daily_streak_count`,
	`daily_best_streak`, `daily_last_complete_date`, `last_monthly_review_at`,
	`locale`, `role`, `user_avatar_key`, `coins` * 100
FROM `profiles`;
--> statement-breakpoint
DROP TABLE `profiles`;
--> statement-breakpoint
ALTER TABLE `__new_profiles` RENAME TO `profiles`;
--> statement-breakpoint
CREATE TABLE `__new_coin_awards` (
	`user_id` text NOT NULL,
	`day` text NOT NULL,
	`amount_cents` integer NOT NULL,
	`awarded_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `day`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`oid`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "coin_award_amount" CHECK("__new_coin_awards"."amount_cents" > 0)
);
--> statement-breakpoint
INSERT INTO `__new_coin_awards` (`user_id`, `day`, `amount_cents`, `awarded_at`)
SELECT `user_id`, `day`, `amount` * 100, `awarded_at` FROM `coin_awards`;
--> statement-breakpoint
DROP TABLE `coin_awards`;
--> statement-breakpoint
ALTER TABLE `__new_coin_awards` RENAME TO `coin_awards`;
--> statement-breakpoint
ALTER TABLE `shop_items` RENAME COLUMN `price_coins` TO `price_cents`;
--> statement-breakpoint
UPDATE `shop_items` SET `price_cents` = `price_cents` * 100;
--> statement-breakpoint
ALTER TABLE `owned_cards` RENAME COLUMN `price_coins` TO `price_cents`;
--> statement-breakpoint
UPDATE `owned_cards` SET `price_cents` = `price_cents` * 100;
