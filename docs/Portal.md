# Words Wizard — Admin Portal: UI design brief

> A feature brief for designing the admin portal in Figma Make. It describes what the portal does
> and how every screen behaves. It contains no implementation detail, so a designer or a design
> generator can work from it alone.

## 1. Purpose

Words Wizard teaches English vocabulary to Chinese-speaking children aged 9–12. Its vocabulary —
topics, packs, and words — lives in a database and drives every session a child plays.

Today a vocabulary change means an engineer writing SQL. The **Admin Portal** replaces that: a
separate web app, used at **wordsadmin.nioh.uk**, where teachers and administrators browse, create,
edit, archive, and restore vocabulary directly. A change saved in the portal is live for the child
app on its next refresh. There is no publish step.

The portal is a calm, efficient tool for adults. It should feel related to Words Wizard — same
purple, same warmth — but it is an administrative workspace, not a child's play surface. No
character art, no playful animation, no oversized tap targets.

## 2. Users and access

Three kinds of people encounter the portal:

| Person | What they see |
|---|---|
| Not signed in | A sign-in screen with one button, “Sign in with Microsoft”. Nothing else. |
| Signed in without a staff role | An **Access Denied** screen: the Words Wizard mark, a short explanation that the portal is for teachers and administrators, the signed-in email, and a “Sign out” action. No navigation, no data. |
| Signed in as a teacher or administrator | The full portal. In this version the two roles are identical and see exactly the same screens and actions. |

A session can expire while someone is working. Then the portal shows a small, non-destructive
banner—“Your session expired. Sign in again to continue.”—keeps the current screen visible behind
it, and returns the person to where they were after signing in.

## 3. The vocabulary model

Three kinds of records, in a hierarchy:

```
Topic  (e.g. “Craft & Build”)
  └── Pack  (e.g. “My Workshop”)
        └── Words  (e.g. “box”, “paper”, “glue”)
```

- A **topic** is a broad area of interest. It has a bilingual title, an icon, and a bilingual
  description. Topics are ordered.
- A **pack** belongs to exactly one topic. It has a bilingual title and is ordered within its
  topic.
- A **word** is shared master data. It has a bilingual record (headword, phonetic, part of speech,
  meanings, definitions, examples), a level, tags, an emoji, and an optional image.
- A word can belong to **many packs**, across different topics. Editing “box” in the word library
  changes it everywhere it appears.
- Within one topic, a word appears in **at most one live pack**. The pack picker does not offer a
  word another live pack of the topic already holds; sharing across topics stays allowed.
- A pack's words are **ordered**; the order is what a child sees.

Lifecycle rules the interface must express:

- Topics and packs can be **archived** and **restored**. Archiving hides them and their contents
  from children, but keeps their history intact.
- **Words cannot be deleted or archived.** They are created, edited, and added to or removed from
  packs. Removing a word from every pack hides it from children while it remains available in the
  word library.
- A record's **id** is generated from its title or headword, is shown read-only, and is never
  reused.

## 4. Information architecture

A persistent left sidebar, a top bar, and a content area. Desktop-first; the sidebar collapses to
a menu button on narrow screens.

```
┌──────────────────────────────────────────────────────────────────┐
│  Words Wizard  Admin                          signed-in email  ▾ │
├───────────────┬──────────────────────────────────────────────────┤
│  Topics       │                                                  │
│  Words        │   content area for the selected screen           │
│  Archived     │                                                  │
│  Dictations   │                                                  │
│  Buddies      │                                                  │
│  Badges       │                                                  │
│  Shop         │                                                  │
│               │                                                  │
│               │                                                  │
└───────────────┴──────────────────────────────────────────────────┘
```

Sitemap:

```
Sign in
Access denied
Topics (default)
  ├── New topic
  └── Topic
        ├── Edit topic
        └── Packs in this topic
              ├── New pack
              └── Pack
                    ├── Edit pack
                    └── Pack contents
Words
  ├── New word
  └── Word
Archived
  ├── Archived topics
  └── Archived packs
Dictations
  ├── Child history
  └── Record
Buddies
  ├── New buddy
  └── Buddy
Badges
  └── Edit badge
Shop
  ├── New shop card
  └── Shop card
```

