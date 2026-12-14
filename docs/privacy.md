# Privacy

Words Wizard is a children's vocabulary app. This page explains what the app
stores, where it lives, and how deletion works. The same notice is published at
`/privacy.html` and linked from Profile.

## What we store

- The Microsoft Entra **object id (`oid`)** for the signed-in account. It is the
  only user key the API uses. We do not store the Entra display name or the
  tenant list.
- The **email address** the sign-in token carries (`email`, or
  `preferred_username` when `email` is absent). It is used to contact the account
  holder about their data and is not shown in the app.
- The **app role** from the sign-in token (`user`, `teacher`, or `admin`). It
  gates the teacher/admin portal; no child-facing screen uses it.
- A **profile photo**, only if the user chooses to upload one. It is stored in a
  private Cloudflare R2 bucket and served from a public read-only address; the
  photo can be removed from Profile at any time.
- The buddy name, chosen buddy avatar, current topic, locale, XP, streak, Care
  Token state, and progress through the vocabulary.
- Session history and the per-user counters (for example sessions completed,
  words learned, and words mastered). The counters are stored for badges and
  server-side rules; the app no longer shows a diagnostics view. A free-practice
  session is ordinary session history.
- Pack introductions, which record that a word was introduced in a particular
  pack so the next pack can unlock.
- **Dictation records**, only when the child completes a dictation run: the
  topic's bilingual title, the ordered list of word ids and their text at the
  time of the run, and a required **photo of the handwriting paper**. The photo
  contains whatever the child wrote; it is stored in a private Cloudflare R2
  bucket with no public address. Dictation records are not progress: they add no
  XP, streak, session count, Care Token or badge fact. The account holder can
  delete a record and its photo from the Dictations page. Teachers and admins
  can read the records read-only for handwriting review; they cannot delete
  them.
- **Timed challenge history**, only when a timed challenge finishes: the session
  date and time, the number of correct and incorrect spellings, how long the run
  lasted, and the XP earned (from the session record). We do not store the words
  shown or the spellings the child typed. Challenge history cascades with the
  account and has no staff view.
- **Topic exam progress**: the parts passed, the number of attempts, the content
  version the exam covered, when a topic was completed, and the id of the word
  that ended a failed part. We do not store the spelling answers the child
  types. Badges and topic status are calculated from data already listed here;
  they add no new personal data.
- A small set of device flags in the browser, such as whether the app is
  installed and whether read-aloud is available. These stay in `localStorage`;
  they are not sent to the API.

The learning content itself — topics, packs, words, definitions, and examples —
is not personal data.

## Where it lives

- **Cloudflare D1** stores the `oid`, the email address, the role, the per-user
  rows, and topic exam progress and attempts.
- **Cloudflare R2** stores an uploaded profile photo, if there is one, and the
  handwriting photos of completed dictation runs. The profile photo has a public
  read-only address; a dictation photo has no public address and is streamed only
  to its owner or staff through the authenticated API. Cloudflare also serves the
  Worker API and the Pages app.
- **Microsoft** handles sign-in. The app never sees the account password.
- The browser stores the Entra session, the outbox for an unsent session, and
  the device flags. The outbox is removed when it is applied or when the user
  signs out.
- A browser that used the previous, offline version may still hold its old
  database (`WordsWizardDB` in IndexedDB). On the first sign-in after upgrading,
  the app reads it once and imports that profile and progress into the signed-in
  account. The old database is deleted only after the import succeeds or the
  user chooses to discard it in Profile; if the import fails it stays on the
  device and is retried on the next visit.

## What we do not do

- We do not run analytics, advertising, or third-party tracking.
- We do not sell or share personal data.
- We do not read email, contacts, files, or other Microsoft data.
- We do not keep a copy after a verified deletion request.

## Retention and deletion

Progress stays while the account exists. A parent or account holder can ask for
deletion at any time through the repository issue tracker at
<https://github.com/RhaegarC/words-wizard/issues>. The operator confirms the
request with the account holder and runs the documented admin-only procedure
against production:

1. Read the `users` row by `oid`, the profile's `user_avatar_key`, and the
   `photo_key` of each `dictation_sessions` row.
2. Delete that row with `DELETE FROM users`; every user-owned table cascades,
   including the dictation records and the challenge history.
3. Delete the R2 objects at `user_avatar_key` and at every dictation
   `photo_key`, if any are recorded.
4. Run `PRAGMA foreign_key_check`.
5. Record the date and `oid` in the operations log, without the child's name.

Deletion removes the profile, photo, progress, sessions, topic exam progress and
attempts, metrics, pack introductions, challenge history, and dictation records
and their photos. It does not remove the content tables. There is no user-facing
delete or reset control; deletion is an operator procedure, recorded in
[operations.md](operations.md).

## Children's privacy

The app collects the minimum needed for a child's progress to follow them to
another device. The email address comes from the Microsoft sign-in the parent or
account holder completes; the app never asks for a school or any contact list.
The profile photo is optional and can be removed at any time in Profile. The
buddy name is a nickname chosen by the child. Exam records are topic-level —
which parts passed and which word ended a failed part — and never contain the
child's typed answers. Timed challenge history stores only counts and times, not
the words or typed spellings, and is visible only to the child's own account. A
dictation photo is the child's handwriting, required
only to complete that exercise; it is private to the owner and staff and is
deleted with the account.

## Contact

Questions or deletion requests: <https://github.com/RhaegarC/words-wizard/issues>.
