# Product Requirements Document
## Bilingual English Word Learning PWA for Children (Ages 9–12)

**Version:** 0.3 (Mission 2 online architecture)
**Status:** Approved for implementation
**Last Updated:** 2026-11-19

> This version supersedes the exploratory notes in `docs/sample_data/Init/`. Where they
> disagree, this document governs. Amended by Mission 4 (features 34–38, 2026-11-19/2026-11-23):
> random practice, exam mode, topic status, and badges are added without changing the online
> architecture; feature 38 consolidates the profile page and removes the in-app export and
> diagnostics views.

> **Mission 2 supersedes the offline-first, no-backend posture of v0.2.** The app is
> online-only, signs in with Microsoft Entra ID, and stores content and learner data in
> Cloudflare D1 behind a Worker API. Mission 1's Dexie/IndexedDB schema and offline
> practice are historical; the app reads that database once to import a device's old
> progress (feature 27), and it is not part of the current runtime otherwise.

---

## 1. Overview

A lightweight Progressive Web App (PWA) that helps Chinese-speaking ESL children aged
9–12 learn English vocabulary through short, game-like practice sessions. The interface
and learning content are bilingual (English + 中文): Chinese is the meaning layer,
English is the target language.

Learning is framed around a virtual character ("word buddy") that the child creates
whenever no character exists, grows stronger as the child practices, and falls asleep
after 7 days without practice.

The app is **online-only**. A child signs in with Microsoft Entra ID; content and
learner data live in Cloudflare D1 behind a Worker API, so the same profile follows the
identity across devices. The PWA is still installable, but there is no offline practice
or cached-content fallback (§8.5).

---

## 2. Goals & Non-Goals

### Goals
- Make bilingual vocabulary practice short (5–10 min), repeatable, and fun for
  Chinese-speaking ESL learners aged 9–12.
- Work online-only, with a clear retry surface when the API is unavailable.
- Give children ownership and motivation via a virtual character they create and grow.
- Let children see what they have learned (Collection + Word Book) and check retention
  monthly.
- Keep the product technically small: one SPA, one Worker, one D1 database, no
  third-party analytics.
- Structure content and data so future features (phrases, speaking, stories,
  facilitator tools) can be added without redesign.

### Non-Goals (v1)
- Offline practice, cached content fallback, or a guest profile.
- Multiple profiles per identity or a profile switcher.
- Social features, leaderboards, or class/teacher dashboards.
- Speech recognition or pronunciation scoring.
- Native app packaging (Capacitor/React Native).
- Parent accounts, remote dashboards, or notifications.
- A content CMS or admin portal (Mission 3).
- Custom word lists or JSON import.
- Tricky Words, story mode, or timed challenges. (Badges are Mission 4, §7.9.)

---

## 3. Target Users

| User | Description |
|------|-------------|
| **Primary learner** | Chinese-speaking ESL child aged 9–12, roughly Cambridge Starters–Flyers level. Uses iPad (installed PWA) or desktop/Edge. |
| **Secondary (facilitator)** | Parent or teacher who sets up the device and may review the profile and progress. Not a daily user. |

One Entra identity maps to one profile. The same identity on another device sees the
same buddy, XP, streak, progress, and profile settings. There is no guest mode and no profile
switcher; two siblings need two accounts.

---

## 4. Key Product Decisions

1. Word library is static content; progress is dynamic per learner. Words are never
   mutated by learning.