The sidebar highlights the current section. Drilling into a topic or pack keeps **Topics**
highlighted. The top bar always shows the signed-in email and a menu with “Sign out”.

## 5. Screens

Every screen below lists its fields and actions, and the states a designer must draw.

### 5.1 Sign in

- Centred card on a pale purple background.
- Words Wizard mark and the title “Words Wizard Admin”.
- One primary button: **Sign in with Microsoft**.
- A short line: “For teachers and administrators.”
- Error state: a red-free, calm amber banner — “Sign-in did not complete. Try again.” — with the
  button still available.

### 5.2 Access denied

- Same centred card style.
- Title: “You don't have access to the admin portal.”
- Body: “The admin portal is for teachers and administrators. Ask your administrator if you think
  this is a mistake.”
- Show the signed-in email.
- Secondary button: **Sign out**.

### 5.3 Topics list

Purpose: see and manage the top level of the vocabulary.

Layout: page title “Topics”, a primary **New topic** button top-right, then a card per topic in
their curated order.

Each topic card shows:

- the topic icon (emoji) in a pale-purple rounded square;
- the English title, with the Chinese title beneath in muted text;
- a short description line, truncated to one line;
- a metadata line: number of packs, number of words;
- a **Draft** chip when the topic is a draft (draft topics are not shown to children); archived
  topics live in the Archived view;
- actions for active topics: **Edit**, **View packs**, **Archive**;
- actions for draft topics: **Edit**, **View packs**, **Download UPDATE script**, **Active**,
  **Discard draft**.

Screen states:

- **Loading** — three skeleton cards.
- **Empty** — a friendly empty panel: “No topics yet. Create the first topic to start building the
  vocabulary.” with the **New topic** button.
- **Error** — a banner above the list: “Couldn't load topics. Try again.” with a **Retry** button.

### 5.4 Topic editor

Used for both creating and editing a topic. A single centred form card, max width ~720 px.

Fields:

| Field | Control | Required | Notes |
|---|---|---|---|
| English title | Text input | Yes | e.g. “Craft & Build” |
| Chinese title | Text input | Yes | e.g. “手工与建造” |
| Icon | Emoji input | Yes | one emoji, chosen or typed |
| English description | Textarea, 2–3 rows | Yes | one or two sentences |
| Chinese description | Textarea, 2–3 rows | Yes | |
| Id | Read-only text | — | generated after save; hidden on create |

**Import words (New topic only).** Below the topic fields, an optional **Import words** section
accepts pasted plain text. Parsing splits on the chosen separators, trims/collapses spaces,
matches headwords case-insensitively, removes input duplicates, includes headwords already in the
library (live, archived or draft), reports invalid tokens and the 200-word cap, and shows a
**parse preview** before saving. A **Words per pack** number input (default 5, whole numbers 5–20)
sits in the same section; an invalid value shows an inline message and blocks Create while import
words are entered, and changing a valid value rebuilds the preview packs immediately:

- all accepted headwords (new and existing) in first-appearance order, each with a **Remove**
  action; existing headwords are labelled as existing/shared words that will be linked to the new
  topic;
- repeated input tokens, invalid tokens and capped overflow (the 200-word cap counts new and
  existing accepted headwords);
- the packs that will be created (split by the chosen words-per-pack size, last pack holding the
  remainder), with numbered bilingual titles (“Pack 1” / “第 1 包”, …).

No word content fields are shown in this preview. Confirming **Create draft topic** writes the
topic as a draft, creates its packs in the chosen size, creates empty draft words for new
headwords and links existing shared words through pack membership only (no duplicate rows or
content changes), then returns to the Topics list; the topic card offers **Download UPDATE
script**. New topic without imported words also creates a draft topic (empty) that can be filled
with the existing forms.

