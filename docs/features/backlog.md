# Backlog

Open ideas that are not yet features. Completed items are removed once their feature lands.

## Features List

| No | Priority | Title | Description |
|---|---|---|---|
| 01 | H | **Remove Buddy** | Buddy is a live online feature (Home hero, Character screen, portraits, Care Tokens). Removal is deferred and is not part of Mission 4; it needs a separate scope decision. |
| 04 | M | **Daily Checkin** | User get points on daily checkin and practice. Achievements for consencutive check-ins, week,month, year and so on. |
| 07 | M | **Words import** | Import new words in admin portal with duplication vaidation, and AI generated contents such as icons, meanings and examples. |
| 07 | M | **Pack Validation** | Avoid duplicated words in same topic, different packs. Add validation for pack saving. |
| 09 | L | **Timed challenges** | Try to spell more words with a limited time. Achievement related. |
| 10 | L | **Notification-free reminders** | A reminder needs a return-visit hook without push permission. |
| 11 | L | **Co-op / team mode** | Requires a social design and consent model. |
| 12 | L | **Parent dashboard** | Requires a reporting model, an admin portal, and a privacy review. |
| 13 | L | **Class Mode** | Manage classes in admin portal, assing tasks and exams. |
| 14 | M | **Dictation** | Practice card after Daily session. Up to 20 random already-learned words from the current topic; the browser reads each word three times, then gives 10 seconds to write it on paper. On finishing, a required photo of the paper is uploaded, and the ordered word list (`{wordId, text}` snapshot) and photo metadata are saved together in D1 and a private R2 bucket. Assessment-only: no XP, streak, completed sessions or badges. Touches 34's hub and the session route family. |
| 15 | L | **Dictation review** | Read saved dictations: the word list beside the handwriting photo, in the child/parent app and in the admin portal. The owner, teachers and admins may read; photos are private to the dictation bucket and never public. Depends on 14. |
| 16 | H | **Bug: session intro icon count** | On the daily session landing, the artwork can outnumber the words — for example 6 icons for 5 words. The preview slices six entries from `plan.words`, but the plan also contains one comprehensive entry per word, so the icons do not represent distinct words. Show one icon per planned word, capped at six. |
| 17 | M | **Bug: Home hero blocks overlap** | At some viewport widths the buddy artwork and the buddy information collide on Home. The avatar is absolutely positioned at a fixed 270px while the hero's left padding drops to 260px at the ≤900px breakpoint, and the copy paints above it, so text can sit on the artwork instead of beside it. Size the reserved space from the avatar or switch to the stacked layout before they meet. |

**Offline practice** is not planned: the app is online-only, and a failed call shows retry rather
than cached progress (PRD decision 20).

Mission 4, covering features 34–37, is recorded in
[00-mission-4-sprint.md](00-mission-4-sprint.md).