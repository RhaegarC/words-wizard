import { sql } from "drizzle-orm"
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core"

/**
 * D1 schema for the Worker. Feature 22 owns the content tables; feature 23
 * adds the user tables. Migrations are generated into `worker/drizzle/` with
 * `drizzle-kit generate` and applied by `wrangler d1 migrations apply`.
 *
 * Ids are immutable slugs and are never reused. Removal is `archived_at`, so
 * an in-flight session commit that names a row stays valid.
 */

/** The one row that tells the API which dataset and version is live. */
export const contentMeta = sqliteTable(
  "content_meta",
  {
    id: integer("id").primaryKey(),
    schemaVersion: integer("schema_version").notNull(),
    dataset: text("dataset", { enum: ["dev", "final"] }).notNull(),
    contentVersion: text("content_version").notNull(),
  },
  (table) => [
    check("content_meta_id", sql`${table.id} = 1`),
    check("content_meta_dataset", sql`${table.dataset} IN ('dev', 'final')`),
  ],
)

export const topics = sqliteTable("topics", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  titleZh: text("title_zh").notNull(),
  icon: text("icon").notNull(),
  description: text("description").notNull(),
  descriptionZh: text("description_zh").notNull(),
  sortOrder: integer("sort_order").notNull(),
  createdAt: integer("created_at").notNull(),
  updatedAt: integer("updated_at").notNull(),
  archivedAt: integer("archived_at"),
  /** Feature 61: new topics are drafts until activated; existing rows active. */
  status: text("status", { enum: ["draft", "active"] })
    .notNull()
    .default("active"),
}, (table) => [
  check("topics_status", sql`${table.status} IN ('draft', 'active')`),
])

export const packs = sqliteTable(
  "packs",
  {
    id: text("id").primaryKey(),
    topicId: text("topic_id")
      .notNull()
      .references(() => topics.id),
    title: text("title").notNull(),
    titleZh: text("title_zh").notNull(),
    sortOrder: integer("sort_order").notNull(),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    archivedAt: integer("archived_at"),
  },
  (table) => [index("packs_topic").on(table.topicId)],
)

export const words = sqliteTable(
  "words",
  {
    id: text("id").primaryKey(),
    text: text("text").notNull(),
    // Feature 61: nullable while a draft word's fields are still missing.
    phonetic: text("phonetic"),
    partOfSpeech: text("part_of_speech"),
    meaningEn: text("meaning_en"),
    meaningZh: text("meaning_zh"),
    definitionEn: text("definition_en"),
    definitionZh: text("definition_zh"),
    /** `[{ en, zh }]`, at least one on active words. */
    examples: text("examples"),
    /** R2 URL once artwork exists; null until then. */
    image: text("image"),
    /** Transitional tile fallback while `image` is null. */
    emoji: text("emoji"),
    level: integer("level").notNull().default(1),
    /** JSON string array; `["abstract"]` marks an abstract/emotional word. */
    tags: text("tags"),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
    archivedAt: integer("archived_at"),
  },
  (table) => [
    check("words_level", sql`${table.level} IN (1, 2, 3)`),
    check("words_examples_json", sql`json_valid(${table.examples})`),
    check("words_tags_json", sql`json_valid(${table.tags})`),
    uniqueIndex("words_text_nocase").on(table.text),
  ],
)

export const packWords = sqliteTable(
  "pack_words",
  {
    packId: text("pack_id")
      .notNull()
      .references(() => packs.id),
    wordId: text("word_id")
      .notNull()
      .references(() => words.id),
    position: integer("position").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.packId, table.position] }),
    uniqueIndex("pack_words_pack_word").on(table.packId, table.wordId),
    check("pack_words_position", sql`${table.position} >= 1`),
    index("pack_words_word").on(table.wordId),
  ],
)

export const avatars = sqliteTable("avatars", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  nameZh: text("name_zh").notNull(),
  color: text("color").notNull(),
  pale: text("pale").notNull(),
  sortOrder: integer("sort_order").notNull(),
  /** Feature 73: null is active/selectable; a timestamp is inactive/archived. */
  archivedAt: integer("archived_at"),
})

export const avatarStages = sqliteTable(
  "avatar_stages",
  {
    avatarId: text("avatar_id")
      .notNull()
      .references(() => avatars.id),
    stage: text("stage").notNull(),
    file: text("file").notNull(),
  },
  (table) => [primaryKey({ columns: [table.avatarId, table.stage] })],
)