Actions: **Save** / **Create draft topic** (primary), **Cancel** (secondary). When editing an
existing active topic, a **danger zone** offers **Archive topic** with the consequence spelled out:
“Archived topics and their packs are hidden from children. You can restore them from the Archived
view.” When editing a draft topic, the danger zone offers **Discard draft** (“This permanently
deletes the draft topic, its packs and its draft-only words. Active topics and shared words are
not affected.”). Draft topics are saved without changing the child-facing content.

**Draft topic flow.** A draft topic (marked **Draft** on the Topics list) can be edited with the
existing topic, pack, word and pack-contents forms; draft-only words are hidden from the Words
library and appear in the draft topic's packs/word editor. Fields for imported words start empty
and can be completed in the draft Word form or in the downloaded script. The topic card's
**Download UPDATE script** fetches an authenticated `.sql` attachment (for
`draft-<topicId>-words.sql`) containing only SQL statements — one `UPDATE words ...;` per line
for each incomplete word, with no comment lines and no blank lines (an empty file when every
word is complete). Each statement sets only missing columns: text/emoji as `''`, examples/tags
as `'[]'`, `level` omitted (default 1), `updated_at` set; the admin fills values and runs it
directly against D1. **Active** re-reads the current
words and packs, validates every word (non-empty text fields, paired example, emoji, level 1–3,
valid tags array; image optional) and requires at least one pack with every pack non-empty;
structural errors are shown per word/field and block, warnings shown do not block. On success the
topic becomes active and is live for children; an already-active topic refuses activation. Draft
topics are never shown to children or included in the child content bundle.

States: saving (button shows a spinner and is disabled), saved (return to the Topics list with a
brief success toast), validation failed (field-level messages; see §6), server error (banner at the
top of the form, form values preserved).

### 5.5 Packs list (inside a topic)

Header: breadcrumb “Topics / Craft & Build”, the topic title, and a primary **New pack** button.

Below, a compact numbered list of packs in their order. Each row shows:

- position number;
- English title with the Chinese title beneath;
- word count;
- actions: **Move up**, **Move down**, **Edit**, **Contents**, **Archive**.

Ordering is immediate: moving a pack up or down reorders the list and saves.

States: loading (skeleton rows), empty (“No packs in this topic yet. Create the first pack.”), error
banner with retry.

### 5.6 Pack editor

Fields:

| Field | Control | Required | Notes |
|---|---|---|---|
| English title | Text input | Yes | |
| Chinese title | Text input | Yes | |
| Topic | Read-only text | — | the pack's topic; cannot be changed after creation |
| Id | Read-only text | — | generated after save |

Actions: **Save**, **Cancel**, and when editing, **Archive pack** in a danger zone with the
consequence: “Archived packs are hidden from children. The words stay in the word library.”

### 5.7 Pack contents

Purpose: curate which words a child practises in this pack, and in what order.

Layout: breadcrumb “Topics / Craft & Build / My Workshop”, the pack title, and a primary **Add
words** button. Then an ordered list of word rows:

- position number, drag handle;
- image thumbnail when present, otherwise the emoji tile;
- English headword with phonetic beneath;
- Chinese meaning on the right;
- level chip;
- **Remove** action (an x icon with an accessible label).

**Add words** opens a search dialog: a search field (English or Chinese), a scrollable list of
library words with checkbox selection, showing which are already in the pack (disabled), and an
**Add selected** button. Words can be added in bulk. A word another live pack of the same topic
already holds is not offered, with a note under the search saying so; the same word in another
topic remains available. Draft topics also edit their packs/contents with these forms; their
draft-only empty words are visible here and in the draft pack's Word editor but not in the normal
Words library. Both the ordered list and the picker use the image-first thumbnail: the authored
image when the word has one, otherwise its emoji.

The list is a working draft: reordering, adding, and removing change the list immediately, and a
sticky footer offers **Save changes** (primary) and **Discard changes** (secondary). Leaving with
unsaved changes asks for confirmation.

States:

- **Empty** — “This pack has no words yet. Add words from the library.” with **Add words**.
- **Saving**, **saved toast**, **error banner** preserving the draft.
- **Too few words** — a gentle warning chip when the pack holds fewer than the recommended minimum:
  “Packs usually hold at least 5 words.”

### 5.8 Words library

