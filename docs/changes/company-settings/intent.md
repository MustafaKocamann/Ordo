# Intent: company settings

> **Taken in by [feat-companies](../feat-companies/intent.md) on 23 Dec 2026, never started.** Its profile became each company's settings there; its logo and the company on the sign-in screen were left for later. This draft is kept as it was, for the record.

## Problem

Ordo doesn't know whose it is. The team works in it every day, yet it shows only "Ordo": nowhere does it hold the business's own name, logo, address or tax details. Each person keeps those details somewhere else and copies them by hand when a customer asks for them.

## Proposed outcome

A **Company settings** screen holds the business's profile: its name, logo, address, tax office, tax number, phone, email and website. Anyone signed in can open it from the user menu, edit it and save it, and the whole team then sees the same profile. The company's logo and name show in the top bar, left of the user menu, and on the sign-in screen above "Sign in to Ordo", so Ordo looks like the team's own tool from the first screen.

## Constraints

- There is one company profile, shared by everyone, kept in one row of its own table. It isn't a fifth kind of record: it has no list, no delete and no timeline.
- Everyone who can sign in can edit it, as with every other record. Roles stay out (see [Not in Ordo yet](../../spec.md#not-in-ordo-yet)).
- The data rules are checked by the form's Zod schema and again by the backend, with the same messages, and their cases go in `shared/cases.json`:
  - Name is required, at most 100 characters after trimming.
  - Website, email and phone follow the existing rules in [Data rules](../../specs/records.md#data-rules).
  - Tax number is optional: 10 digits for a company, or 11 for a sole trader's national ID number.
  - Address and tax office are optional free text.
- The logo is optional: a PNG, JPEG or WebP image of at most 512 KB, recognised from its content, not its file name. SVG is refused, since it can carry scripts. It's stored in the database, because Render's free plan has no disk that survives a restart. It can be replaced or removed.
- The company name and the logo are the only things readable without signing in, because the sign-in screen shows them. Nothing else about the profile is.
- The schema change is a new Alembic migration, so the shared Supabase database keeps its data. SQLite keeps `create_all`, and the migrations test still holds.
- The first start writes a sample company profile, so the screen and the top bar look alive. `npm run seed` and `npm run seed:local` keep the team's profile, as they keep people's rows: it's the business's own data, not sample data.
- The profile keeps who last changed it and when, like every record, and the screen shows it: "Last changed by Ayşe Demir on 18 Dec 2026".
- Every word is in English and Turkish, with the [glossary](../../specs/languages.md)'s terms, in light and dark mode, following the brand.
- Leaving the form with unsaved changes asks first, as every form does (see [Forms](../../specs/interface.md#forms)). The screen keeps what's typed if a reload fails.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Using the profile anywhere else: on quotes, invoices, emails or exports.
- More than one company, or a company per person.
- Team-wide defaults (language, currency, the dashboard's period), and changing the pipeline stages.
- Roles: who may edit the profile.
- Cropping or resizing the logo in the browser. It's shown scaled to fit.

## Area files this change touches

[spec.md](../../spec.md) (the summary and the Quality bar), [interface.md](../../specs/interface.md) (routes, the top bar), [accounts.md](../../specs/accounts.md) (the user menu, the sign-in screen, the open routes), [records.md](../../specs/records.md) (the data rules), [architecture.md](../../specs/architecture.md) (the layout, the API, the reset), [sample-data.md](../../specs/sample-data.md), [languages.md](../../specs/languages.md) and [testing.md](../../specs/testing.md). A new area file, `company.md`, holds the profile's data model, endpoints, screen and decisions, and gets a row in the index.

## Success criteria

1. `npm run check` passes, and CI is green on the last commit.
2. Signed in, the user menu opens Company settings. Editing and saving the profile shows the change in the top bar at once, and it's still there after a refresh, after a restart, and for a teammate.
3. Signed out, the sign-in screen shows the company's logo and name, and every profile route except those two answers 401.
4. An invalid field can't be saved and says what's wrong next to it. The same data sent straight to the API is refused with the same message. An SVG, a file over 512 KB or a file that only claims to be an image is refused.
5. The reset commands leave the team's profile as it was. A first start on an empty database writes the sample profile.
6. The new migration runs on a database that already holds data, and loses none of it.
7. The screen and its form, in light and dark mode and in both languages, are checked by eye in a real browser, and recorded in `docs/STATUS.md`.
