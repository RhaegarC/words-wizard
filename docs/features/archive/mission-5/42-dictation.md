# Feature 42 — Dictation

> Priority: Medium · Mission 5 · **Status: Done — merged in [PR #146](https://github.com/RhaegarC/words-wizard/pull/146)**
> Depends on: 08 (speech), 09 and 12 (learned words and content), 22–23 (content and user API),
> 30–31 (multipart image uploads and R2), 34 (the practice hub and route conventions).
> Blocks: 43 (review reads what this feature writes).
> Source of truth: [Mission 5 sprint](../../00-mission-5-sprint.md).

## Summary

Add a paper dictation practice beside the daily session. The child hears up to 20 random words
already learned in the current topic, written down on paper: each word is read three times, then
the child has 10 seconds to write it before the next word. At the end, a photo of the paper is
**required**; the Worker stores the ordered word list and the photo together in a private record for
the later review feature (43).

Dictation is an assessment of handwriting, not an app-graded exercise. It writes no progress, XP,
streak, completed-session count, Care Token cadence or badge fact. The only thing it produces is a
dictation record.

## User story

As a **child**, I want to hear the words I have learned and write them on paper, so I can practise
spelling away from the screen. As a **parent or teacher**, I want a photo of what the child wrote
saved with the exact word list, so I can review it later without the child having to retype
anything.

## Design

### Entry and routes

- A fourth Practice hub card sits **directly after Daily session**, before Free Practice and the
  topic exam.
- The card is always visible. It is disabled with a reason when:
  - no word in the current topic has a progress row (`dictation.noWords`), or
  - the device has no English speech voice (`dictation.noSpeech`), using the same availability rule
    as the session modes.
- Routes, all inside the session family:

| Hash | Screen |
|---|---|
| `#/session/dictation` | Instructions and Start |
| `#/session/dictation/run` | The word run |
| `#/session/dictation/summary` | Completion and required photo |

- Adding a route means updating the `Route` union, `ROUTE_SAMPLES`, `SIMPLE_HASHES`, `TITLE_KEYS`,
  `parseHash`, `parentOf`, the App dispatch, and the placeholder record. `parentOf(run|summary)`
  returns the landing; `parentOf(landing)` returns `session-hub`. The screen is not a nav item.
- i18n adds `common.screen.dictation` and a `dictation.*` namespace in both locales.

### Word selection

- The pool is every word returned by `getWordsByTopic(profile.currentTopicId)` that has a progress
  row for this profile. A progress row is the app's definition of "learned"; strength and review
  date do not matter.
- A run takes **up to 20** words chosen uniformly at random from the pool; if the pool has fewer,
  the run uses all of them. Every run re-samples, so consecutive runs cover different words.
- The selection is a pure function in `src/shared/dictation.ts`:

```ts
export const DICTATION_WORD_LIMIT = 20

export interface DictationWord {
  readonly id: string
  readonly text: string
}

export function selectDictationWords(
  pool: readonly DictationWord[],
  limit: number,
  rng: () => number,
): DictationWord[]
```

It de-duplicates by id and shuffles with the shared `shuffle`. The screen supplies
`Math.random`-backed randomness; tests supply a deterministic generator.

### The run

Per word:

1. Read the word three times with the browser's English voice, with a short pause (about one
   second) between readings.
2. Start a **10-second** writing window after the third reading finishes.
3. Advance automatically. A **Next word** button skips only the remaining writing window; it does
   not skip a reading and it does not count the word as missed.
4. After the last word's window, move to the summary.

Rules:

- The spelling is **never shown** during the run. The screen shows `Word n of N`, a countdown, and
  the Next control; no text, phonetic or artwork reveals the word.
- **No replay.** The three readings are the whole exposure. A technical speech failure is different:
  the run pauses with "Try this word again", which restarts that word's three readings and its
  window.
- A speech utterance that never reports completion (some engines never fire `onend`) is treated as
  a failure after a bounded timeout, so the run cannot hang.
- Leaving the run or the summary before a successful save asks for confirmation and discards the
  run. Nothing is written. Browser back, reload and the shell's navigation all consult the leave
  guard, as the session family already does.
- The run uses wall-clock deadlines, so a throttled background tab resumes at the correct remaining
  time rather than skipping words.

