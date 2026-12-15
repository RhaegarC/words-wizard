# 05 — Onboarding

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §5.5, §7.0, §8.4.

This module covers the path from sign-in to Home: Microsoft Entra sign-in (identity rules in
[70 Platform](70-PRD-Platform.md)), startup profile checks, the Character Creation gate, and the
Install Prompt and Topic Picker screens listed in the [Appendix](80-PRD-Appendix.md).

## 5.5 Character Creation Gate

After sign-in, check for a profile with a character. If none exists, route to **Character
Creation** before practice.

- **Name:** free text with suggestions, maximum 16 characters. This names the buddy;
  `profile.name` defaults to the same value.
- **Avatar:** choose one of eight bundled buddy portraits; the file name is the
  character's name (Alex, Cody, Creeper, Malenia, May, Radahn, Steve, Warden).
- Confirm sets `createdAt = lastPracticeAt = now` and starts the dormancy clock.
- Re-customization in Profile does not reset the clock.

Creation is the only blocking gate. Install guidance and topic selection are separate,
non-fused steps that follow.

## 7.0 Character Creation

- Triggered whenever a signed-in identity has no profile or character (first sign-in,
  or a profile that no longer exists — see §8.4).
- Fields: `characterName` (string), `avatar` (id from bundled `avatars[]`).
- `createdAt` is set at creation and is the origin of the dormancy clock.
- Re-customization (name, avatar) is available in Profile; it does not reset the clock.

## 8.4 Startup

After sign-in, the app calls `GET /v1/me`.

- **Profile present:** normal flow. Boot drains the pending-session outbox before reads.
- **Profile absent:** route to Character Creation. The same copy covers first sign-in
  and a profile that no longer exists ("Let's make a new friend!").
- **API unreachable or `401`:** show the retry surface or return to sign-in. A `401`
  never falls through to Character Creation. There is no local fallback.
- A light post-session check re-reads `/v1/me`; if the profile is gone, show the
  graceful recovery entry point rather than a blank or broken screen.
