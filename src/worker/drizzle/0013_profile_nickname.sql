ALTER TABLE `profiles` ADD COLUMN `nickname` text DEFAULT 'Friend' NOT NULL CHECK (length(trim(`nickname`)) > 0);
--> statement-breakpoint
-- Existing children keep their current displayed user name.
UPDATE `profiles` SET `nickname` = CASE WHEN trim(`character_name`) <> '' THEN `character_name` ELSE 'Friend' END;
