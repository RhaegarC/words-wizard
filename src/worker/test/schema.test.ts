import { readFileSync, readdirSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"

import { getTableConfig } from "drizzle-orm/sqlite-core"
import { describe, expect, it } from "vitest"

import {
  avatarStages,
  avatars,
  badgeContent,
  buddies,
  challengeSessions,
  coinAwards,
  contentMeta,
  examAttempts,
  metricEvents,
  metrics,
  ownedCards,
  packIntroductions,
  packWords,
  packs,
  profiles,
  progress,
  sessionMetrics,
  sessions,
  shopItems,
  topicExamProgress,
  topics,
  users,
  words,
} from "../db/schema"

/**
 * Model tier: the ORM's model and the SQL committed for it, compared without
 * opening a connection. It catches a schema edited in one place and not the
 * other in under a second; the database tier proves the engine accepts it.
 */

const drizzleDir = fileURLToPath(new URL("../drizzle", import.meta.url))

function columnNames(table: Parameters<typeof getTableConfig>[0]) {
  return getTableConfig(table).columns.map((column) => column.name)
}

describe("content model", () => {
  it("declares the seven content tables", () => {
    expect(
      [
        contentMeta,
        topics,
        packs,
        words,
        packWords,
        avatars,
        avatarStages,
      ].map((table) => getTableConfig(table).name),
    ).toEqual([
      "content_meta",
      "topics",
      "packs",
      "words",
      "pack_words",
      "avatars",
      "avatar_stages",
    ])
  })

  it("keeps the word record and its nullable image", () => {
    expect(columnNames(words)).toEqual([
      "id",
      "text",
      "phonetic",
      "part_of_speech",
      "meaning_en",
      "meaning_zh",
      "definition_en",
      "definition_zh",
      "examples",
      "image",
      "emoji",
      "level",
      "tags",
      "created_at",
      "updated_at",
      "archived_at",
    ])

    expect(words.image.notNull).toBe(false)
    expect(words.archivedAt.notNull).toBe(false)
    expect(words.level.getSQLType()).toBe("integer")
  })

  it("allows nullable draft word fields and defaults level to 1", () => {
    expect(words.phonetic.notNull).toBe(false)
    expect(words.partOfSpeech.notNull).toBe(false)
    expect(words.meaningEn.notNull).toBe(false)
    expect(words.meaningZh.notNull).toBe(false)
    expect(words.definitionEn.notNull).toBe(false)
    expect(words.definitionZh.notNull).toBe(false)
    expect(words.examples.notNull).toBe(false)
    expect(words.emoji.notNull).toBe(false)
    expect(words.tags.notNull).toBe(false)
    expect(words.level.notNull).toBe(true)
    expect(words.level.default).toBe(1)
    expect(words.text.notNull).toBe(true)
  })

  it("gives topics a draft/active status defaulting to active", () => {
    expect(columnNames(topics)).toContain("status")
    expect(topics.status.notNull).toBe(true)
    expect(topics.status.default).toBe("active")
    expect(
      getTableConfig(topics)
        .checks.map((check) => check.name)
        .sort(),
    ).toEqual(["topics_status"])
  })

  it("does not model removed tables or unlock columns", () => {
    const tables = [
      contentMeta,
      topics,
      packs,
      words,
      packWords,
      avatars,
      avatarStages,
    ]

    for (const table of tables) {
      const config = getTableConfig(table)
      const columns = config.columns.map((column) => column.name)

      expect(columns).not.toContain("unlock_rule")
      expect(columns).not.toContain("word_topics")
      expect(columns).not.toContain("pack_ids")
      expect(config.name).not.toMatch(/word_topics|word_examples|artwork/)
    }
  })

  it("constrains content_meta to one row in a known dataset", () => {
    expect(
      getTableConfig(contentMeta)
        .checks.map((check) => check.name)
        .sort(),
    ).toEqual(["content_meta_dataset", "content_meta_id"])
  })

  it("adds the nullable archive flag to the buddy catalogue", () => {
    expect(columnNames(avatars)).toEqual([
      "id",
      "name",
      "name_zh",
      "color",
      "pale",
      "sort_order",
      "archived_at",
    ])
    expect(avatars.archivedAt.notNull).toBe(false)
  })

  it("adds the badge content override table with complete bilingual copy", () => {
    expect(columnNames(badgeContent)).toEqual([
      "badge_id",
      "name_en",
      "name_zh",
      "description_en",
      "description_zh",
      "image_url",
      "updated_at",
    ])
    expect(badgeContent.badgeId.primary).toBe(true)
    expect(
      getTableConfig(badgeContent).checks.map((check) => check.name),
    ).toEqual(["badge_content_copy_complete"])
  })

  it("constrains a word's level and its JSON columns", () => {
    expect(
      getTableConfig(words)
        .checks.map((check) => check.name)
        .sort(),
    ).toEqual(["words_examples_json", "words_level", "words_tags_json"])
  })

  it("keys pack_words by position and by word", () => {
    const config = getTableConfig(packWords)

    expect(config.primaryKeys).toHaveLength(1)
    expect(
      config.primaryKeys[0]?.columns.map((column) => column.name),
    ).toEqual(["pack_id", "position"])

    const unique = config.indexes.find(
      (index) => index.config.name === "pack_words_pack_word",
    )
    expect(unique?.config.unique).toBe(true)
    expect(
      unique?.config.columns.map((column) =>
        "name" in column ? column.name : String(column),
      ),
    ).toEqual(["pack_id", "word_id"])

    expect(config.checks.map((check) => check.name)).toEqual([
      "pack_words_position",
    ])
  })

  it("points every foreign key at a content table", () => {
    const targets = (table: Parameters<typeof getTableConfig>[0]) =>
      getTableConfig(table).foreignKeys.map(
        (key) => getTableConfig(key.reference().foreignTable).name,
      )

    expect(targets(packs)).toEqual(["topics"])
    expect(targets(packWords).sort()).toEqual(["packs", "words"])
    expect(targets(avatarStages)).toEqual(["avatars"])
  })
})

describe("user model", () => {
  const userTables = [
    users,
    profiles,
    buddies,
    progress,
    packIntroductions,
    metrics,
    sessions,
    sessionMetrics,
    metricEvents,
    topicExamProgress,
    examAttempts,
  ]

  /**
   * A single-column key may be declared on the column (`primaryKey()`) or as a
   * table constraint; both reach SQLite the same way, so the claim is the set
   * of identifying columns rather than which syntax declared it.
   */
  function primaryKey(table: Parameters<typeof getTableConfig>[0]) {
    const config = getTableConfig(table)
    const declared = config.primaryKeys[0]?.columns.map((column) => column.name)

    return (
      declared ??
      config.columns
        .filter((column) => column.primary)
        .map(
          (column) => column.name,
        )
    )
  }

  function foreignKeys(table: Parameters<typeof getTableConfig>[0]) {
    return getTableConfig(table).foreignKeys.map((key) => ({
      target: getTableConfig(key.reference().foreignTable).name,
      onDelete: key.onDelete,
    }))
  }

  it("declares the eleven user tables", () => {
    expect(userTables.map((table) => getTableConfig(table).name)).toEqual([
      "users",
      "profiles",
      "buddies",
      "progress",
      "pack_introductions",
      "metrics",
      "sessions",
      "session_metrics",
      "metric_events",
      "topic_exam_progress",
      "exam_attempts",
    ])
  })

  it("keys every user row by the identity it belongs to", () => {
    expect(primaryKey(users)).toEqual(["oid"])
    expect(primaryKey(profiles)).toEqual(["user_id"])
    expect(primaryKey(buddies)).toEqual(["id"])
    expect(primaryKey(progress)).toEqual(["user_id", "word_id"])
    expect(primaryKey(packIntroductions)).toEqual([
      "user_id",
      "pack_id",
      "word_id",
    ])
    expect(primaryKey(metrics)).toEqual(["user_id", "name"])
    expect(primaryKey(sessions)).toEqual(["user_id", "id"])
    expect(primaryKey(sessionMetrics)).toEqual([
      "user_id",
      "session_id",
      "name",
    ])
    expect(primaryKey(metricEvents)).toEqual(["user_id", "event_id"])
    expect(primaryKey(topicExamProgress)).toEqual(["user_id", "topic_id"])
    expect(primaryKey(examAttempts)).toEqual(["user_id", "attempt_id"])
  })

  it("stores the token-derived email on the user row", () => {
    expect(columnNames(users)).toEqual([
      "oid",
      "created_at",
      "last_seen_at",
      "email",
    ])
    expect(users.email.notNull).toBe(false)
  })

  it("stores the role and the uploaded avatar key on the profile", () => {
    expect(columnNames(profiles)).toContain("role")
    expect(columnNames(profiles)).toContain("user_avatar_key")
    expect(profiles.role.notNull).toBe(true)
    expect(profiles.role.default).toBe("user")
    expect(profiles.userAvatarKey.notNull).toBe(false)
  })

  it("stores the daily-task streak columns instead of the old streak fields", () => {
    expect(columnNames(profiles)).toEqual([
      "user_id",
      "character_name",
      "nickname",
      "avatar",
      "current_topic_id",
      "xp",
      "created_at",
      "last_practice_at",
      "completed_sessions",
      "daily_streak_count",
      "daily_best_streak",
      "daily_last_complete_date",
      "last_monthly_review_at",
      "locale",
      "role",
      "user_avatar_key",
      "coin_cents",
      "current_buddy_id",
      "double_xp_from",
      "double_xp_until",
      "double_coin_from",
      "double_coin_until",
      "daily_repair_count",
      "daily_repair_day",
    ])
    expect(profiles.nickname.notNull).toBe(true)
    expect(profiles.nickname.default).toBe("Friend")
    expect(profiles.coinCents.notNull).toBe(true)
    expect(profiles.coinCents.default).toBe(0)
    expect(profiles.dailyStreakCount.notNull).toBe(true)
    expect(profiles.dailyStreakCount.default).toBe(0)
    expect(profiles.dailyBestStreak.notNull).toBe(true)
    expect(profiles.dailyBestStreak.default).toBe(0)
    expect(profiles.dailyLastCompleteDate.notNull).toBe(false)
  })

  it("constrains the locale, role, progress status and strength, and session kind", () => {
    expect(
      getTableConfig(profiles)
        .checks.map((check) => check.name)
        .sort(),
    ).toEqual([
      "profiles_coin_cents",
      "profiles_daily_repair_count",
      "profiles_locale",
      "profiles_nickname",
      "profiles_role",
    ])

    expect(
      getTableConfig(progress)
        .checks.map((check) => check.name)
        .sort(),
    ).toEqual(["progress_status", "progress_strength"])

    expect(getTableConfig(sessions).checks.map((check) => check.name)).toEqual([
      "sessions_kind",
    ])

    expect(
      getTableConfig(topicExamProgress)
        .checks.map((check) => check.name)
        .sort(),
    ).toEqual(["topic_exam_part_count", "topic_exam_passed_parts"])
    expect(
      getTableConfig(examAttempts)
        .checks.map((check) => check.name)
        .sort(),
    ).toEqual(["exam_attempt_part", "exam_attempt_passed"])
  })

  it("cascades user-owned rows from users and never from content", () => {
    expect(
      foreignKeys(profiles).sort((left, right) =>
        left.target.localeCompare(right.target),
      ),
    ).toEqual([
      { target: "topics", onDelete: undefined },
      { target: "users", onDelete: "cascade" },
    ])
    expect(foreignKeys(buddies)).toEqual([
      { target: "users", onDelete: "cascade" },
    ])
    expect(getTableConfig(buddies).checks.map((check) => check.name)).toEqual([
      "buddies_fed_xp",
    ])
    expect(foreignKeys(metrics)).toEqual([
      { target: "users", onDelete: "cascade" },
    ])
    expect(foreignKeys(sessions)).toEqual([
      { target: "users", onDelete: "cascade" },
    ])
    expect(foreignKeys(metricEvents)).toEqual([
      { target: "users", onDelete: "cascade" },
    ])
    expect(foreignKeys(sessionMetrics)).toEqual([
      { target: "sessions", onDelete: "cascade" },
    ])
    expect(
      foreignKeys(topicExamProgress).sort((left, right) =>
        left.target.localeCompare(right.target),
      ),
    ).toEqual([
      { target: "topics", onDelete: undefined },
      { target: "users", onDelete: "cascade" },
    ])
    expect(
      foreignKeys(examAttempts).sort((left, right) =>
        left.target.localeCompare(right.target),
      ),
    ).toEqual([
      { target: "topics", onDelete: undefined },
      { target: "users", onDelete: "cascade" },
      { target: "words", onDelete: undefined },
    ])
  })

  it("declares the challenge history table and widens the session kind", () => {
    expect(getTableConfig(challengeSessions).name).toBe("challenge_sessions")
    expect(columnNames(challengeSessions)).toEqual([
      "id",
      "user_id",
      "correct_count",
      "incorrect_count",
      "duration_seconds",
      "started_at",
      "finished_at",
    ])
    expect(primaryKey(challengeSessions)).toEqual(["id"])
    expect(
      getTableConfig(challengeSessions)
        .checks.map((check) => check.name)
        .sort(),
    ).toEqual([
      "challenge_correct",
      "challenge_duration",
      "challenge_incorrect",
    ])
    expect(foreignKeys(challengeSessions)).toEqual([
      { target: "users", onDelete: "cascade" },
    ])

    const kind = getTableConfig(sessions).columns.find(
      (column) => column.name === "kind",
    ) as { enumValues?: string[] }

    expect(kind.enumValues).toEqual([
      "daily",
      "monthly",
      "free",
      "challenge",
    ])
  })

  it("cascades progress and introductions from the user, not from content", () => {
    expect(
      foreignKeys(progress).sort((left, right) =>
        left.target.localeCompare(right.target),
      ),
    ).toEqual([
      { target: "users", onDelete: "cascade" },
      { target: "words", onDelete: undefined },
    ])

    expect(
      foreignKeys(packIntroductions).sort((left, right) =>
        left.target.localeCompare(right.target),
      ),
    ).toEqual([
      { target: "packs", onDelete: undefined },
      { target: "users", onDelete: "cascade" },
      { target: "words", onDelete: undefined },
    ])
  })
})

describe("committed user migration", () => {
  const schema = readFileSync(join(drizzleDir, "0002_user_schema.sql"), "utf8")

  it("creates every user table", () => {
    for (const table of [
      "users",
      "profiles",
      "progress",
      "pack_introductions",
      "metrics",
      "sessions",
      "session_metrics",
      "metric_events",
    ]) {
      expect(schema).toMatch(new RegExp(`CREATE TABLE \`${table}\``))
    }
  })

  it("writes the checks and the user-owned cascades", () => {
    expect(schema).toContain("profiles_locale")
    expect(schema).toContain("progress_status")
    expect(schema).toContain("progress_strength")
    expect(schema).toContain("sessions_kind")
    expect(schema).toMatch(/ON DELETE cascade/i)
  })

  it("points session_metrics at the composite session key", () => {
    expect(schema).toMatch(
      /FOREIGN KEY \(\`user_id\`,\`session_id\`\) REFERENCES \`sessions\`\(\`user_id\`,\`id\`\)/,
    )
  })

  it("writes the identity columns and the role check into the DDL", () => {
    expect(schema).toMatch(/CREATE TABLE `users` \([^)]*`email` text/s)
    expect(schema).toMatch(
      /CREATE TABLE `profiles` \([^)]*`role` text DEFAULT 'user' NOT NULL/s,
    )
    expect(schema).toMatch(
      /CREATE TABLE `profiles` \([^)]*`user_avatar_key` text/s,
    )
    expect(schema).toContain(
      `CONSTRAINT "profiles_role" CHECK("profiles"."role" IN ('user', 'teacher', 'admin'))`,
    )
  })
})

describe("committed migrations", () => {
  const schema = readFileSync(
    join(drizzleDir, "0000_content_schema.sql"),
    "utf8",
  )

  it("declares the headword index case-insensitively", () => {
    expect(schema).toMatch(
      /CREATE UNIQUE INDEX `words_text_nocase` ON `words` \(`text` COLLATE NOCASE\)/,
    )
  })

  it("creates no table or column the model does not declare", () => {
    expect(schema).not.toMatch(/word_topics|word_examples|artwork/)
    expect(schema).not.toMatch(/unlock_rule|pack_ids/)
  })

  it("writes the checks the model declares into the committed SQL", () => {
    expect(schema).toContain(
      'CONSTRAINT "content_meta_id" CHECK("content_meta"."id" = 1)',
    )
    expect(schema).toContain(
      `CONSTRAINT "content_meta_dataset" CHECK("content_meta"."dataset" IN ('dev', 'final'))`,
    )
    expect(schema).toContain(
      `CONSTRAINT "words_level" CHECK("words"."level" IN (1, 2, 3))`,
    )
    expect(
      schema.match(/CONSTRAINT "words_.*_json" CHECK\(json_valid/g),
    ).toHaveLength(
      2,
    )
    expect(schema).toContain(
      `CONSTRAINT "pack_words_position" CHECK("pack_words"."position" >= 1)`,
    )
  })

  it("writes the challenge migration's kind, table, checks and cascade", () => {
    const migration = readFileSync(
      join(drizzleDir, "0006_timed_challenge.sql"),
      "utf8",
    )

    expect(migration).toContain(
      "IN ('daily', 'monthly', 'free', 'challenge')",
    )
    expect(migration).toMatch(/CREATE TABLE `challenge_sessions`/)
    expect(migration).toContain('CONSTRAINT "challenge_correct"')
    expect(migration).toContain('CONSTRAINT "challenge_incorrect"')
    expect(migration).toContain('CONSTRAINT "challenge_duration"')
    expect(migration).toMatch(/ON DELETE cascade/i)
  })

  it("writes the buddy migration's table, check, backfill and wallet reset", () => {
    const migration = readFileSync(
      join(drizzleDir, "0007_buddy_collection.sql"),
      "utf8",
    )

    expect(migration).toMatch(/CREATE TABLE `buddies`/)
    expect(migration).toContain('CONSTRAINT "buddies_fed_xp"')
    expect(migration).toMatch(/PRIMARY KEY\(`user_id`, `avatar_id`\)/)
    expect(migration).toMatch(/ON DELETE cascade/i)
    expect(migration).toMatch(/INSERT INTO `buddies`/)
    expect(migration).toContain("CASE WHEN `xp` >= 2000")
    expect(migration).toMatch(/UPDATE `profiles` SET `xp` = 0/)
  })

  it("writes the daily-task streak migration without backfilling the old fields", () => {
    const migration = readFileSync(
      join(drizzleDir, "0008_daily_task_streak.sql"),
      "utf8",
    )

    expect(migration).toMatch(/CREATE TABLE `__new_profiles`/)
    expect(migration).toContain(
      "`daily_streak_count` integer DEFAULT 0 NOT NULL",
    )
    expect(migration).toContain(
      "`daily_best_streak` integer DEFAULT 0 NOT NULL",
    )
    expect(migration).toContain("`daily_last_complete_date` text")
    expect(migration).not.toMatch(/`streak_count`/)
    expect(migration).not.toMatch(/`best_streak`/)
    expect(migration).not.toMatch(/`last_streak_date`/)
    expect(migration).toMatch(/INSERT INTO `__new_profiles`/)
    expect(migration).toMatch(/DROP TABLE `profiles`/)
    expect(migration).toMatch(/ALTER TABLE `__new_profiles` RENAME TO `profiles`/)
    expect(migration).toMatch(/profiles_locale/)
    expect(migration).toMatch(/profiles_role/)
    expect(migration).toMatch(/ON DELETE cascade/i)
  })

  it("writes the topic-draft migration with nullable word fields and status CHECK", () => {
    const migration = readFileSync(
      join(drizzleDir, "0009_topic_drafts.sql"),
      "utf8",
    )

    expect(migration).toContain(
      "ALTER TABLE `topics` ADD COLUMN `status` text DEFAULT 'active' NOT NULL CHECK (`status` IN ('draft', 'active'))",
    )
    expect(migration).toMatch(/CREATE TABLE `__new_words`/)
    expect(migration).toMatch(/`phonetic` text,/)
    expect(migration).toMatch(/`level` integer DEFAULT 1 NOT NULL/)
    expect(migration).toContain(
      'CONSTRAINT "words_examples_json" CHECK(json_valid("__new_words"."examples"))',
    )
    expect(migration).toContain(
      'CONSTRAINT "words_tags_json" CHECK(json_valid("__new_words"."tags"))',
    )
    expect(migration).toMatch(/CREATE UNIQUE INDEX `words_text_nocase`/)
    expect(migration).toMatch(/DROP TABLE `words`/)
    expect(migration).toMatch(/ALTER TABLE `__new_words` RENAME TO `words`/)
    expect(migration).toMatch(/CREATE TABLE `pack_words`/)
    expect(migration).toMatch(/CREATE TABLE `progress`/)
    expect(migration).toMatch(/CREATE TABLE `pack_introductions`/)
    expect(migration).toMatch(/CREATE TABLE `exam_attempts`/)
  })

  it("declares the shop coin, item and owned-card tables with their constraints", () => {
    expect(
      [coinAwards, shopItems, ownedCards].map(
        (table) => getTableConfig(table).name,
      ),
    ).toEqual(["coin_awards", "shop_items", "owned_cards"])

    expect(columnNames(coinAwards)).toEqual([
      "user_id",
      "day",
      "amount_cents",
      "awarded_at",
    ])
    expect(columnNames(shopItems)).toEqual([
      "id",
      "kind",
      "buddy_avatar_id",
      "title_en",
      "title_zh",
      "description_en",
      "description_zh",
      "image_url",
      "price_cents",
      "stock",
      "active",
      "created_at",
      "updated_at",
    ])
    expect(columnNames(ownedCards)).toEqual([
      "id",
      "user_id",
      "item_id",
      "kind",
      "buddy_avatar_id",
      "title_en",
      "title_zh",
      "description_en",
      "description_zh",
      "image_url",
      "price_cents",
      "purchased_at",
      "used_at",
    ])
    const pkOf = (table: Parameters<typeof getTableConfig>[0]) => {
      const config = getTableConfig(table)
      return (
        config.primaryKeys[0]?.columns.map((column) => column.name) ??
        config.columns
          .filter((column) => column.primary)
          .map((column) => column.name)
      )
    }
    const fksOf = (table: Parameters<typeof getTableConfig>[0]) =>
      getTableConfig(table).foreignKeys.map((key) => ({
        target: getTableConfig(key.reference().foreignTable).name,
        onDelete: key.onDelete,
      }))

    expect(profiles.coinCents.getSQLType()).toBe("integer")
    expect(coinAwards.amountCents.getSQLType()).toBe("integer")
    expect(shopItems.priceCents.getSQLType()).toBe("integer")
    expect(ownedCards.priceCents.getSQLType()).toBe("integer")

    expect(pkOf(coinAwards)).toEqual(["user_id", "day"])
    expect(pkOf(shopItems)).toEqual(["id"])
    expect(pkOf(ownedCards)).toEqual(["id"])
    expect(
      getTableConfig(shopItems)
        .checks.map((check) => check.name)
        .sort(),
    ).toEqual([
      "shop_items_active",
      "shop_items_egg_avatar",
      "shop_items_kind",
      "shop_items_price",
      "shop_items_stock",
    ])
    expect(
      getTableConfig(coinAwards).checks.map((check) => check.name),
    ).toEqual(["coin_award_amount"])
    expect(
      getTableConfig(ownedCards).checks.map((check) => check.name).sort(),
    ).toEqual(["owned_cards_kind", "owned_cards_price"])
    expect(fksOf(coinAwards)).toEqual([
      { target: "users", onDelete: "cascade" },
    ])
    expect(fksOf(ownedCards)).toEqual([
      { target: "users", onDelete: "cascade" },
      { target: "shop_items", onDelete: undefined },
    ])
  })

  it("writes the coin-cents migration converting all four coin columns", () => {
    const migration = readFileSync(
      join(drizzleDir, "0015_coin_cents.sql"),
      "utf8",
    )

    expect(migration).toContain(
      "CREATE TABLE `__new_profiles`",
    )
    expect(migration).toMatch(/`coins` \* 100/)
    expect(migration).toContain("CREATE TABLE `__new_coin_awards`")
    expect(migration).toMatch(/`amount` \* 100/)
    expect(migration).toContain("ALTER TABLE `shop_items` RENAME COLUMN `price_coins` TO `price_cents`")
    expect(migration).toContain("UPDATE `shop_items` SET `price_cents` = `price_cents` * 100")
    expect(migration).toContain("ALTER TABLE `owned_cards` RENAME COLUMN `price_coins` TO `price_cents`")
    expect(migration).toContain("UPDATE `owned_cards` SET `price_cents` = `price_cents` * 100")
  })

  it("writes the shop migration with the coin balance, award ledger and shop tables", () => {
    const migration = readFileSync(
      join(drizzleDir, "0010_shop_coins.sql"),
      "utf8",
    )

    expect(migration).toContain(
      "ALTER TABLE `profiles` ADD COLUMN `coins` integer DEFAULT 0 NOT NULL CHECK (`coins` >= 0)",
    )
    expect(migration).toMatch(/CREATE TABLE `coin_awards`/)
    expect(migration).toContain("PRIMARY KEY(`user_id`, `day`)")
    expect(migration).toMatch(/CREATE TABLE `shop_items`/)
    expect(migration).toMatch(/CREATE TABLE `owned_cards`/)
    expect(migration).toContain('CONSTRAINT "shop_items_price"')
    expect(migration).toContain('CONSTRAINT "shop_items_stock"')
    expect(migration).toContain('CONSTRAINT "shop_items_active"')
    expect(migration).toContain('CONSTRAINT "owned_cards_price"')
    expect(migration).toMatch(/ON DELETE cascade/i)
  })

  it("writes the buddy catalogue migration without destructive avatar rewrites", () => {
    const migration = readFileSync(
      join(drizzleDir, "0011_buddy_catalogue.sql"),
      "utf8",
    )

    expect(migration).toContain(
      "ALTER TABLE `avatars` ADD COLUMN `archived_at` integer",
    )
    expect(migration).toContain("UPDATE `buddies` SET `name` = NULL")
    expect(migration).not.toMatch(/DROP TABLE|DELETE FROM/i)
  })

  it("writes the badge content migration with the complete-copy check", () => {
    const migration = readFileSync(
      join(drizzleDir, "0012_badge_content.sql"),
      "utf8",
    )
    expect(migration).toMatch(/CREATE TABLE `badge_content`/)
    expect(migration).toContain("PRIMARY KEY NOT NULL")
    expect(migration).toContain("badge_content_copy_complete")
    expect(migration).toContain("image_url")
  })

  it("writes the care-token removal migration without the care columns", () => {
    const migration = readFileSync(
      join(drizzleDir, "0014_remove_care_tokens.sql"),
      "utf8",
    )
    const table = /CREATE TABLE `__new_profiles` \(([\s\S]*?)\n\);/.exec(
      migration,
    )?.[1] ?? ""

    for (const column of [
      "last_wake_at",
      "frozen_days",
      "care_tokens",
      "sessions_since_last_token",
    ]) {
      expect(table).not.toContain(`\`${column}\``)
    }
    for (const column of [
      "last_practice_at",
      "coins",
      "nickname",
      "daily_streak_count",
      "user_avatar_key",
    ]) {
      expect(table).toContain(`\`${column}\``)
    }
    expect(migration).toMatch(/INSERT INTO `__new_profiles`/)
    expect(migration).toMatch(/DROP TABLE `profiles`/)
    expect(migration).toMatch(/ALTER TABLE `__new_profiles` RENAME TO `profiles`/)
  })

  it("writes the nickname migration with a non-empty check and backfill", () => {
    const migration = readFileSync(
      join(drizzleDir, "0013_profile_nickname.sql"),
      "utf8",
    )

    expect(migration).toContain(
      "ALTER TABLE `profiles` ADD COLUMN `nickname` text DEFAULT 'Friend' NOT NULL CHECK (length(trim(`nickname`)) > 0)",
    )
    expect(migration).toMatch(/UPDATE `profiles` SET `nickname`/)
    expect(migration).toContain("character_name")
    expect(migration).not.toMatch(/UPDATE `buddies`|DROP TABLE|DELETE FROM/i)
  })

  it("writes the system items migration with kinds, seeds and duplicate buddies", () => {
    const migration = readFileSync(
      join(drizzleDir, "0016_system_items.sql"),
      "utf8",
    )

    expect(migration).toContain("ALTER TABLE `shop_items` ADD COLUMN `kind`")
    expect(migration).toContain("`buddy_avatar_id`")
    expect(migration).toContain("CREATE TABLE `__new_buddies`")
    expect(migration).toContain("'buddy:' || `user_id`")
    expect(migration).toContain("DROP TABLE `buddies`")
    expect(migration).toContain("current_buddy_id")
    expect(migration).toContain("system-double-xp")
    expect(migration).toContain("system-double-coin")
    expect(migration).toContain("system-streak-freeze")
    expect(migration).toContain("'buddy_egg'")
    expect(migration).toContain("FROM `avatars`")
    expect(migration).toContain("double_xp_from")
    expect(migration).toContain("daily_repair_count")
  })

  it("has a migration file for every journal entry", () => {
    const journal = JSON.parse(
      readFileSync(join(drizzleDir, "meta", "_journal.json"), "utf8"),
    ) as { entries: Array<{ tag: string }> }
    const files = new Set(readdirSync(drizzleDir))

    for (const entry of journal.entries) {
      expect(files.has(`${entry.tag}.sql`)).toBe(true)
    }
  })
})
