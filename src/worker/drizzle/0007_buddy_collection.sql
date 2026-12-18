CREATE TABLE `buddies` (
	`user_id` text NOT NULL,
	`avatar_id` text NOT NULL,
	`name` text,
	`fed_xp` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`legendary_at` integer,
	PRIMARY KEY(`user_id`, `avatar_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`oid`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "buddies_fed_xp" CHECK(`buddies`.`fed_xp` >= 0)
);
--> statement-breakpoint
INSERT INTO `buddies` (`user_id`, `avatar_id`, `name`, `fed_xp`, `created_at`, `legendary_at`)
SELECT `user_id`, `avatar`, `character_name`, `xp`, `created_at`,
	CASE WHEN `xp` >= 2000 THEN `created_at` ELSE NULL END
FROM `profiles`;
--> statement-breakpoint
UPDATE `profiles` SET `xp` = 0;
