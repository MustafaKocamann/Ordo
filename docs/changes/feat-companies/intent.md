# Intent: companies

Agreed with the person on 23 Dec 2026. It takes in the draft in [company-settings](../company-settings/intent.md), which never started: its company profile becomes each company's settings here.

## Problem

Ordo serves one business. Everyone who can sign in works on the same data, so a second business can't use the same Ordo without seeing the first one's customers, deals and books. The business's own details (its name, address, tax office and number) aren't held anywhere either.

## Outcome

Ordo serves many **companies**, each the business that uses it, with data that no other company can see.

- Each person belongs to one company. Someone signed in who belongs to none sees **Set up your company**, names it, and lands on an empty dashboard. They're its first member.
- A company's **Company settings** page holds its profile (name, address, tax office, tax number, phone, email, website) and its **members**. Any member can edit the profile, add a member by email and remove a member other than themselves. Someone added by email joins the company the next time they sign in.
- The company's name shows in the top bar, left of the user menu, which gets a **Company settings** item.
- Every record, activity, quote, invoice, bill and journal entry belongs to one company. A member reads, searches, changes, deletes and links to their own company's data only. To them, another company's record doesn't exist: its address gives the not-found state, and its id in a request is refused like an id that isn't there. Copilot works through the API as the person, so it sees only their company too.
- Rules that were Ordo-wide are per company: an organization's or a product's name, a contact's email and a bill's number are unique within the company; quote and invoice numbers start at Q-0001 and INV-0001 in each; each company has its own pipeline order, its own books and its own dashboard.
- The team's data on Supabase becomes the first company, named "Ordo" until a member renames it, with everyone who has signed in so far as a member. Nothing is lost.

## Words

A **company** (Şirket) is the business using Ordo. An **organization** (Kuruluş) stays what it is: a customer we do business with. The two words never stand for each other, on screen or in the code.

## Decisions agreed with the person

These were the plan's questions; the person accepted the recommended answer for each.

1. This change comes first. The import (pasted or Data Loader data, mapped with a model's help, previewed, then accepted) follows on its own branch, `feat/import`, after this one is merged.
2. No sign-up page. People are still added in Supabase's dashboard, with sign-ups off. Someone with no company sets one up, or is added to one by a member's typing their email.
3. One company per person. No switching between companies.
4. The company-settings draft is taken in. Its logo is left for later, and so is showing the company on the sign-in screen: before signing in, Ordo doesn't know whose company to show.
5. `npm run seed` resets one company, named by the person, to the sample data, and leaves every other company as it is. `npm run seed:local` still rebuilds the whole local file.
6. The first company is named "Ordo"; a member renames it from Company settings.
7. Questions 7 to 9 (the import's record types, duplicates, what goes to the model) belong to `feat/import`.
8. Everyone in a company can do everything, its settings and members included. Roles stay out.

## Constraints

- Ordo's stack, with no new dependency.
- Separation is enforced in the backend, on every route, and proven by tests that go over every route the app has, so a route added later without its company filter fails them. Row level security stays as it is (on, with no policies and no rights for Supabase's API roles): the backend reaches Postgres directly, and the tests run on SQLite.
- Another company's record answers 404 `not_found`, never 403, so its existence isn't given away.
- The company comes from the signed-in person's membership only, never from a request body, a query string or a header.
- The schema change is one Alembic migration that runs on the shared database holding data, loses none, and can be undone. SQLite keeps `create_all`, and the migrations test still holds.
- The profile's rules are checked by the form's Zod schema and again by the backend, with the same messages, and their cases go in `shared/cases.json`: the name is required, at most 100 characters; website, email and phone follow the existing [Data rules](../../specs/records.md#data-rules); the tax number is optional, 10 digits for a company or 11 for a sole trader's national ID; address and tax office are optional free text.
- Local mode gets a third account, `lale@ordo.local` (Lale Kaya), who belongs to no company after a reset, so the setup screen and a second company can be tried and tested. Ayşe and Sam belong to the sample company.
- Every word is in English and Turkish with the [glossary](../../specs/languages.md)'s terms, in light and dark mode, following the brand. The top bar's company name changes light mode on purpose, so both baseline sets are remade (Windows, and Linux with `npm run baselines:linux`).
- Existing API paths and response shapes stay as they are; the only new behaviour on them is the company filter and the 403 `no_company` answer for someone with no company. Existing screens and routes, Copilot's tools, the brand tokens and the sample data's content stay as they are.

## Not in this change

- More than one company per person, switching companies, inviting by an emailed link, roles.
- A sign-up page.
- The company's logo, and the company on the sign-in screen, quotes, invoices and PDFs.
- Moving data between companies, or deleting a company.
- The import, which is its own change.

## Area files this change touches

[spec.md](../../spec.md) (What Ordo is, Who uses it, Constraints, Not in Ordo yet, the Quality bar, the index), [architecture.md](../../specs/architecture.md), [accounts.md](../../specs/accounts.md), [records.md](../../specs/records.md), [organizations.md](../../specs/organizations.md), [contacts.md](../../specs/contacts.md), [products.md](../../specs/products.md), [billing.md](../../specs/billing.md), [accounting.md](../../specs/accounting.md), [pipeline.md](../../specs/pipeline.md), [search.md](../../specs/search.md), [dashboard.md](../../specs/dashboard.md), [copilot.md](../../specs/copilot.md), [interface.md](../../specs/interface.md), [languages.md](../../specs/languages.md), [sample-data.md](../../specs/sample-data.md) and [testing.md](../../specs/testing.md). A new area file, `companies.md`, holds the companies' tables, membership, the settings page, separation and the decisions, and gets a row in the index.

## Success criteria

1. `npm run check` passes, and CI is green on the last commit.
2. Lale signs in, sets up a company, and lands on an empty dashboard; every section shows its empty state.
3. Signed in as Lale, nothing of the sample company can be listed, opened, searched, counted on the dashboard, changed, deleted or linked to, through any route; and the same the other way round. The tests that prove it go over every route and fail on one they don't cover.
4. Two companies can each have an organization called "Acme", a contact with the same email and a quote Q-0001.
5. Each company's books balance and match its own records (the frozen books checks hold per company).
6. The migration on a database holding data puts every row in the first company, makes every person in `users` its member, and loses nothing; undoing it brings the old schema back.
7. A member adds someone by email; on their next sign-in they're in the company. A member removed loses access at their next request and sees the setup screen. Nobody can remove themselves.
8. Editing the profile shows the new name in the top bar at once, after a refresh and for a teammate. An invalid field can't be saved and says what's wrong, and the API refuses the same data with the same message.
9. `npm run seed` resets only the company it's told to, after its confirmation; `npm run seed:local` brings back the sample company with Ayşe and Sam and leaves Lale with none.
10. The new screens, in light and dark mode and in both languages, are checked by eye in a real browser and recorded in `docs/STATUS.md`.