Purpose: master data for every word, shared by all packs.

Header: “Words”, a primary **New word** button, and a search field (“Search English or Chinese”).

A table or card list, one row per word:

- thumbnail or emoji;
- headword, phonetic, part of speech;
- Chinese meaning;
- level chip;
- “Used in N packs” — with the pack names on hover or a secondary line;
- row action: open editor.

Search filters as the user types, matching English headword, Chinese meaning, and phonetic. A
secondary filter offers level (all, 1, 2, 3).

Words that belong to no pack are marked with a muted chip: “Not in any pack — hidden from children”.
Words that belong only to a draft topic are not listed in the normal Words library/counts until
the topic is Active; they are reached through the draft topic's packs/Word editor.

States: loading, empty library (“No words yet.”), empty search (“No words match ‘xyz’.”), error
banner.

### 5.9 Word editor

The largest form. Grouped into cards, max width ~880 px.

**Basics**

| Field | Control | Required | Notes |
|---|---|---|---|
| English headword | Text input | Yes | e.g. “box” |
| Phonetic | Text input | Yes | e.g. “/bɒks/” |
| Part of speech | Text input | Yes | free text, e.g. “noun” |
| Id | Read-only text | — | generated from the headword after save |

**Meanings**

- English meaning — text input, required.
- Chinese meaning — text input, required.

**Definitions**

- English definition — textarea, required.
- Chinese definition — textarea, required.

**Examples**

A repeater: each example has an English sentence and its Chinese translation. At least one is
required; **Add example** appends a pair; each row has **Remove example** (disabled when only one
remains). The first example should contain the headword — show an editorial warning if it does not
(see §6).

**Classification**

| Field | Control | Notes |
|---|---|---|
| Level | Segmented control 1 / 2 / 3 | 1 = easiest |
| Tags | Token input | free-form; suggested tags include “abstract” |
| Emoji | Single emoji input | tile fallback when no image |

**Image**

A dedicated card:

- empty state: a dashed drop zone — “Upload an image (PNG, JPEG, or WebP, up to 2 MB)”;
- with an image: a preview at a fixed aspect ratio, the file name, and two actions — **Replace
  image** and **Remove image**;
- uploading: a progress state on the preview area; actions disabled;
- error: “That file isn't a supported image. Choose a PNG, JPEG, or WebP under 2 MB.”

Actions: **Save** (primary), **Cancel** (secondary). No delete action exists for a word.

### 5.10 Archived

Purpose: view and restore archived topics and packs. Words never appear here because words are
never archived.

Two tabs: **Topics** and **Packs**. Each tab lists archived items in a compact table:

- title (English and Chinese);
- the date it was archived;
- for packs, the topic it belonged to;
- action: **Restore**.

A short explanation at the top: “Archived items are hidden from children. Restoring makes them
visible again immediately.”

States: active tab empty (“Nothing is archived.”), loading, error banner, restore confirmation
(lightweight, with **Restore** and **Cancel**).

### 5.11 Dictations (staff review)

Purpose: read-only handwriting review. This is the first staff-facing view of child data, so the
screen offers no edit or delete control.

Sidebar item **Dictations**. The first screen is a child search: a name field requiring at least
two characters, and a result list showing the character name and last-seen date. Opening a child
shows their history, newest first, 20 per page with **Load more**: date, topic title and word count.
Opening a record shows the ordered word snapshot as one flowing, numbered row
(`1. apple 2. banana 3. grape`) beside the handwriting photo, with **Back to the history**. The row
keeps its list semantics without markers, wraps at phone and desktop widths, and never scrolls
horizontally. Clicking the record photo opens the same fetched object URL in a fixed, dark overlay;
clicking the photo, the close control, the backdrop or pressing Escape closes it. Focus moves to the
close control and returns to the photo, and the page behind does not scroll. History thumbnails stay
non-expandable.

The photo is fetched with the staff bearer token and rendered from an object URL; no photo URL is
ever written into an `<img src>`. Any teacher or admin may read any child's records until classes
exist; that interim scope and its privacy review are recorded in
[features/archive/mission-5/43-dictation-review.md](features/archive/mission-5/43-dictation-review.md).

