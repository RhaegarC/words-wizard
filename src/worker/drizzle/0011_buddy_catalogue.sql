ALTER TABLE `avatars` ADD COLUMN `archived_at` integer;
--> statement-breakpoint
-- Feature 73: buddy names are catalogue-only; retire per-child custom names.
UPDATE `buddies` SET `name` = NULL;
