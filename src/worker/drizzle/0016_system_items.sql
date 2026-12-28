ALTER TABLE `profiles` ADD COLUMN `current_buddy_id` text;
--> statement-breakpoint
ALTER TABLE `profiles` ADD COLUMN `double_xp_from` integer;
--> statement-breakpoint
ALTER TABLE `profiles` ADD COLUMN `double_xp_until` integer;
--> statement-breakpoint
ALTER TABLE `profiles` ADD COLUMN `double_coin_from` integer;
--> statement-breakpoint
ALTER TABLE `profiles` ADD COLUMN `double_coin_until` integer;
--> statement-breakpoint
ALTER TABLE `profiles` ADD COLUMN `daily_repair_count` integer CHECK (`daily_repair_count` IS NULL OR `daily_repair_count` >= 0);
--> statement-breakpoint
ALTER TABLE `profiles` ADD COLUMN `daily_repair_day` text;
--> statement-breakpoint
ALTER TABLE `shop_items` ADD COLUMN `kind` text DEFAULT 'card' NOT NULL CHECK (`kind` IN ('card', 'double_xp', 'double_coin', 'streak_freeze', 'buddy_egg'));
--> statement-breakpoint
ALTER TABLE `shop_items` ADD COLUMN `buddy_avatar_id` text;
--> statement-breakpoint
CREATE UNIQUE INDEX `shop_items_buddy_avatar` ON `shop_items` (`buddy_avatar_id`);
--> statement-breakpoint
ALTER TABLE `owned_cards` ADD COLUMN `kind` text DEFAULT 'card' NOT NULL CHECK (`kind` IN ('card', 'double_xp', 'double_coin', 'streak_freeze', 'buddy_egg'));
--> statement-breakpoint
ALTER TABLE `owned_cards` ADD COLUMN `buddy_avatar_id` text;
--> statement-breakpoint
CREATE TABLE `__new_buddies` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`avatar_id` text NOT NULL,
	`name` text,
	`fed_xp` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`legendary_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`oid`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "buddies_fed_xp" CHECK(`__new_buddies`.`fed_xp` >= 0)
);
--> statement-breakpoint
INSERT INTO `__new_buddies` (
	`id`, `user_id`, `avatar_id`, `name`, `fed_xp`, `created_at`, `legendary_at`
)
SELECT
	'buddy:' || `user_id` || ':' || `avatar_id`,
	`user_id`, `avatar_id`, `name`, `fed_xp`, `created_at`, `legendary_at`
FROM `buddies`;
--> statement-breakpoint
DROP TABLE `buddies`;
--> statement-breakpoint
ALTER TABLE `__new_buddies` RENAME TO `buddies`;
--> statement-breakpoint
CREATE INDEX `buddies_user` ON `buddies` (`user_id`);
--> statement-breakpoint
UPDATE `profiles`
SET `current_buddy_id` = (
	SELECT `id` FROM `buddies`
	WHERE `buddies`.`user_id` = `profiles`.`user_id`
		AND `buddies`.`avatar_id` = `profiles`.`avatar`
	LIMIT 1
);
--> statement-breakpoint
INSERT INTO `shop_items` (
	`id`, `kind`, `buddy_avatar_id`, `title_en`, `title_zh`,
	`description_en`, `description_zh`, `image_url`, `price_cents`, `stock`,
	`active`, `created_at`, `updated_at`
) VALUES
	('system-double-xp', 'double_xp', NULL, 'Double XP', '双倍经验', 'Double XP for 7 days.', '7 天内获得双倍经验。', NULL, 0, 0, 0, 0, 0),
	('system-double-coin', 'double_coin', NULL, 'Double Coins', '双倍金币', 'Double coins for 7 days.', '7 天内获得双倍金币。', NULL, 0, 0, 0, 0, 0),
	('system-streak-freeze', 'streak_freeze', NULL, 'Streak Freeze', '连胜冻结', 'Repair one missed day of your streak.', '修复连续学习中断的一天。', NULL, 0, 0, 0, 0, 0);
--> statement-breakpoint
INSERT INTO `shop_items` (
	`id`, `kind`, `buddy_avatar_id`, `title_en`, `title_zh`,
	`description_en`, `description_zh`, `image_url`, `price_cents`, `stock`,
	`active`, `created_at`, `updated_at`
)
SELECT
	'egg-' || `id`,
	'buddy_egg',
	`id`,
	`name` || ' Egg',
	`name_zh` || ' 蛋',
	'Hatch a new ' || `name` || ' buddy.',
	'孵化一只新的' || `name_zh` || '伙伴。',
	NULL,
	0,
	0,
	0,
	0,
	0
FROM `avatars`;