### 5.12 Shop

Sidebar item **Shop** lists the classroom reward cards and built-in **system items** for teachers
and administrators. The list shows each item's image (or kind emoji/placeholder), kind label,
English and Chinese titles, formatted coin price (trimmed decimals such as `1.5` or `2.75`), stock
and whether it is active; inactive items remain visible and marked, and **New shop card** opens the
form for custom cards.

System items are seeded inactive at price 0/stock 0: **Double XP**, **Double Coins**, **Streak
Freeze** and one **Buddy Egg** per buddy catalogue avatar (new buddies create their egg
automatically; archiving a buddy deactivates its egg until restored). Their names/descriptions and
effects are fixed/derived and read-only; the edit form shows them read-only and allows editing only
price, stock, active state and an optional image override. System items cannot be deleted or have
kind/copy changed, and they may be activated without an uploaded image; an egg for an archived
buddy cannot be activated. A new buddy starts archived so its egg stays inactive until the buddy is
restored.

The create/edit form for custom cards holds the required English and Chinese titles and short
descriptions, coin price (decimal coins, non-negative, up to 2 decimal places, max 1,000,000;
number input with `min=0` and `step=0.01`), stock (non-negative whole number), an image
upload/replace/remove control, and the active checkbox. JPEG, PNG or WebP up to 2 MiB is accepted.
A new card is created inactive; an active card requires an image, so the form creates the card
first, then the image is uploaded and the card can be activated. Removing an image is refused while
the card is active. Saving is immediate and has no content-version check; there is no delete action
— deactivate a card to hide it from children, while already-owned cards keep their purchased
snapshot.

### 5.13 Buddies

