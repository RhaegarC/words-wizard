ALTER TABLE `profiles` ADD COLUMN `coins` integer DEFAULT 0 NOT NULL CHECK (`coins` >= 0);
--> statement-breakpoint
CREATE TABLE `coin_awards` (
	`user_id` text NOT NULL,
	`day` text NOT NULL,
	`amount` integer DEFAULT 1 NOT NULL,
	`awarded_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `day`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`oid`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT "coin_award_amount" CHECK("coin_awards"."amount" = 1)
);
--> statement-breakpoint
CREATE TABLE `shop_items` (
	`id` text PRIMARY KEY NOT NULL,
	`title_en` text NOT NULL,
	`title_zh` text NOT NULL,
	`description_en` text NOT NULL,
	`description_zh` text NOT NULL,
	`image_url` text,
	`price_coins` integer NOT NULL,
	`stock` integer NOT NULL,
	`active` integer DEFAULT 1 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	CONSTRAINT "shop_items_price" CHECK("shop_items"."price_coins" >= 0),
	CONSTRAINT "shop_items_stock" CHECK("shop_items"."stock" >= 0),
	CONSTRAINT "shop_items_active" CHECK("shop_items"."active" IN (0, 1))
);
--> statement-breakpoint
CREATE TABLE `owned_cards` (
	`id` text PRIMARY KEY NOT NULL,
	`user_id` text NOT NULL,
	`item_id` text NOT NULL,
	`title_en` text NOT NULL,
	`title_zh` text NOT NULL,
	`description_en` text NOT NULL,
	`description_zh` text NOT NULL,
	`image_url` text,
	`price_coins` integer NOT NULL,
	`purchased_at` integer NOT NULL,
	`used_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`oid`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`item_id`) REFERENCES `shop_items`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "owned_cards_price" CHECK("owned_cards"."price_coins" >= 0)
);
--> statement-breakpoint
CREATE INDEX `owned_cards_user` ON `owned_cards` (`user_id`,`purchased_at` DESC);