/** Feature 74: optional admin-managed copy/image overrides for fixed badges. */
export const badgeContent = sqliteTable(
  "badge_content",
  {
    badgeId: text("badge_id").primaryKey(),
    nameEn: text("name_en"),
    nameZh: text("name_zh"),
    descriptionEn: text("description_en"),
    descriptionZh: text("description_zh"),
    imageUrl: text("image_url"),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check(
      "badge_content_copy_complete",
      sql`(${table.nameEn} IS NULL AND ${table.nameZh} IS NULL AND ${table.descriptionEn} IS NULL AND ${table.descriptionZh} IS NULL) OR (${table.nameEn} IS NOT NULL AND ${table.nameZh} IS NOT NULL AND ${table.descriptionEn} IS NOT NULL AND ${table.descriptionZh} IS NOT NULL AND length(trim(${table.nameEn})) > 0 AND length(trim(${table.nameZh})) > 0 AND length(trim(${table.descriptionEn})) > 0 AND length(trim(${table.descriptionZh})) > 0)`,
    ),
  ],
)

/* ------------------------------------------------------------------------- *
 * User data (feature 23)
 *
 * Every user-owned row cascades from `users`; content rows never cascade,
 * because content is archived rather than deleted. Identity is the Entra
 * `oid`, and no route accepts a user id in its body or path.
 * ------------------------------------------------------------------------- */

export const users = sqliteTable("users", {
  oid: text("oid").primaryKey(),
  createdAt: integer("created_at").notNull(),
  lastSeenAt: integer("last_seen_at").notNull(),
  /** Token-derived; null when the claims carried no usable address. */
  email: text("email"),
})

export const profiles = sqliteTable(
  "profiles",
  {
    userId: text("user_id")
      .primaryKey()
      .references(() => users.oid, { onDelete: "cascade" }),
    characterName: text("character_name").notNull(),
    /** Feature 76: user-owned nickname; character_name stays compatibility-only. */
    nickname: text("nickname").notNull().default("Friend"),
    avatar: text("avatar").notNull(),
    currentTopicId: text("current_topic_id").references(() => topics.id),
    xp: integer("xp").notNull(),
    createdAt: integer("created_at").notNull(),
    lastPracticeAt: integer("last_practice_at").notNull(),
    completedSessions: integer("completed_sessions").notNull(),
    /** Feature 60: current daily-task streak and its UTC+8 complete day. */
    dailyStreakCount: integer("daily_streak_count").notNull().default(0),
    dailyBestStreak: integer("daily_best_streak").notNull().default(0),
    dailyLastCompleteDate: text("daily_last_complete_date"),
    lastMonthlyReviewAt: integer("last_monthly_review_at"),
    locale: text("locale", { enum: ["en", "zh"] }).notNull(),
    /** Token-derived; defaults to the least-privileged role. */
    role: text("role", { enum: ["user", "teacher", "admin"] })
      .notNull()
      .default("user"),
    /** R2 key of the uploaded photo; null until one exists. */
    userAvatarKey: text("user_avatar_key"),
    /** Feature 72/79: separate classroom-reward coin balance stored as integer cents. */
    coinCents: integer("coin_cents").notNull().default(0),
    /** Feature 81: current buddy instance (duplicates may share an avatar). */
    currentBuddyId: text("current_buddy_id"),
    /** Feature 81: active boost windows in UTC epoch ms. */
    doubleXpFrom: integer("double_xp_from"),
    doubleXpUntil: integer("double_xp_until"),
    doubleCoinFrom: integer("double_coin_from"),
    doubleCoinUntil: integer("double_coin_until"),
    /** Feature 81: pre-break streak count retained for a same-day freeze. */
    dailyRepairCount: integer("daily_repair_count"),
    dailyRepairDay: text("daily_repair_day"),
  },
  (table) => [
    check("profiles_locale", sql`${table.locale} IN ('en', 'zh')`),
    check("profiles_role", sql`${table.role} IN ('user', 'teacher', 'admin')`),
    check("profiles_coin_cents", sql`${table.coinCents} >= 0`),
    check("profiles_nickname", sql`length(trim(${table.nickname})) > 0`),
    check(
      "profiles_daily_repair_count",
      sql`${table.dailyRepairCount} IS NULL OR ${table.dailyRepairCount} >= 0`,
    ),
  ],
)

/**
 * Feature 57/81: every buddy instance the child has started. The current
 * instance is `profiles.current_buddy_id`; duplicates of one avatar are
 * allowed for buddy eggs.
 */
export const buddies = sqliteTable(
  "buddies",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.oid, { onDelete: "cascade" }),
    avatarId: text("avatar_id").notNull(),
    name: text("name"),
    fedXp: integer("fed_xp").notNull().default(0),
    createdAt: integer("created_at").notNull(),
    legendaryAt: integer("legendary_at"),
  },
  (table) => [
    check("buddies_fed_xp", sql`${table.fedXp} >= 0`),
    index("buddies_user").on(table.userId),
  ],
)

