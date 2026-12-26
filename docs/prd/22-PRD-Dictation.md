# 22 — Dictation

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §7.10–§7.11.

## 7.10 Dictation

- **Entry:** a fourth Practice hub card directly after Daily session. It is disabled with a
  reason when the current topic has no learned word (a progress row) or the device has no English
  speech voice.
- **Run:** up to **30 distinct learned words** from the current topic, chosen at random on every
  run; all of them when the pool is smaller. Each word is read **three times** with a short pause,
  then a writing window whose length depends on the chosen difficulty: **Beginner 15 seconds per
  word**, **Intermediate 10 seconds per word**, **Expert 5 seconds per word**. The run advances
  automatically, and **Next word** skips only the remaining window. There is no replay, and the
  spelling is never shown. The visible clue follows the chosen difficulty: **Beginner** (the
  default) shows the authored image (or its emoji) and the Chinese meaning; **Intermediate** shows
  the picture only; **Expert** shows neither. The English spelling, phonetic and definitions are
  never rendered.
- **Difficulty:** chosen on the landing before **Start** from a three-option radio group
  (Beginner / Intermediate / Expert); each card shows its per-word writing time and fixed XP
  reward. The choice is captured for that run, is not remembered across runs and is not stored in
  the record; the review screens are unchanged.
- **Rewards and assessment:** dictation writes no progress, completed-session count or mastery
  fact. Saving a completed dictation credits a fixed XP reward once for the chosen level —
  **Beginner 20 XP**, **Intermediate 40 XP**, **Expert 60 XP** — into the profile wallet in the
  same atomic save as the record; retrying the same record id never awards it twice. The
  daily-task/streak/coin rules in Daily task below are unchanged.
- **Photo:** a photo of the paper is **required** after the last word. The browser normalises it
  (longest edge 1600px, JPEG) and uploads it with the exact ordered word list. The photo is private:
  the owner and staff may read it, and it is never publicly addressable.
- **Record:** one row per completed run, keyed by a client-generated id, with a frozen topic title
  and `{wordId, text}` snapshot. A repeated save with the same id returns the same record. A phrase
  headword is read by TTS as the full phrase and stored in the snapshot with its text.
- **Speech:** dictation autoplays speech; the Start tap is the user gesture. This is the one
  deliberate exception to the tap-to-hear/no-autoplay rule.

## 7.11 Dictation Review

- **Child and parent:** Profile has a **Dictations** tab embedding the list, newest first, 10 per
  page with **Load more**, loaded lazily when the tab opens. Each row shows the date, the topic
  title in the UI language, the word count and a private-photo thumbnail. A detail
  (`#/dictations/:id`) shows the ordered word snapshot beside the photo and offers **Delete this
  dictation**; its back action returns to the Dictations tab. Old `#/dictations` links redirect to
  the tab. The owner's delete removes the row first, then the R2 object
  best-effort; the operator prefix cleanup is the backstop. An empty history points to the Practice
  hub.
- **Staff:** the admin portal gains a read-only **Dictations** section. Search a child by character
  name (at least two characters), open the child's list and a record with its photo. Only teachers
  and admins may read; a signed-in `user` is refused and anonymous is unauthenticated. Staff
  cannot delete; owner deletion is the only per-record delete.
- **Interim access scope:** any teacher or admin can read any child's dictations. There is no class
  scoping because classes do not exist; this is a recorded privacy decision to narrow when Class
  Mode or a parent dashboard lands.
- **Photo delivery:** the bucket has no public address. The app and portal fetch the bytes with the
  bearer token and render an object URL that is revoked on unmount. The photo response carries
  `Cache-Control: private, no-store`, the stored content type, `Content-Disposition: inline`, and
  `X-Content-Type-Options: nosniff`. A record id owned by another user answers `404`, never `403`.

## Daily task

A saved dictation record marks the Home **Dictation** daily task for its UTC+8 day; abandoned runs
do not count, and deleting the record removes that day's completion on the next read. See
[10 Home](10-PRD-Home.md).