### Speech

- `src/page/speech.ts` gains `speakAsync(text, signal?)`, which resolves `"ended"`, `"failed"` or
  `"cancelled"`. It keeps `speak()` for tap-to-hear.
- The existing private `useSpeechAvailability` hook in `SessionProvider` moves to
  `src/page/components/useSpeechAvailability.ts`, so the Practice hub can disable the dictation card
  with the same voices-changed behaviour iOS needs. `SessionProvider` imports it; behaviour is
  unchanged.
- Dictation **deliberately autoplays** speech, which the PRD's tap-to-hear rule otherwise forbids.
  The Start button is the user gesture, and the PRD is amended to carve out this one exercise.

### Accounting

Assessment-only. The feature does not call `commitSessionResult`, does not write a `sessions` row,
and does not increment any metric. The dictation record is its only output. It therefore cannot
award XP, move the streak, consume a Care Token, complete the daily session or unlock a badge.

### Completion and the required photo

- The summary shows: done, the word count, one photo control (camera or file picker), a thumbnail of
  the chosen image, and **Replace** / **Remove**. There is no word list here; reviewing the words
  with the photo is feature 43.
- The photo is **required**. The Save button is disabled until a photo is chosen. Leaving before a
  successful upload discards the run, consistent with the abandoned-run rule.
- A failed upload keeps the summary open with the error and a retry. The record id is generated once
  when the run starts and is reused by every retry, so a timeout cannot create two records.