Sidebar item **Buddies** lists the whole buddy catalogue in configured order, including archived
buddies. Each row shows an adult-stage thumbnail or a coloured initial fallback, English and
Chinese names, the id, how many of the five stage images are present, an Active/Archived badge,
move up/down order controls, **Edit**, and **Archive**/**Unarchive**. **New buddy** opens the
create form.

The form edits the required English and Chinese names and the two hex presentation colours
(`color` and `pale`, with colour pickers). A new buddy is created archived/inactive; its five
independent stage slots (`egg`, `hatchling`, `juvenile`, `adult`, `legendary`) are shown on the
edit form for upload, replace or remove. JPEG, PNG, WebP or GIF up to 5 MiB is accepted per slot.
An active buddy requires all five stage images, so image removal is disabled while active and
unarchive/activation refuses until all five exist. Buddy writes check the content version with
`If-Match` and bump it on success; the child catalogue refreshes immediately. There is no hard
delete — archive instead; existing owners keep rendering an archived buddy.

### 5.14 Badges

Sidebar item **Badges** lists every badge that exists in the system, grouped by category
(Collection, Mastery, Streak, Sessions, Reviews, Topic trophies): the 18 fixed medals and one
trophy per live topic, plus archived topics that already have a stored override (shown with an
Archived topic marker). Each row shows the effective English name and description, a custom image
preview when present or the built-in emoji mark (🏅 medal, 🏆 trophy), whether it uses custom
overrides or defaults, and an **Edit** action. There is no New, Delete or manual-award action.

The edit form shows the badge id, category/tier, topic and earning rule as read-only context and
edits the required English/Chinese names and short descriptions plus an optional image
upload/replace/remove control (JPEG/PNG/WebP, ≤2 MiB). Saving validates both languages as a
complete package, bumps the content version with `If-Match` checking and refreshes children
immediately. **Reset copy to defaults** clears the copy override; removing the image restores the
emoji mark. Thresholds, facts, ids, trophy generation and earned state cannot be edited.

## 6. Shared behaviours

**Live saves.** Saves to active topics take effect immediately for children. The interface must
say so in context, not bury it in help: a one-line note on create/edit screens for active content
— “Changes are live as soon as you save.” — and a success toast after each save. Draft-topic saves
say they are saved to the draft and are not visible to children until the topic is Active.

**Validation errors versus warnings.**

- **Errors** block saving. Show them beside the field they concern, in a calm red, and summarise
  at the top of the form: “Check the highlighted fields.”
- **Warnings** do not block. Show them in an amber panel above the form with a “Save anyway”
  implication, e.g. “The first example doesn't contain the headword ‘box’.”
- Server-side rejections with no specific field (e.g. a duplicate headword) appear in a banner at
  the top of the form with an actionable message.

**Archive and restore.** Archiving always asks for confirmation, names the consequence, and
confirms with an **Archive** button. Restoring is immediate and offers **Undo** in the toast for a
few seconds.

**Unsaved changes.** Leaving an edited form or pack contents asks: “Discard unsaved changes?” with
**Discard** and **Keep editing**.

**Read-only ids.** Show the generated id in a muted, monospaced style with a small “generated”
label. It is never editable, even on create.

**Toasts.** Bottom-right, short (3–4 s), never cover primary actions. Success is neutral; errors
stay until dismissed.

**Dates.** Show human dates (“Archived 6 Nov 2026”), not raw timestamps.

## 7. Visual language

Match the product's existing tokens:

| Token | Value | Use |
|---|---|---|
| Purple | `#7059dc` | primary buttons, links, active nav |
| Dark purple | `#5942c0` | hover/pressed primary |
| Pale purple | `#eeeafd` | selected rows, icon tiles, empty-state panels |
| Ink | `#302747` | primary text |
| Muted | `#777180` | secondary text, metadata |
| Line | `#e9e5ed` | borders and dividers |
| Green | `#56a87c` | success, “in use” |
| Amber | `#b07e26` on `#fff2d2` | warnings |
| Coral | `#d97854` on `#ffeadf` | destructive actions and errors |
| Blue | `#4489a5` | informational chips |
| Pink | `#c45f87` | level accents, sparingly |

Shape and space: cards with 12–15 px radius; inputs 9–12 px radius; generous 16–24 px padding;
clear 8 px grid. Use one sans-serif family throughout (the product's existing stack).

Density: administrative, not airy. Tables are comfortable but compact; the screen should show
10–15 rows without scrolling where possible.

Responsive: desktop-first. At tablet widths the sidebar collapses to icons; forms remain usable.
The portal is not a phone-first product, but no screen should break on a phone.

Motion: minimal. No bounce, no confetti. Transitions under 200 ms.

## 8. Copy guidelines

- Use the vocabulary's own words: **topic, pack, word, archive, restore, draft, active, level, tag**.
- Buttons are verbs: **Save**, **Create topic**, **Create draft topic**, **Add words**, **Restore**,
  **Archive pack**, **Active**, **Discard draft**, **Download UPDATE script**.
- Destructive actions name their consequence rather than saying “Are you sure?”.
- Bilingual field labels are explicit: “English title”, “Chinese title”, “English meaning”,
  “Chinese meaning”.
- No engineering jargon: never “database”, “API”, “release”, “deploy”, “record”, or “entity”.
  Say “word”, “pack’s words”, “changes are live”.
- Keep sentences short. Explain archiving once on the screen where it happens.

## 9. Out of scope for this design

- A general release/publish or sign-off workflow beyond draft-topic **Active**.
- Who changed what (audit history).
- Managing users, teachers, or roles.
- Deleting or archiving live words.
- AI drafting, standalone library-only word import, CSV/Excel/JSON uploads, export, or printing.
- Portal offline use or installability.
- Child-facing screens.
- Artwork review and approval beyond uploading an image file.

## 10. Design checklist

- [ ] Signed-out, access-denied, session-expired, and error states are drawn.
- [ ] Topics, packs, pack contents, words, word editor, and archived screens are all present.
- [ ] Create, edit, archive/restore, reorder, add/remove membership, and image upload are each
      represented by a control and a state.
- [ ] Empty, loading, and error states exist for every list and form.
- [ ] Validation errors and non-blocking warnings are visually distinct.
- [ ] No screen offers deleting or archiving a word.
- [ ] The generated id is shown read-only wherever a record has one.
- [ ] Brand tokens, radii, and copy tone follow §7 and §8.
