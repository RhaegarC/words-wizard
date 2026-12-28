# 60 — Content

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §6.

## 6. Vocabulary & Themes

### 6.1 Structure

Mission 2 moves this model into D1 (feature 22). The physical tables are `topics`, `packs`,
`words`, and `pack_words`; there is no separate word-topic or word-example table.

```
Topic
  └── Pack (a day-sized sub-category; no fixed size)
        └── Word        (via pack_words, ordered by position)
```

- **Topics are the starter word list's categories:** Animals, The body and the face, Clothes, Colours,
  Family & friends, Food & drink, Health, Numbers, The home, Materials, Names, Places &
  directions, and School. The list is open; content may add topics later.
- **Packs have no fixed size.** A pack is a sub-category of a topic; a daily session runs one
  whole pack, so teachers set session length through pack size and pack order.
- **A word may belong to packs of several topics.** It is introduced anew in each pack;
  mastery and scheduling stay at word level, keyed by `wordId`.
- **Within one topic, a word belongs to at most one live pack.** The topic sequence introduces it
  once; the admin write path and the content validator both enforce the rule. Sharing the same
  word across different topics remains allowed.
- All topics are choosable from the start unless archived.
- Within a topic, packs are ordered by `packs.sort_order` (the API calls it `Pack.order`). The
  first is open; each later pack unlocks when **every word of the previous pack has been
  introduced to that user**. Mastery counts are not used.

### 6.2 Theme / Topic Rules

- Topics are the real-world categories of the starter word list
  (`docs/sample_data/vocab.json`), never a game genre or a game IP.
  - Examples: Animals, Food & drink, The home, School, Places & directions.
- **Forbidden anywhere in content:** game names, logos, characters, or game-specific slang
  (e.g., "Minecraft," "creeper," "redstone").
- **Usefulness test:** each topic must yield enough genuinely useful English words for its packs.
  There is no fixed count; coverage is an editorial decision.
- Word mix per topic is reviewed, not counted: mostly core useful words, with a smaller share of
  thematic flavour words that are still real words.
- **Abstract/emotional words are required** in every topic (e.g., brave, proud, together,
  careful), and each pack's final third includes one.
- Each pack starts concrete and ends with abstract/emotional words.

### 6.3 Vocabulary Source

- The **Cambridge English Starters/Movers/Flyers 2025** word list in
  `docs/sample_data/` is the allowlist; the generated copy lives at
  `src/shared/content/rules/cambridge-allowlist.json`.
- App level 1/2/3 maps to Starters/Movers/Flyers. A word's level is its Cambridge band,
  not its pack order.
- The topic usefulness test and 80/20 mix are applied within the allowlist.
- Words outside the list require a documented exception reviewed with the content lead.

### 6.4 Word Schema

```ts
Word {
  id: string
  text: string                     // English target word
  phonetic: string                 // IPA
  partOfSpeech: string
  meaningEn: string                // short English gloss
  meaningZh: string                // short Chinese gloss
  definitionEn: string             // kid-friendly, one sentence
  definitionZh: string             // kid-friendly Chinese, one sentence
  examples: { en: string; zh: string }[]   // stored as a JSON column
  image: string | null             // <origin>/v1/images/word-images/…; null until uploaded
  emoji?: string                   // transitional placeholder / fallback
  level: 1 | 2 | 3                 // Starters | Movers | Flyers
  tags: string[]                   // stored as a JSON column
  topicIds: string[]               // derived from active pack membership, never stored
}
```

- **Draft words (feature 61):** while a topic is a draft, its imported words live in the same
  `words` table with the fillable content columns (`phonetic`, `part_of_speech`, `meaning_en`,
  `meaning_zh`, `definition_en`, `definition_zh`, `examples`, `emoji`, `tags`) nullable and `NULL`
  until filled; `level` defaults to 1 and `image` stays `NULL`. Only active topics' complete words
  are served to children (`topic.status = 'active'`).

- One row per headword; `text` is unique case-insensitively. `partOfSpeech` and the meanings are
  free text and may list several senses.
- `audioUrl` is removed. Pronunciation is synthesized from `text`.
- Future recorded audio can add `audioUrl?: string` without breaking existing records.
- **Phrases (feature 68):** a headword is one to five space-separated words, each using ASCII
  letters with internal apostrophes or hyphens, up to 60 characters (for example `New Zealand`,
  `Eiffel Tower`, `T-shirt`). Typed casing is preserved for display; comparisons, duplicates and
  answers are case-insensitive with whitespace collapsed to single spaces. Headwords outside the
  shape are a structural validation error. The first English example must contain the exact phrase
  (whitespace-normalised); the Cambridge single-word allowlist check is skipped for multi-word
  headwords. Word ids keep the slug rule (`w-new-zealand`).

