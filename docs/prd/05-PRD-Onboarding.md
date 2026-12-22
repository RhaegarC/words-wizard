# 05 — Onboarding

> PRD module · Part of the [Product Requirements Document](00-PRD.md).
> Covers: §5.5, §7.0, §8.4.

This module covers the path from sign-in to Home: Microsoft Entra sign-in (identity rules in
[70 Platform](70-PRD-Platform.md)), startup profile checks, the Character Creation gate, and the
Install Prompt and Topic Picker screens listed in the [Appendix](80-PRD-Appendix.md).

## 5.5 Character Creation Gate

After sign-in, check for a profile with a character. If none exists, route to **Character
Creation** before practice.

- **Name:** no buddy-name input (feature 73). The chosen buddy's admin-managed catalogue name is
  authoritative; the compatibility `characterName` field stores that name. Feature 76 separately
  captures the signed-in Microsoft account display name as the initial editable user nickname,
  falling back to `Friend` (English) / `朋友` (Chinese) when no valid display name exists.
- **Avatar:** choose one of the **active** buddies from the admin-managed catalogue, in configured
  order with its catalogue name, colours and adult-stage art; archived buddies are not offered.
- Confirm sets `createdAt = lastPracticeAt = now` and starts the dormancy clock.
- Re-customization in Profile does not reset the clock and does not edit buddy names.

Creation is the only blocking gate. Install guidance and topic selection are separate,
non-fused steps that follow.

## 7.0 Character Creation

- Triggered whenever a signed-in identity has no profile or character (first sign-in,
  or a profile that no longer exists — see §8.4).
- Fields: `avatar` (id from the active admin-managed `avatars[]`); the compatibility
  `characterName` is the selected catalogue name; optional `nickname` is the signed-in account
  display name when valid. There is no buddy-name or nickname input. The server applies the
  locale fallback (`Friend` / `朋友`) when `nickname` is absent or blank.
- `createdAt` is set at creation and is the origin of the dormancy clock.
- Profile no longer edits the buddy name or avatar; a child's buddy changes only through the
  Legendary collection selection (feature 57). The separate user nickname is edited in Profile →
  User Info (feature 76).

## 8.4 Startup

After sign-in, the app calls `GET /v1/me`.

- **Profile present:** normal flow. Boot drains the pending-session outbox before reads.
- **Profile absent:** route to Character Creation. The same copy covers first sign-in
  and a profile that no longer exists ("Let's make a new friend!").
- **API unreachable or `401`:** show the retry surface or return to sign-in. A `401`
  never falls through to Character Creation. There is no local fallback.
- A light post-session check re-reads `/v1/me`; if the profile is gone, show the
  graceful recovery entry point rather than a blank or broken screen.