2. Themes are kid-chosen vocabulary topics drawn from real-world categories (the starter
   word list's categories), never game IP. The topic count is open.
3. Storage: Cloudflare D1 behind the Worker API. The browser keeps only the Entra
   session, an outbox for an unsent session, and device flags. Mission 1's IndexedDB
   database is read once to import legacy progress and then deleted; it is never a
   live progress store.
4. PWA + Add to Home Screen is the primary delivery model. Installation is a strong,
   repeated prompt, not a hard gate. The app is online-required either way.
5. The character is created whenever no character exists, before any practice.
   Creation = name + avatar from built-in avatars.
6. The 7-day dormancy is a feature: the character falls asleep after 7 days without
   practice and is revived by practicing. The clock starts at creation and never kills
   the character.
7. Growth is driven by XP and shown as stages. XP is internal; stage is visible.
   Stage is derived from XP, not stored.
8. The child can see learned words via one **My Words** destination with two tabs:
   **Collection** (countable, filterable) and **Word Book** (illustrated,
   mastered-only).
9. A single unified **Care Token** covers both streak freeze and character care.
10. There is no in-app JSON export or diagnostics view. The API remains the source of
    record; feature 38 removed both facilitator surfaces from the profile page.
11. Pronunciation uses the **Web Speech API** (`speechSynthesis`), with an IPA fallback.
    No bundled audio files in v1. If no voice is available, the app shows IPA and
    substitutes a non-audio mode.
12. Word images are uploaded by teachers through the admin portal and served from a dedicated R2
    bucket through the Worker; `words.image` holds that URL, and an emoji/first-letter tile fills
    in until one exists. Buddy portraits remain bundled with the app.
13. The UI and content are **fully bilingual (EN/中文)**. Chinese is the default on
    zh-CN devices; a Profile toggle switches languages.
14. The app is hosted on **Cloudflare Pages** at `words.nioh.uk`; the API is a
    **Cloudflare Worker** at `wordsapi.nioh.uk`. Navigation uses hash routes, so every
    route is a fragment and no server rewrite is required.
15. **All five practice modes** ship in the MVP: picture match, word → meaning,
    spelling builder, fill-the-blank, listen & choose.
16. Product metrics are **per-user counters in D1**, used for badges and server-side
    rules. No telemetry, third-party analytics, diagnostics view, or in-app export.
17. Identity is **Microsoft Entra ID** through a SPA registration using authorization
    code + PKCE and no client secret. The Entra `oid` is the only user key the API
    stores or accepts.
18. The API is a **Hono Worker** that validates the bearer token against the tenant
    JWKS, enforces a CORS allowlist, and serves content with an `ETag`.
19. **Online-only** is a product decision, not a temporary limitation: there is no
    offline practice, and a failed call shows retry rather than cached progress.

---

## Document map

This PRD is split by module. Each document owns the requirements for its screen or shared
concern; a fact has one home and other documents link to it. Original section numbers (§…) and
heading titles are kept so existing references still resolve.

| Document | Scope | Original sections |
|---|---|---|
| [05 Onboarding](05-PRD-Onboarding.md) | Sign-in, startup, character creation gate, install prompt, topic picker | §5.5, §7.0, §8.4 |
| [10 Home](10-PRD-Home.md) | Home hub and its cards | screen 4 |
| [20 Practice](20-PRD-Practice.md) | Practice hub, practice modes, feedback, session commit, scheduler, mastery | §5.2–§5.4, §7.6, §9 |
| [21 Daily Session](21-PRD-DailySession.md) | Daily loop, word introduction, daily builder | §5, §5.1, §9 |
| [22 Dictation](22-PRD-Dictation.md) | Dictation run, difficulty, photo, record and review | §7.10–§7.11 |
| [23 Timed Challenge](23-PRD-TimedChallenge.md) | Timed challenge run, accounting and history | §7.12 |
| [24 Random Practice](24-PRD-RandomPractice.md) | Random Practice landing and shuffled session | §7.7, §9 |
| [25 Topic Exam](25-PRD-TopicExam.md) | Topic exam and topic status | §7.8, §9 |
| [26 Monthly Review](26-PRD-MonthlyReview.md) | Monthly Review and its builder | §7.4, §9 |
| [30 My Words](30-PRD-MyWords.md) | Collection, Word Book and Word Detail | §7.3 |
| [40 My Buddy](40-PRD-MyBuddy.md) | Character, XP and stages, dormancy, Care Tokens, streaks, customization | §7.1, §7.2, §7.5 |
| [50 Profile](50-PRD-Profile.md) | Profile screen, avatar, locale, badges, coins and shop | §7.9, §8.3 |
| [60 Content](60-PRD-Content.md) | Vocabulary, themes, word/topic/pack model, authoring | §6 |
| [70 Platform](70-PRD-Platform.md) | Architecture, storage, data model, persistence, PWA, i18n, hosting, accessibility | §8, §10 |
| [80 Appendix](80-PRD-Appendix.md) | Facilitator, config, phases, decision log, metrics, screen inventory and navigation | §11–§15, Appendix A |

Related documents beside this directory: [Portal](../Portal.md), [operations](../operations.md)
and [privacy](../privacy.md). Mission history lives in [docs/features](../features/).