export const progress = sqliteTable(
  "progress",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.oid, { onDelete: "cascade" }),
    wordId: text("word_id")
      .notNull()
      .references(() => words.id),
    status: text("status", {
      enum: ["new", "learning", "mastered"],
    }).notNull(),
    strength: real("strength").notNull(),
    nextReviewAt: integer("next_review_at").notNull(),
    correctCount: integer("correct_count").notNull(),
    wrongCount: integer("wrong_count").notNull(),
    firstSeenAt: integer("first_seen_at").notNull(),
    lastSeenAt: integer("last_seen_at").notNull(),
    masteryXpAwarded: integer("mastery_xp_awarded", {
      mode: "boolean",
    }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.wordId] }),
    check(
      "progress_status",
      sql`${table.status} IN ('new', 'learning', 'mastered')`,
    ),
    check(
      "progress_strength",
      sql`${table.strength} >= 0 AND ${table.strength} <= 1`,
    ),
  ],
)

export const packIntroductions = sqliteTable(
  "pack_introductions",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.oid, { onDelete: "cascade" }),
    packId: text("pack_id")
      .notNull()
      .references(() => packs.id),
    wordId: text("word_id")
      .notNull()
      .references(() => words.id),
    introducedAt: integer("introduced_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.packId, table.wordId] }),
  ],
)

export const metrics = sqliteTable(
  "metrics",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.oid, { onDelete: "cascade" }),
    name: text("name").notNull(),
    value: real("value").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.name] })],
)

export const sessions = sqliteTable(
  "sessions",
  {
    id: text("id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.oid, { onDelete: "cascade" }),
    kind: text("kind", {
      enum: ["daily", "monthly", "free", "challenge"],
    }).notNull(),
    localDate: text("local_date").notNull(),
    contentVersion: text("content_version").notNull(),
    xpEarned: integer("xp_earned").notNull(),
    finishedAt: integer("finished_at").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.id] }),
    check(
      "sessions_kind",
      sql`${table.kind} IN ('daily', 'monthly', 'free', 'challenge')`,
    ),
  ],
)

export const sessionMetrics = sqliteTable(
  "session_metrics",
  {
    userId: text("user_id").notNull(),
    sessionId: text("session_id").notNull(),
    name: text("name").notNull(),
    delta: real("delta").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.sessionId, table.name] }),
    foreignKey({
      columns: [table.userId, table.sessionId],
      foreignColumns: [sessions.userId, sessions.id],
    }).onDelete("cascade"),
  ],
)

export const metricEvents = sqliteTable(
  "metric_events",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.oid, { onDelete: "cascade" }),
    eventId: text("event_id").notNull(),
    name: text("name").notNull(),
    delta: real("delta").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [primaryKey({ columns: [table.userId, table.eventId] })],
)

/** Feature 35. One resumable exam state per user and topic. */
export const topicExamProgress = sqliteTable(
  "topic_exam_progress",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.oid, { onDelete: "cascade" }),
    topicId: text("topic_id")
      .notNull()
      .references(() => topics.id),
    passedParts: integer("passed_parts").notNull(),
    partCount: integer("part_count").notNull(),
    contentVersion: text("content_version").notNull(),
    attempts: integer("attempts").notNull(),
    lastAttemptAt: integer("last_attempt_at"),
    /** Sticky: set on the first full pass and never cleared by a retake. */
    completedAt: integer("completed_at"),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.topicId] }),
    check(
      "topic_exam_passed_parts",
      sql`${table.passedParts} >= 0 AND ${table.passedParts} <= ${table.partCount}`,
    ),
    check("topic_exam_part_count", sql`${table.partCount} > 0`),
  ],
)

/** Feature 35. Idempotency and a minimal audit trail; never the typed answer. */
export const examAttempts = sqliteTable(
  "exam_attempts",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.oid, { onDelete: "cascade" }),
    attemptId: text("attempt_id").notNull(),
    topicId: text("topic_id")
      .notNull()
      .references(() => topics.id),
    partIndex: integer("part_index").notNull(),
    passed: integer("passed").notNull(),
    missedWordId: text("missed_word_id").references(() => words.id),
    at: integer("at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.attemptId] }),
    check("exam_attempt_passed", sql`${table.passed} IN (0, 1)`),
    check("exam_attempt_part", sql`${table.partIndex} >= 0`),
    index("exam_attempts_topic").on(table.userId, table.topicId),
  ],
)

/**
 * Feature 42. One handwriting record per completed run. `id` is generated by
 * the client and is the idempotency key; the topic titles and the ordered word
 * snapshot are frozen at save time. `topic_id` is deliberately not a foreign
 * key and `photo_key` points outside D1.
 */