- After a successful save the screen shows "Saved" and a **Done** button to the Practice hub.
- The client normalises before upload:
  - decode the chosen image, scale so the longest edge is at most **1600px**, encode JPEG quality
    0.85 (this turns an iPhone HEIC into a JPEG through Safari's decoder);
  - if the image cannot be decoded, show an error and keep the control usable;
  - the pure `fitWithin(width, height, max)` dimension rule is unit-tested; the canvas work is not.

### Persistence

One migration, **0005_dictation_sessions**:

```sql
CREATE TABLE `dictation_sessions` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL,
  `topic_id` text NOT NULL,
  `topic_title` text NOT NULL,
  `topic_title_zh` text NOT NULL,
  `words` text NOT NULL,
  `photo_key` text NOT NULL,
  `photo_type` text NOT NULL,
  `photo_bytes` integer NOT NULL,
  `created_at` integer NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`oid`) ON DELETE cascade,
  CONSTRAINT "dictation_photo_type"
    CHECK (`photo_type` IN ('image/jpeg', 'image/png', 'image/webp')),
  CONSTRAINT "dictation_photo_bytes" CHECK (`photo_bytes` > 0)
);
CREATE INDEX `dictation_sessions_user`
  ON `dictation_sessions` (`user_id`, `created_at` DESC);
```

- `id` is a client-generated UUID. It is the idempotency key: a retry of the same completed run
  targets the same row.
- `words` is an ordered JSON array of `{ "wordId": "...", "text": "..." }`. The Worker builds the
  text from the content rows at save time, so the snapshot is frozen even if the word is edited or
  archived later. The client sends ids only.
- `topic_title` and `topic_title_zh` snapshot the topic for review after an archive. `topic_id` is
  not a foreign key: content rows are not user-owned and may disappear from the live bundle.
- `photo_key` is `dictation/<user_id>/<id>`, with **no extension**; the stored `photo_type` is the
  magic-byte-detected type. A deterministic key makes a retry overwrite the same object rather than
  orphan a new one.

### R2 and privacy

- A new binding `DICTATION_PHOTOS` points at a bucket with **no public domain and no custom host**:
  `{ "binding": "DICTATION_PHOTOS", "bucket_name": "words-wizard-dictation-photos" }`.
- Objects are never served by a public URL. Feature 43 streams them through the Worker under the
  caller's bearer token with `Cache-Control: private, no-store`.
- Photo limit: **5 MiB** after client normalisation. The Worker rejects an obvious oversize body
  from `content-length` before parsing, then checks the exact file size.
- Only JPEG, PNG and WebP are accepted, decided by magic bytes, never by the declared content type
  or the filename.
- Owner, teacher and admin may read the record and photo; **write** is owner-only. The read routes
  and screens are feature 43.
- Account deletion: the D1 row cascades with `users.oid`; the operator procedure in
  `docs/operations.md` gains a step that lists and deletes the account's `dictation/<oid>/` prefix,
  because R2 has no foreign key.

### API

`POST /v1/me/dictations` — authenticated, `multipart/form-data`:

| Field | Value |
|---|---|
| `id` | The client-generated record UUID. |
| `topicId` | The topic the words came from. |
| `words` | JSON array of 1–20 distinct word ids, in dictated order. |
| `file` | The required photo. |

Server rules:

1. The caller's `oid` is the owner; a client-supplied profile id is never accepted.
2. The topic must exist in the live content and the record snapshots both titles.
3. Every word id must exist in that topic's live content and have a `progress` row for the caller.
   The Worker reads the text from content and ignores any client-supplied text.
4. There must be 1–20 distinct ids.
5. The photo is required, passes magic-byte detection and is at most 5 MiB.
6. Idempotency: if a row with this `id` already exists **for this caller**, return it unchanged
   (`200`) without writing a second object or row. An `id` owned by someone else answers `404`, not
   a conflict that leaks its existence.
7. Write the object, then insert the row with `ON CONFLICT(id) DO NOTHING`. If `meta.changes` is
   `0`, another request won the race; keep the object (same deterministic key) and return the
   existing row. If the insert throws, delete the object and return the error. A successful insert
   is the commit point.
8. Respond `201` with `{ id, topicId, createdAt, wordCount, photo: { contentType, bytes } }` and
   `Cache-Control: no-store`. The response contains no photo URL; the read feature will add one.

The client reaches this through the existing provider seam: add `saveDictation(form)` to
`ProgressProvider`, implemented by `ApiProgressProvider` through `client.requestMultipart`. There is
no outbox: dictation is online-only, and a failure is retried on the summary.

### Provider and state

- `DictationProvider` wraps the three routes in `App`, keyed by the current topic, like
  `SessionProvider`.
- It loads `getAllProgress(profile.id)` and the topic's words, computes the pool, and owns:
  selected words, the current index, reading/writing phase, seconds remaining, the normalised photo
  blob, the record id, save status and errors.
- Reloading `run` or `summary` without a selection redirects to the landing; there is no resume.
- The provider sets the router's leave guard while a run is in progress or a completed run is
  unsaved, and clears it after a successful save.

## Acceptance criteria

- [x] The Practice hub shows the dictation card directly after Daily session.
- [x] The card is disabled with a distinct reason at zero learned words and at no English voice.
- [x] A run selects up to 20 distinct learned words from the current topic; fewer than 20 uses all;
      a new run re-samples.
- [x] Every word is read three times, then a 10-second window starts, then the run advances; Next
      skips only the remaining window; there is no replay.
- [x] The spelling is never rendered during the run.
- [x] A speech failure pauses on that word and offers a retry of its three readings and window.
- [x] Leaving before save discards the run and writes nothing.
- [x] Dictation changes no XP, streak, completed-session count, Care Token cadence or badge fact.
- [x] The summary requires a photo; preview, replace and remove work; upload failure retries with
      the same record id.
- [x] A successful save stores the topic snapshot, the ordered `{wordId, text}` snapshot and the
      photo metadata in one record; a repeated POST returns the same record.
- [x] Photos are private, never publicly addressable, and capped by magic-byte type and 5 MiB.
- [x] The migration applies, the record cascades with `users.oid`, and the operations deletion
      procedure removes the bucket prefix.
- [x] Both locales cover the namespace; the route round-trip and parent chain are tested.

## Test plan

- **Unit (shared)** — `shared/test/dictation.test.ts`: the pool excludes words without progress and
  words from other topics; a limit of 20 takes 20; a pool of 4 takes 4; results are distinct and
  deterministic under a fixed rng; the order follows the shuffle.
- **Unit (page)** — `page/test/domain/photo.test.ts`: `fitWithin` keeps small images, scales the
  long edge to 1600, preserves aspect ratio, and never upscales. The canvas/JPEG step is
  verification-only.
- **Host (Worker + local D1 + local R2)** — `worker/test/dictation.test.ts`:
  - a valid multipart POST returns `201`, writes the row and the object, and stores text derived
    from content;
  - a missing file, unsupported bytes, oversize body, zero/21 words, duplicate ids, an unknown
    topic, an unlearned word and another topic's word are each rejected;
  - repeating the same `id` returns the same record with one row and one object;
  - the same `id` from another caller answers `404`;
  - an authenticated caller cannot submit under another user.
- **Database** — `worker/test/database.test.ts`: migration 0005 applies; deleting a `users` row
  removes its dictation rows and leaves another user's untouched.
- **Manual / verification-only** — Chrome and Safari on desktop and iOS: the three readings and
  pauses, the countdown, Next, background-tab behaviour, the speech-failure retry, camera and file
  selection, HEIC normalisation, preview/replace, a forced upload failure and retry, and the
  abandoned-run confirmation. TTS timing is not asserted by a test; the PR records the devices and
  observations.

## Documentation impact

- PRD: the Practice hub, the new practice entry, the assessment-only accounting, and an explicit
  exception to the tap-to-hear/no-autoplay rule for dictation; privacy adds handwriting photos.
- `docs/privacy.md`: what the photo contains, who may read it, retention and deletion.
- `docs/operations.md`: create the `words-wizard-dictation-photos` bucket, the `DICTATION_PHOTOS`
  binding, and the account-deletion prefix cleanup.
- `docs/develop/worker.md`: the route, multipart shape, limits and idempotency.
- `docs/develop/page.md`: the route family, provider and speech helper.
- README and the backlog: item 14 is removed when the feature lands.

## Verification

**Unit.** `shared/test/dictation.test.ts` — the pool keeps only learned topic words; the selector
takes 20, takes fewer when the pool is smaller, returns distinct ids, is deterministic for a fixed
rng and follows the shuffle. `page/test/domain/photo.test.ts` — `fitWithin` keeps small images,
scales the long edge to 1600, handles portrait and square, and never upscales.

**Host.** `worker/test/dictation.test.ts` — a valid multipart POST returns `201`, stores the
content-derived snapshot, the photo metadata and the R2 object; a repeated id returns `200` with
one row; another caller's id is `404`; the owner comes from the token; empty, duplicate, 21-word,
unknown, other-topic and unlearned lists are rejected; missing, GIF and oversize photos are
rejected. 8 tests.

**Database.** `worker/test/database.test.ts` — migration 0005 creates `dictation_sessions`, the
photo type/bytes checks refuse bad rows, and the rows cascade with `users.oid`.

**Suite.** `pnpm test`: 91 files passed, 1 skipped; **1,227 tests passed**, 5 skipped.
`pnpm typecheck`, `pnpm build`, `pnpm build:portal` and `pnpm check:dist` pass. The production
bucket `words-wizard-dictation-photos` was created on 2026-12-11 and the private
`DICTATION_PHOTOS` binding added.

**Manual / verification-only.** TTS timing and reliability, background-tab behaviour, the
speech-failure retry, camera/file selection, HEIC normalisation, photo preview/replace, a forced
upload failure and retry, and the abandoned-run confirmation are device checks for the PR.

## Risks

- **TTS is device-dependent.** Voices, `onend` reliability and autoplay policies vary. The bounded
  timeout and the retry panel are the mitigation; the PRD exception is visible so it is not mistaken
  for a bug.
- **A required photo can block a child.** The picker always offers files as well as the camera, and
  retries keep the run open. A device with neither cannot complete a run; the summary explains why.
- **Handwriting photos are sensitive.** They are private, owner/staff-readable, never public, and
  deleted with the account. The staff access in 43 needs the privacy review recorded there.
- **Storage growth.** Each run stores an up-to-5-MiB object. The 1600px normalisation keeps typical
  photos far smaller; there is no automatic expiry because the review needs the history.
- **No in-app review at launch.** Until 43 lands, the record exists but only operators can read it.
  The feature is still complete per its scope, but the user-visible payoff arrives with 43.
- **Background tabs.** Timers are throttled. The deadline-based countdown avoids skipping words, but
  a suspended browser may delay a reading; the retry panel is the recovery.

## Out of scope

The review screens and read API (43); per-record deletion in the child app (43); grading, marking
or teacher feedback; thumbnails or image compression beyond the client normalisation; dictation in
another language; offline runs or an offline save queue; XP, streaks, Care Tokens or badges for
dictation; changing the session plan or the other practice modes.
