CREATE TABLE `badge_content` (
	`badge_id` text PRIMARY KEY NOT NULL,
	`name_en` text,
	`name_zh` text,
	`description_en` text,
	`description_zh` text,
	`image_url` text,
	`updated_at` integer NOT NULL,
	CONSTRAINT "badge_content_copy_complete" CHECK ((`name_en` IS NULL AND `name_zh` IS NULL AND `description_en` IS NULL AND `description_zh` IS NULL) OR (`name_en` IS NOT NULL AND `name_zh` IS NOT NULL AND `description_en` IS NOT NULL AND `description_zh` IS NOT NULL AND length(trim(`name_en`)) > 0 AND length(trim(`name_zh`)) > 0 AND length(trim(`description_en`)) > 0 AND length(trim(`description_zh`)) > 0))
);
