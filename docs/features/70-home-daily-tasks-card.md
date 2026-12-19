# Feature 70 — Home daily-tasks card

> Priority: Medium · Mission 11 · **Status: Specced**
> Depends on: 11 (Home), 59 (daily tasks).
> Blocks: none.
> Source of truth: [Mission 11 sprint](00-mission-11-sprint.md).

## Summary

Move Today's daily tasks off the Home body and into the top stats row: a compact clickable card
immediately to the left of **Streak** shows the completed count as **X/3**, and clicking it opens
a dropdown listing the three tasks with their done/todo state, their existing shortcut buttons and
the all-done message. The old Daily tasks list section is removed from Home. Loading, error and
retry states live in the card/dropdown, and the daily-task rules/API are unchanged.

## User story

As a **child or parent**, I want to see today's task progress at a glance beside my streak and open
the list only when I want to act on it, so Home stays compact and the buttons I need are one tap
away.

## Design

### Placement and card

- Remove `<DailyTasksCard />` from its current position after the Home quest section.
- Add a daily-tasks control in the `top-stats` row **before the Streak stat**, so the row order is:
  Daily tasks card, Streak, Care Tokens, Profile link.
- The card is a button showing a compact task icon and `X/3` (completed count / `DAILY_TASK_IDS.length`,
  which is 3), with an accessible name such as “Daily tasks X of 3” and `aria-expanded` /
  `aria-controls` for the dropdown. When all three are done it shows a completed accent (e.g.
  check styling) while still reading `3/3`.
- While the first `GET /v1/me/daily-tasks` read is in flight the card shows a loading state
  (spinner or placeholder, not a wrong `0/3`); on a failed read it indicates the error and the
  dropdown offers the existing Retry.
- The card stays usable at phone widths: the top stats row wraps/shrinks without pushing the
  Profile link or Streak off-screen.

### Dropdown

- Clicking the card toggles an anchored dropdown/popover below the stats row. It lists the three
  tasks from `DAILY_TASK_IDS` in their existing order, each with:
  - the task label (`dailyTasks.newWords`, `dailyTasks.dictation`, `dailyTasks.challenge`),
  - done/todo status (the existing labels/icons),
  - its existing shortcut button (`dailyTasks.goNewWords`, `goDictation`, `goChallenge`), which
    navigates with the same routes as today (`taskOneRoute`, `session-dictation`,
    `session-challenge`) and closes the dropdown.
- When all three are done, show the existing all-complete message inside the dropdown.
- Loading shows the existing loading copy; a failed read shows the error message and Retry inside
  the dropdown, without blocking the rest of Home.
- The dropdown closes on outside click, Escape, or after a shortcut is chosen; focusing moves
  sensibly (the trigger toggles `aria-expanded`; Escape returns focus to the card). The popover
  is anchored to the card and must not be clipped by the topbar on desktop or phone.
- No daily-task rule, count, API or reward changes: the data still comes from
  `progressProvider.getDailyTasks()` on each Home mount, and feature 67's task-1 route rule stays
  in `taskOneRoute`.

### State and data

- The existing fetch/loading/error logic moves from `DailyTasksCard` into the new card/dropdown
  component (or the existing component is refactored into the top-bar control). One read per Home
  mount remains; returning from a task activity remounts Home and refreshes the counts as today.
- No schema, API, or shared daily-task helper change.

## Acceptance criteria

- [ ] The Daily tasks list section is no longer rendered on Home.
- [ ] A clickable card immediately left of Streak shows `X/3` for the UTC+8 day and has an
      accessible name/expanded state.
- [ ] Opening the card shows the three tasks in order with done/todo state, their existing
      shortcut buttons and the all-done message; a shortcut navigates as before and closes the
      dropdown.
- [ ] Loading, error and Retry are handled in the card/dropdown without blocking Home; outside
      click and Escape close it.
- [ ] Phone and desktop top-bar layouts keep Streak, Care Tokens and Profile link usable.
- [ ] Both locales cover any new copy; existing daily-task rules, tests and API are unchanged.

## Test plan

- **Unit / page** — no DOM renderer; if a small pure helper is extracted for count/label/route
  selection, add unit tests; `pnpm typecheck` and `pnpm build` guard the component and CSS.
  Existing daily-task shared tests (`dailyTasks.test.ts`) stay green.
- **Manual** — on desktop and phone: card sits left of Streak, shows 0/3 → 3/3 as each task is
  completed, opens/closes by click/outside/Escape, each shortcut navigates, all-done message
  appears in the dropdown, and a simulated failed read shows Retry without blocking Home.
- **Regression** — Home quest, feature grid, streak, Care Tokens and Profile link still render and
  navigate as today.

## Documentation impact

- PRD Home/daily-tasks files (`docs/prd/10-PRD-Home.md`, `21-PRD-DailySession.md` or the matching
  daily-task section) describe the new card and dropdown.
- `docs/develop/page.md` Home section: the top-bar control and its states.
- No schema, API, route or shared-rule change.

## Risks

- **Top-bar crowding on phones.** Adding a fourth stat can squeeze the top bar; verify the
  responsive layout and avoid hiding Streak/Care Tokens/Profile link.
- **Popover clipping.** The Home topbar is inside the shell content; verify the dropdown is not
  clipped by an overflow container and remains reachable on small screens.
- **Wrong initial count.** Showing `0/3` while loading would briefly mislead; use a loading
  placeholder until the first read resolves.
- **Stale count after a task.** The read happens on Home mount as today; if a child completes a
  task and navigates back Home, the remount refreshes the count. A non-remounting path must not
  keep a stale card.

## Out of scope

Changing the three task definitions, their completion rules, rewards, streak logic or API;
changing task shortcuts; adding a new task; moving daily tasks to another screen; server-side
caching; a new icon set beyond the existing icon language.
