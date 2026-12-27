# Accounts

Signing in, the people who use Ordo, who added each record, and the user menu. Part of the [spec](../spec.md).

## Signing in

- Everyone signs in with an email and a password, through Supabase Auth. There's no sign-up page: people are added in Supabase's dashboard, where "Allow new users to sign up" is off, so nobody can make their own account with the public key.
- Signed out, every address shows the [sign-in screen](#sign-in-screen), and every `/api` route except `GET /api/health` and `POST /api/local/sign-in` answers 401. After signing in, Ordo asks for the person's company: with one, the screen at that same address opens; with none, the [setup screen](companies.md#setup-screen) shows instead.
- The browser holds only the Supabase URL and the publishable key, which it gets from `GET /api/health`. supabase-js keeps the session in this browser and refreshes the token before it expires, about every hour.
- Every API request sends the token as `Authorization: Bearer …`. The backend checks it on every request, against the project's public signing keys (fetched once and cached). A token passes only if this project signed it with its asymmetric key, its issuer is `{SUPABASE_URL}/auth/v1`, its audience and role are `authenticated`, it hasn't expired, and it carries a user id and an email. Anything else gets 401 `unauthorized`.
- The backend takes the user from the checked token only, never from a request body or a query string.
- **When a session ends** (the token can't be refreshed, or the person was removed in the dashboard), the next request gets a 401. Ordo signs out on this device, shows the sign-in screen at the same address, and drops everything it had loaded, so nothing from that session stays on screen, including when someone else signs in next.
- **Signing out** from the [user menu](#user-menu) ends the session on this device and shows the sign-in screen.
- **When a person is removed from their company** while they're working, their next request gets 403 `no_company`. Ordo drops everything it had loaded and shows the setup screen, once for that session, so it can't go round asking again.

## Sign-in screen

- The page background with no sidebar and no top bar. In the middle, a panel 400px wide with the Ordo wordmark, the heading "Sign in to Ordo", Email, Password and a full-width primary "Sign in" button.
- Email has `autocomplete="username"` and Password `autocomplete="current-password"`, so password managers fill them in.
- It behaves like every other form (see [Forms](interface.md#forms)): React Hook Form with a Zod schema, with the messages "Enter your email", "Enter a valid email address" and "Enter your password". "Sign in" is never disabled. While it's signing in, it reads "Signing in…" and ignores further presses.
- A failed sign-in shows its message above the button, in a region screen readers announce: "Wrong email or password.", "Ordo can't reach the sign-in service. Check your connection and try again." or, when Supabase refuses for too many tries (429), "Too many sign-in tries. Wait a minute, then try again." The email stays. The password is cleared and gets the focus.
- **Focus:** Email when the screen opens, including after signing out. After signing in, the page's heading.
- It follows the theme and the language this browser has saved.

## People

A person's name is the display name set on them in Supabase's dashboard when they're added. Someone without one shows as their email.

- **Initials:** from a name, the first letter of its first and last words ("Ayşe Demir" gives "AD", "Cem" gives "C"). From an email alone, the first letter before the `@`. They're uppercased the way the interface language does it, so "ilker" gives "İ" in Turkish.
- Ordo keeps a row for each person the first time they make a request, and updates it when their email or name changes. Rows are never deleted, so the name of someone removed in the dashboard still shows on what they added. Resetting the data keeps them.

### users

| Column | Type | Rules |
| --- | --- | --- |
| id | TEXT PRIMARY KEY | the Supabase user id (the token's `sub`) |
| email | TEXT NOT NULL | |
| name | TEXT | the display name, trimmed; blank is stored as `NULL` |

It also has `created_at` and `updated_at`, like every table.

## Who added each record

- Every organization, contact, deal and activity has `created_by` and `updated_by` (see [Data model](records.md#data-model)). Adding a record sets both to the person signed in. Any change sets `updated_by`, including the unlinks a delete makes. Moving a card doesn't count as a change to the cards it moves past.
- A stage-change entry is by the person who changed the stage.
- A record added or changed through [Copilot](copilot.md) is by the person who confirmed it, since Copilot calls the API with their session. Nothing marks it as Copilot's.
- Read responses carry `created_by_name`: the creator's name, or their email if they have none, and `null` for the sample data. Responses built from a whole record (a read or a save of one record, and the deal list and timelines) also carry the `created_by` and `updated_by` ids; the screens don't use them.
- **On screen:**
  - Each record page shows a line under its title, in `ink-muted`: "Added by Ayşe Demir on 18 Nov 2026", or "Added with the sample data on 18 Nov 2026".
  - Each timeline entry and each recent-activity row shows the author's name after its time, or "Sample data".
  - Who last changed a record is stored, but not shown yet.

## User menu

- At the right end of the top bar (see [Layout and navigation](interface.md#layout-and-navigation)): a round 36px button with the person's initials in Midnight on Sea Green, labelled "Account menu".
- It opens a menu on `raised`, lined up with the button's right edge:
  - The name in bold, with the email below it in `ink-muted`; someone with no name shows only their email, in bold.
  - A "Theme" label, then Light, Dark and System as a radio group, with a check by the current one (see [Light and dark mode](visual-design.md#light-and-dark-mode)).
  - "Company settings", which opens [Company settings](companies.md#company-settings).
  - "Import records", which opens [Import records](import.md#the-screen).
  - A divider, then "Sign out".
- Choosing a theme applies it at once and keeps the menu open.

## Local mode

`npm run dev:local`, the tests and `ui-check` run without Supabase: on SQLite (see [Data storage](architecture.md#data-storage)) and with Ordo's own sign-in.

- Three accounts, all with the password `ordo-local`: `ayse@ordo.local` (Ayşe Demir) and `sam@ordo.local`, who has no name, so the email shows, both members of the sample company; and `lale@ordo.local` (Lale Kaya), who belongs to no company after a reset, so she sees the setup screen and can make a second company.
- The backend signs their tokens itself, with a fixed local secret. They last 12 hours and carry the same claims as Supabase's.
- The session is kept in this browser's storage, or in memory if the browser blocks storage.
- `POST /api/local/sign-in` exists only in local mode. Anywhere else it answers 404.
- Local mode refuses to start when `RENDER` is set, so a deployed Ordo never accepts the local password.

## API

| Method and path | Purpose |
| --- | --- |
| `POST /api/local/sign-in` | `{email, password}`; returns `{access_token, user: {id, email, name}}`. Local mode only. A wrong pair gets 401 `wrong_password`. |

## Decisions

Choices that shape the behaviour in this file, with the reason for each.

- **People are added in the dashboard only.** A small team doesn't need a sign-up page, and the publishable key is public: with sign-ups on, anyone holding it could make an account.
- **Tokens are checked on the backend, against the project's public keys.** Asking Supabase on every request would be slow, and the keys can be cached. Only asymmetric signatures (ES256 or RS256) pass, so the project's signing key must not be the legacy shared secret.
- **The user comes from the token only.** A user id in a body or a query string could be anyone's.
- **A name, or else the email.** The display name is set once, when someone is added. Someone added without one still needs to show as someone.
- **Local mode has three fixed accounts.** The tests, `ui-check` and a developer without the Supabase settings need to sign in without anyone's real password, the second account has no name, so the email fallback shows, and the third belongs to no company, so the setup screen and a second company can be tried. Refusing to start on Render keeps that password off the web.
- **Everyone in a company can do everything in it.** Its settings and members included. Roles and permissions are for later (see [Not in Ordo yet](../spec.md#not-in-ordo-yet)).