### 6.5 Topic & Pack Schema

```ts
Topic {
  id: string                       // immutable slug
  title: string                    // kid-facing category label
  titleZh: string
  icon: string
  description: string
  descriptionZh: string
  sortOrder: number
  status: 'draft' | 'active'       // default 'active'; drafts hidden from children
  createdAt: number
  updatedAt: number
  archivedAt: number | null
}

Pack {
  id: string                       // immutable slug
  title: string
  titleZh: string
  topicId: string
  wordIds: string[]                // derived from pack_words.position
  order: number                    // packs.sort_order; the API keeps this name
  createdAt: number
  updatedAt: number
  archivedAt: number | null
}
```

- `Topic.packIds` is not stored; a topic's packs are the rows whose `topicId` matches.
- There is no unlock rule column. Unlock is sequential completion, computed from the user's
  introductions (see §6.1 and §9).
- Ids are immutable and never reused. Display text is editable; removal is `archivedAt`, never a
  hard delete.
- `sortOrder` need not be unique; ordering is `(sortOrder, id)`.

### 6.6 Content Storage & Authoring

- Cloudflare D1 is authoritative for topics, packs, words, and pack membership. The SPA
  loads one bundle from the public `GET /v1/content` at boot and reads it through a
  data-access layer (`getWordsByTopic()`, `getPack()`, etc.); nothing is bundled as JSON.
- The data-access layer is abstracted so a future admin portal or CMS can manage content
  without changing UI code.
- Content updates ship as reviewed D1 migrations; the API's `ETag` and `contentVersion` make a
  stale cache detectable, and a content correction needs no app rebuild.
- **Authoring:** teachers and admins author and review content through the admin portal against
  the Cambridge allowlist; reviewed rows are stored in D1. Feature 61 adds bulk word import on
  **New topic**: a pasted list is parsed into up to 200 accepted headwords (new and existing,
  deduplicated in first-appearance order) and split into packs of the chosen size (5–20, default
  5) in a **draft** topic. When the paste contains a newline, comma, semicolon or `/`, only those
  separate headwords and spaces stay inside phrases; with none, words still split on whitespace.
  Typed casing is preserved and matching is case/space-insensitive. Feature 82 changes the
  existing-headword rule: headwords already in the library (live, archived or draft) are no longer
  skipped. They are included in the new topic by reusing their shared `words` row and adding only
  their `pack_words` membership in the new packs, with no duplicate row and no change to their
  content or other topics; new headwords create empty draft rows (`level = 1`, fillable fields
  `NULL`). Input duplicates and invalid tokens remain excluded, and the 200-headword cap counts
  all accepted imported headwords, new and existing. The admin
  downloads a statements-only `UPDATE words` SQL script with only the missing fields (no comments
  or blank lines; empty when every word is complete), fills it and runs it directly against D1,
  then presses **Active** in
  the portal; Active re-reads D1 and requires every topic word (all text fields, paired example,
  emoji, level 1–3, valid tags array) and at least one pack with every pack non-empty before
  setting `topics.status = 'active'` and bumping `content_version` once. There is no AI/LLM
  drafting; draft topics/words are hidden from children until Active and draft edits do not bump
  the content version.
- **Validation** runs against the assembled D1 bundle. Structural rules always apply: unique
  ids, valid headword shape, unique case-insensitive/whitespace-normalised headwords, resolving
  references, non-empty bilingual fields, paired examples, levels 1–3, every served word in at
  least one pack, contiguous positions, and one live pack per word per topic.
  Editorial rules apply at `dataset = 'final'`: Cambridge allowlist (single-word headwords only),
  abstract/emotional coverage, first example containing the headword or exact phrase, forbidden IP
  terms. There are no fixed topic, pack, or word counts.
- **Admin portal (Mission 3):** a second front end at `wordsadmin.nioh.uk`, source
  `src/portal`, lets teachers and admins manage topics, packs, and words and own artwork approval.
  Feature 28 delivers the shell, the staff gate, and the admin read model. Feature 29 adds the
  first write surface — topics and packs can be created, edited, ordered, archived, and restored,
  with every accepted change live for children and atomic with the content-version bump that drives
  the public `ETag`. Feature 30 adds the word library and pack membership: a word is one shared
  master record that any number of packs reference, so an edit changes every appearance, and
  membership is replaced as a full ordered list (`1..N`) in one atomic batch. Words are never
  deleted or archived — removing a word from every pack hides it from children while it stays in
  the library. Word images (31) and artwork approval (32) follow. It is scoped in the
  [Mission 3 sprint](../features/archive/mission-3/00-mission-3-sprint.md). Feature 61 adds draft
  topics (migration `0009_topic_drafts`), the New topic import preview/create flow, draft-aware
  editing/discard, the UPDATE-script download, and the Active validation/activation action.
