# Feature 53 — Timed challenge

> Priority: Medium · Mission 7 · **Status: Done — merged in [PR #172](https://github.com/RhaegarC/words-wizard/pull/172)**
> Depends on: 07–09 (session engine and progression), 21–23 (Worker, D1 and user API), 34 (the
> practice hub), 42 and 48 (the word clue and speech module), 43 (the Profile-card pattern).
> Blocks: none.
> Source of truth: [Mission 7 sprint](00-mission-7-sprint.md).

## Summary

A rapid spelling game: start with **60 seconds**, spell the word shown as a picture and Chinese
meaning, and keep the clock alive — **+10 seconds** for a correct spelling, **-5 seconds** for a
wrong one. The word is read once, the next word follows immediately, and the run ends when the clock
reaches zero. Every completed run counts fully as a practice session, and the run is saved to the
child's profile history.

## User story

As a **child**, I want a fast spelling challenge against the clock, so I can practise the words I
already know and see how long I can keep going. As a **parent**, I want each finished run saved in
the profile, so I can see the practice history.

## Design

### Entry and routes

- A fifth Practice hub card, **directly after Dictation**, before Free Practice.
- Disabled with a reason when the profile has no learned word (no progress row) or the device has
  no English speech voice.
- Routes inside the session family:

| Hash | Screen |
|---|---|
| `#/session/challenge` | Rules and Start |
| `#/session/challenge/run` | The timed run |
| `#/session/challenge/summary` | Result, save state and Done |
| `#/challenges` | The saved history, from the Profile |

- The history route is opened from a **Challenges** card on Profile, like Dictations.

### Word pool and sampling

- The pool is **every learned word across all topics**: every word with a `progress` row for the
  profile, joined to the live content. Words are de-duplicated by id and include their image,
  emoji and Chinese meaning.
- A pure helper builds the pool and a shuffled queue. The queue is served without repeats until it
  is exhausted, then reshuffled. A one-word pool is allowed and simply repeats.
- The pool is loaded when the provider mounts; a word edited or archived afterwards is still served
  from the loaded content until the run ends.

### The run

- **Start** sets a wall-clock deadline 60 seconds away. The first word appears, is read **once**
  with the app's English voice, and the clock runs through the reading.
- The screen shows the current word's image (or emoji/📘) and its **Chinese meaning**. The English
  spelling is never shown before the answer.
- The child types the spelling. Comparison is trimmed and case-insensitive. An empty or whitespace
  submit does nothing: no penalty, no advance.
- On submit:
  - correct → **+10 seconds**;
  - incorrect → **-5 seconds**;
  - the count for that outcome increments;
  - a feedback line shows “Correct +10s” or “Not quite -5s” **and the correct spelling** for about
    1.5 seconds;
  - the next word loads immediately and the clock keeps running.
- There is no cap on the clock; a strong run can last longer than a minute. The run ends when the
  deadline is reached; the input is disabled and the summary opens. A submit racing the end is
  ignored once the deadline has passed.
- The countdown uses a wall-clock deadline, so a throttled background tab resumes at the real
  remaining time.
- A TTS failure is non-fatal: the clue remains and the run continues without audio; there is no
  replay (the word is read once).
- Leaving the run or summary before a successful save asks for confirmation and discards the run;
  nothing is written. Back, reload and the shell's navigation obey the leave guard.

### Accounting — full session

The challenge is a normal practice session with `kind = "challenge"`:

- Each appearance of a word is one attempt for the standard scheduler: a correct answer applies the
  correct delta, a wrong one the wrong delta. No hints or reveals are possible.
- **XP:** +2 per correct spelling, 0 per wrong, plus the normal **+5 completion** bonus. Mastery's
  one-off +10 still applies when a word first reaches mastery.
- The standard profile commit updates XP, `lastPracticeAt`, `completedSessions`, the streak,
  `lastStreakDate` and the Care Token cadence. The standard metric facts are written
  (`session.completed`, `xp.earned`, and `word.mastered` when applicable), so badges follow.
- The challenge never introduces a word, changes the current topic or unlocks a pack.
- **Every completed run with at least one submitted answer counts fully.** There is no daily limit.
- A timeout with **zero submitted answers** still saves a history row but applies **no**
  progression: no XP, no completed-session count, no streak or Care Token change.

### Persistence

Migration **0006_timed_challenge**:

- widen `sessions.kind` to `daily`, `monthly`, `free`, or `challenge` (table rebuild, as feature 34
  did for `free`);
- add:

```sql
CREATE TABLE challenge_sessions (
  id text PRIMARY KEY NOT NULL,                -- the session id
  user_id text NOT NULL,
  correct_count integer NOT NULL,
  incorrect_count integer NOT NULL,
  duration_seconds integer NOT NULL,
  started_at integer NOT NULL,
  finished_at integer NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(oid) ON DELETE cascade,
  CONSTRAINT challenge_correct CHECK (correct_count >= 0),
  CONSTRAINT challenge_incorrect CHECK (incorrect_count >= 0),
  CONSTRAINT challenge_duration CHECK (duration_seconds >= 0)
);
```

- The session row carries the XP, local date, content version and timestamps; the challenge row
  carries the counts and elapsed time, keyed by the same client-generated id.
- `POST /v1/me/challenges` — authenticated JSON, the standard session-commit payload plus the
  challenge counts/duration. One `db.batch()` writes the session, `challenge_sessions`, the profile,
  the progress rows and the metrics. A replay with the same id returns the stored result;
  another user's id answers `404`.
- `GET /v1/me/challenges?limit=20&before=<cursor>` — the caller's history, newest first, keyset on
  `(finished_at, id)`. Items: `id`, `finishedAt`, `correctCount`, `incorrectCount`,
  `durationSeconds`, `xpEarned` (from the session row). `nextCursor` is opaque.
- History cascades with `users.oid`; there is no staff read and no per-record delete. Account
  deletion remains the operator procedure.

### Provider and screens

- `ChallengeProvider` wraps the three session routes, keyed by the profile; it loads all progress
  and words, owns the queue, the deadline, counts, input/feedback state, the challenge id and the
  save.
- The landing shows the rules (60s, +10/-5, read once), the pool size and **Start**.
- The run shows the clue, the clock (`m:ss`), the typed input and the feedback line; no spelling
  before the answer.
- The summary shows correct/incorrect, time played, XP earned and newly earned badges; saving is
  required before Done, and a failure retries with the same id.
- The Profile Challenges card links to `#/challenges`: rows show date, correct, incorrect, time
  played and XP earned, 20 per page with Load more; an empty state points to the Practice hub.
  No word list or typed answer is stored or shown.
- i18n adds `common.screen.challenge`, `common.screen.challenges` and a `challenge.*` namespace in
  both locales.

## Acceptance criteria

- [x] The Practice hub shows a Timed challenge card directly after Dictation; it is disabled at
      zero learned words or no English voice.
- [x] The pool covers every learned word across all topics; the queue has no repeats until
      exhausted.
- [x] Start begins at 60s; a correct answer adds 10s, a wrong one subtracts 5s; there is no cap and
      the run ends at zero.
- [x] Each word shows the image/emoji and Chinese meaning, is read once, and never shows the
      spelling before the answer.
- [x] Trimmed, case-insensitive matching; an empty submit does nothing.
- [x] Feedback shows the outcome and the correct spelling for about 1.5s while the next word loads
      and the clock runs.
- [x] Leaving mid-run discards; a timeout saves the history.
- [x] A completed run with at least one answer counts fully (XP, streak, completed sessions, Care
      Token cadence, badges), with no daily limit; a zero-answer timeout saves history only.
- [x] History is owner-only, cascades with the user, and shows date/correct/incorrect/time/XP with
      Load more.
- [x] Migration 0006 applies, rejects negative counts/duration, accepts the `challenge` kind and
      cascades the history rows.

## Test plan

- **Unit** — a pure clock helper (60 start, +10/-5, end at ≤0), `m:ss` formatting, trimmed
  case-insensitive matching, the pool join across topics, and the shuffle/cycle queue without
  repeats until exhausted.
- **Model** — the migration's new kind CHECK and the `challenge_sessions` checks/FK.
- **Database** — migration applies; a `challenge` session inserts; negative counts/duration are
  refused; deleting the user removes the challenge rows.
- **Host** — a valid POST writes one session (`kind = challenge`), one challenge row, the profile
  changes, progress and metrics, and returns the result; a replay is idempotent; another user's id
  is `404`; a zero-answer submission writes history but no profile/metric changes; the GET list
  pages with `nextCursor` and excludes other users.
- **Page** — the page tier has no DOM renderer; `pnpm typecheck` guards the provider/screens; the
  manual check covers the clock, feedback, text input, TTS, backgrounding, save failure/retry and
  leave confirmation.

## Verification

2026-12-14 — `pnpm test`: 98 files passed, 1 skipped; 1315 tests passed, 5 skipped (the
credential-gated remote tier). `pnpm typecheck`, `pnpm build` and `pnpm check:dist` passed.

New coverage: `shared/test/challenge.test.ts` (60s start, +10/-5, end at ≤0, `m:ss`, trimmed
case-insensitive matching, across-topic pool, cycle queue, `buildChallengeResult`, cursor and
date); `shared/test/challengePayload.test.ts` (challenge kind, block shape, clock window, zero-answer
payload, 200-row bound); `worker/test/schema.test.ts` (the challenge table, checks, FK and widened
kind, plus the committed 0006 SQL); `worker/test/database.test.ts` (migration checks, kind
acceptance, negative counts/duration refused, cascade); `worker/test/challenge.test.ts` (host:
commit batch, idempotent replay, another user's id 404, zero-answer history-only, validation, keyset
history and auth); `page/test/router/routes.test.ts` (routes and parents);
`page/test/domain/challengeCopy.test.ts` (every copy key in both locales);
`page/test/api/ApiProgressProvider.test.ts` (challenge route mapping and snapshot replacement).

The challenge screens and provider wiring are guarded by `pnpm typecheck` and `pnpm build`, not a
DOM test. The manual check remains: start the clock, confirm +10/-5 with no cap, the 1.5s feedback
with the correct spelling, typing and TTS, a backgrounded tab, a forced save failure and retry, and
the leave confirmation.

## Documentation impact

PRD §7 (timed challenge and accounting), §8.3 (the new table and session kind), the screen
inventory; `docs/operations.md` (migration 0006); `docs/develop/page.md` and `worker.md`;
`docs/privacy.md` (challenge history counts/times, cascade); README and backlog.

## Risks

- **Reward farming.** Every completed run counts and there is no daily limit; short runs can
  accelerate Care Tokens and session badges. Accepted for now because the child is practising
  learned words; a cap can be added later.
- **TTS and timing.** A long utterance consumes clock time and a failed one leaves silence; the run
  continues and the voice is never replayed.
- **Background tabs.** The wall-clock deadline resumes correctly, but a suspended browser may delay
  a reading.
- **Atomicity.** Session, history, progress and profile share one batch; a failed write leaves
  nothing, and a retry uses the same id.
- **No detail view.** The history stores counts and times only, not the words or typed answers; a
  future review feature would need new columns and a privacy decision.

## Out of scope

Difficulty settings for the challenge; storing words or typed spellings in the history; a
per-record detail or delete; staff/portal reads; leaderboards or sharing; offline runs or an
outbox; changing the daily session, dictation, exam or badge catalogue; per-topic challenge pools.
