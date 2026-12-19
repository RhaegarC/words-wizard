ALTER TABLE `topics` ADD COLUMN `status` text DEFAULT 'active' NOT NULL CHECK (`status` IN ('draft', 'active'));
--> statement-breakpoint
CREATE TABLE `__new_words` (
	`id` text PRIMARY KEY NOT NULL,
	`text` text NOT NULL,
	`phonetic` text,
	`part_of_speech` text,
	`meaning_en` text,
	`meaning_zh` text,
	`definition_en` text,
	`definition_zh` text,
	`examples` text,
	`image` text,
	`emoji` text,
	`level` integer DEFAULT 1 NOT NULL,
	`tags` text,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`archived_at` integer,
	CONSTRAINT "words_level" CHECK("__new_words"."level" IN (1, 2, 3)),
	CONSTRAINT "words_examples_json" CHECK(json_valid("__new_words"."examples")),
	CONSTRAINT "words_tags_json" CHECK(json_valid("__new_words"."tags"))
);
--> statement-breakpoint
INSERT INTO `__new_words` (
	`id`, `text`, `phonetic`, `part_of_speech`, `meaning_en`, `meaning_zh`,
	`definition_en`, `definition_zh`, `examples`, `image`, `emoji`, `level`,
	`tags`, `created_at`, `updated_at`, `archived_at`
)
SELECT
	`id`, `text`, `phonetic`, `part_of_speech`, `meaning_en`, `meaning_zh`,
	`definition_en`, `definition_zh`, `examples`, `image`, `emoji`, `level`,
	`tags`, `created_at`, `updated_at`, `archived_at`
FROM `words`;
--> statement-breakpoint
CREATE TABLE `__old_pack_words` AS SELECT `pack_id`, `word_id`, `position` FROM `pack_words`;
--> statement-breakpoint
DROP TABLE `pack_words`;
--> statement-breakpoint
CREATE TABLE `__old_progress` AS SELECT `user_id`, `word_id`, `status`, `strength`, `next_review_at`, `correct_count`, `wrong_count`, `first_seen_at`, `last_seen_at`, `mastery_xp_awarded` FROM `progress`;
--> statement-breakpoint
DROP TABLE `progress`;
--> statement-breakpoint
CREATE TABLE `__old_pack_introductions` AS SELECT `user_id`, `pack_id`, `word_id`, `introduced_at` FROM `pack_introductions`;
--> statement-breakpoint
DROP TABLE `pack_introductions`;
--> statement-breakpoint
CREATE TABLE `__old_exam_attempts` AS SELECT `user_id`, `attempt_id`, `topic_id`, `part_index`, `passed`, `missed_word_id`, `at` FROM `exam_attempts`;
--> statement-breakpoint
DROP TABLE `exam_attempts`;
--> statement-breakpoint
DROP TABLE `words`;
--> statement-breakpoint
ALTER TABLE `__new_words` RENAME TO `words`;
--> statement-breakpoint
CREATE UNIQUE INDEX `words_text_nocase` ON `words` (`text` COLLATE NOCASE);
--> statement-breakpoint
CREATE TABLE `pack_words` (
	`pack_id` text NOT NULL,
	`word_id` text NOT NULL,
	`position` integer NOT NULL,
	PRIMARY KEY(`pack_id`, `position`),
	FOREIGN KEY (`pack_id`) REFERENCES `packs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`word_id`) REFERENCES `words`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "pack_words_position" CHECK("pack_words"."position" >= 1)
);
--> statement-breakpoint
INSERT INTO `pack_words` (`pack_id`, `word_id`, `position`) SELECT `pack_id`, `word_id`, `position` FROM `__old_pack_words`;
--> statement-breakpoint
DROP TABLE `__old_pack_words`;
--> statement-breakpoint
CREATE UNIQUE INDEX `pack_words_pack_word` ON `pack_words` (`pack_id`,`word_id`);
--> statement-breakpoint
CREATE INDEX `pack_words_word` ON `pack_words` (`word_id`);
--> statement-breakpoint
CREATE TABLE `progress` (
	`user_id` text NOT NULL,
	`word_id` text NOT NULL,
	`status` text NOT NULL,
	`strength` real NOT NULL,
	`next_review_at` integer NOT NULL,
	`correct_count` integer NOT NULL,
	`wrong_count` integer NOT NULL,
	`first_seen_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`mastery_xp_awarded` integer NOT NULL,
	PRIMARY KEY(`user_id`, `word_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`oid`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`word_id`) REFERENCES `words`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "progress_status" CHECK("progress"."status" IN ('new', 'learning', 'mastered')),
	CONSTRAINT "progress_strength" CHECK("progress"."strength" >= 0 AND "progress"."strength" <= 1)
);
--> statement-breakpoint
INSERT INTO `progress` (`user_id`, `word_id`, `status`, `strength`, `next_review_at`, `correct_count`, `wrong_count`, `first_seen_at`, `last_seen_at`, `mastery_xp_awarded`)
SELECT `user_id`, `word_id`, `status`, `strength`, `next_review_at`, `correct_count`, `wrong_count`, `first_seen_at`, `last_seen_at`, `mastery_xp_awarded` FROM `__old_progress`;
--> statement-breakpoint
DROP TABLE `__old_progress`;
--> statement-breakpoint
CREATE TABLE `pack_introductions` (
	`user_id` text NOT NULL,
	`pack_id` text NOT NULL,
	`word_id` text NOT NULL,
	`introduced_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `pack_id`, `word_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`oid`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`pack_id`) REFERENCES `packs`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`word_id`) REFERENCES `words`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
INSERT INTO `pack_introductions` (`user_id`, `pack_id`, `word_id`, `introduced_at`)
SELECT `user_id`, `pack_id`, `word_id`, `introduced_at` FROM `__old_pack_introductions`;
--> statement-breakpoint
DROP TABLE `__old_pack_introductions`;
--> statement-breakpoint
CREATE TABLE `exam_attempts` (
	`user_id` text NOT NULL,
	`attempt_id` text NOT NULL,
	`topic_id` text NOT NULL,
	`part_index` integer NOT NULL,
	`passed` integer NOT NULL,
	`missed_word_id` text,
	`at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `attempt_id`),
	FOREIGN KEY (`user_id`) REFERENCES `users`(`oid`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`topic_id`) REFERENCES `topics`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`missed_word_id`) REFERENCES `words`(`id`) ON UPDATE no action ON DELETE no action,
	CONSTRAINT "exam_attempt_passed" CHECK("exam_attempts"."passed" IN (0, 1)),
	CONSTRAINT "exam_attempt_part" CHECK("exam_attempts"."part_index" >= 0)
);
--> statement-breakpoint
INSERT INTO `exam_attempts` (`user_id`, `attempt_id`, `topic_id`, `part_index`, `passed`, `missed_word_id`, `at`)
SELECT `user_id`, `attempt_id`, `topic_id`, `part_index`, `passed`, `missed_word_id`, `at` FROM `__old_exam_attempts`;
--> statement-breakpoint
DROP TABLE `__old_exam_attempts`;
--> statement-breakpoint
CREATE INDEX `exam_attempts_topic` ON `exam_attempts` (`user_id`,`topic_id`);
