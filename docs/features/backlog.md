# Backlog

Open ideas that are not yet features. Completed items are removed once their feature lands.

## Features List

| No | Priority | Title | Description |
|---|---|---|---|
| 01 | M | **UI Enhancement Profile** | 1. Keep the title and tab menu stable, on top of the screen. 2. Change the User Info to table view, instead of current cards. 3. Remove the 3 lines of text above dictation list, change the pase sise from 10 to 5. Cache the list to avoid api request everytime. 4. The same change for Challenges tab. 5. Remove the top 3 lines text from badges tab, only show badges that owned. 6. Add a back button on top left of dication detail page to go back to list, remove the avator and neme on dication page. |
| 02 | M | **Buddy Managenet** | Add buddy management in admin portal for users with teacher/admin roles. |
| 03 | M | **Badge Managenet** | Add badge management in admin portal for users with teacher/admin roles. |
| 04 | M | **Shop** | Add a shop, and children purchase items in it with their own xp. Items and prices are managed in admin portal. |
| 05| M | **UI Enhancement Home** | Remove the daily task list from home screen, add a new card on the left side of 'Streak' of daily tasks, shows numberas of tasks as X/3. Additional drop down list shows details of the 3 tasks after click the card. |
| 06| M | **UI Enhancement Practice** | The main use case is using the iPad in landscape mode. For each practice screen such as daily session or random practice, try to put all the UI elements on one screen without scroller bar. Current now the next/try again shows on bottom of the virtual keyboard, which makes the scree too hight. User needs to scroll down to click the next/try again button. It can be moved beside the 'Check' button on the same line, to make the page short. |
| 07 | M | **Phrase support** | Support multi-word headwords with spaces (e.g. "New Zealand", "Eiffel Tower") end-to-end: import parsing/delimiter, manual Word entry, content validation, dictation/TTS, and all practice modes including typed keyboard space input. |
| 08 | H | **One-pack daily sessions** | Simplify daily sessions to one admin-configured pack per day. The system automatically advances through packs in topic order (no child pack picking, no 5-word slicing); a daily session runs the whole next incomplete pack (intro, typed spelling and comprehensive exercise per word). Once a pack is complete, further daily sessions that day repeat it, and the next local day advances to the next pack. When all topic packs are complete, Random Practice remains available for the daily task. Daily tasks keep their three sub-tasks: new words/Random Practice, dictation and timed challenge. Existing per-(user, pack, word) introductions remain; no schema migration. Teachers/admins control session length through pack size and order. |
| 10 | L | **Notification-free reminders** | A reminder needs a return-visit hook without push permission. |
| 11 | L | **Co-op / team mode** | Requires a social design and consent model. |
| 12 | L | **Parent dashboard** | Requires a reporting model, an admin portal, and a privacy review. |
| 13 | L | **Class Mode** | Manage classes in admin portal, assing tasks and exams. |

**Offline practice** is not planned: the app is online-only, and a failed call shows retry rather
than cached progress (PRD decision 20).

Mission 4, covering features 34–38, is recorded in
[archive/mission-4/00-mission-4-sprint.md](archive/mission-4/00-mission-4-sprint.md).
Mission 5, covering features 39–44, is recorded in
[archive/mission-5/00-mission-5-sprint.md](archive/mission-5/00-mission-5-sprint.md).
Mission 6, covering features 45–48, is recorded in
[archive/mission-6/00-mission-6-sprint.md](archive/mission-6/00-mission-6-sprint.md).
Mission 7, covering features 49–53, is recorded in
[archive/mission-7/00-mission-7-sprint.md](archive/mission-7/00-mission-7-sprint.md).
Mission 8, covering features 54–56, is recorded in
[archive/mission-8/00-mission-8-sprint.md](archive/mission-8/00-mission-8-sprint.md).