export const dictationSessions = sqliteTable(
  "dictation_sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.oid, { onDelete: "cascade" }),
    topicId: text("topic_id").notNull(),
    topicTitle: text("topic_title").notNull(),
    topicTitleZh: text("topic_title_zh").notNull(),
    /** Ordered JSON array of `{ wordId, text }`. */
    words: text("words").notNull(),
    photoKey: text("photo_key").notNull(),
    photoType: text("photo_type").notNull(),
    photoBytes: integer("photo_bytes").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (table) => [
    check(
      "dictation_photo_type",
      sql`${table.photoType} IN ('image/jpeg', 'image/png', 'image/webp')`,
    ),
    check("dictation_photo_bytes", sql`${table.photoBytes} > 0`),
    index("dictation_sessions_user").on(
      table.userId,
      sql`${table.createdAt} DESC`,
    ),
  ],
)

/**
 * Feature 53. One row per completed timed challenge, keyed by the session id.
 * Counts and elapsed time only — no words or typed answers; the session row
 * carries the XP and the timestamps.
 */
export const challengeSessions = sqliteTable(
  "challenge_sessions",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.oid, { onDelete: "cascade" }),
    correctCount: integer("correct_count").notNull(),
    incorrectCount: integer("incorrect_count").notNull(),
    durationSeconds: integer("duration_seconds").notNull(),
    startedAt: integer("started_at").notNull(),
    finishedAt: integer("finished_at").notNull(),
  },
  (table) => [
    check("challenge_correct", sql`${table.correctCount} >= 0`),
    check("challenge_incorrect", sql`${table.incorrectCount} >= 0`),
    check("challenge_duration", sql`${table.durationSeconds} >= 0`),
  ],
)

/* ------------------------------------------------------------------------- *
 * Shop and coins (feature 72)
 * ------------------------------------------------------------------------- */

/** One coin is awarded once per fully completed UTC+8 daily-task day. */
export const coinAwards = sqliteTable(
  "coin_awards",
  {
    userId: text("user_id")
      .notNull()
      .references(() => users.oid, { onDelete: "cascade" }),
    day: text("day").notNull(),
    amountCents: integer("amount_cents").notNull(),
    awardedAt: integer("awarded_at").notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.day] }),
    check("coin_award_amount", sql`${table.amountCents} > 0`),
  ],
)

export const shopItems = sqliteTable(
  "shop_items",
  {
    id: text("id").primaryKey(),
    kind: text("kind", {
      enum: ["card", "double_xp", "double_coin", "streak_freeze", "buddy_egg"],
    })
      .notNull()
      .default("card"),
    buddyAvatarId: text("buddy_avatar_id"),
    titleEn: text("title_en").notNull(),
    titleZh: text("title_zh").notNull(),
    descriptionEn: text("description_en").notNull(),
    descriptionZh: text("description_zh").notNull(),
    imageUrl: text("image_url"),
    priceCents: integer("price_cents").notNull(),
    stock: integer("stock").notNull(),
    active: integer("active").notNull().default(1),
    createdAt: integer("created_at").notNull(),
    updatedAt: integer("updated_at").notNull(),
  },
  (table) => [
    check("shop_items_price", sql`${table.priceCents} >= 0`),
    check("shop_items_stock", sql`${table.stock} >= 0`),
    check("shop_items_active", sql`${table.active} IN (0, 1)`),
    check(
      "shop_items_kind",
      sql`${table.kind} IN ('card', 'double_xp', 'double_coin', 'streak_freeze', 'buddy_egg')`,
    ),
    check(
      "shop_items_egg_avatar",
      sql`(${table.kind} = 'buddy_egg' AND ${table.buddyAvatarId} IS NOT NULL) OR (${table.kind} <> 'buddy_egg' AND ${table.buddyAvatarId} IS NULL)`,
    ),
    uniqueIndex("shop_items_buddy_avatar").on(table.buddyAvatarId),
  ],
)

/** One row per purchase with a snapshot of the purchased item's fields. */
export const ownedCards = sqliteTable(
  "owned_cards",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.oid, { onDelete: "cascade" }),
    itemId: text("item_id")
      .notNull()
      .references(() => shopItems.id),
    kind: text("kind", {
      enum: ["card", "double_xp", "double_coin", "streak_freeze", "buddy_egg"],
    })
      .notNull()
      .default("card"),
    buddyAvatarId: text("buddy_avatar_id"),
    titleEn: text("title_en").notNull(),
    titleZh: text("title_zh").notNull(),
    descriptionEn: text("description_en").notNull(),
    descriptionZh: text("description_zh").notNull(),
    imageUrl: text("image_url"),
    priceCents: integer("price_cents").notNull(),
    purchasedAt: integer("purchased_at").notNull(),
    usedAt: integer("used_at"),
  },
  (table) => [
    check("owned_cards_price", sql`${table.priceCents} >= 0`),
    check(
      "owned_cards_kind",
      sql`${table.kind} IN ('card', 'double_xp', 'double_coin', 'streak_freeze', 'buddy_egg')`,
    ),
    index("owned_cards_user").on(table.userId, table.purchasedAt),
  ],
)
