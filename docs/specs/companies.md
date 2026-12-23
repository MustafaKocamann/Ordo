# Companies

A company is a business that uses Ordo: its own records, its own books, its own settings and its own members, which no other company can see. Part of the [spec](../spec.md).

A **company** (Şirket) is the business using Ordo. An **organization** (Kuruluş) is a customer of that business (see [organizations.md](organizations.md)). The two words never stand for each other, on screen or in the code.

## Data model

### companies

| Column | Type | Rules |
| --- | --- | --- |
| id | INTEGER PRIMARY KEY | |
| name | TEXT NOT NULL | required, at most 100 characters after trimming. Not unique: two businesses can share a name |
| address | TEXT | free text |
| tax_office | TEXT | free text |
| tax_number | TEXT | 10 digits for a company, or 11 for a sole trader's national ID number |
| phone | TEXT | as a contact's phone |
| email | TEXT | a valid address |
| website | TEXT | as an organization's website; `https://` is added if the user leaves it out |
| books_opened_at | TEXT | when the company's books were opened (see [Opening the books](accounting.md#opening-the-books)). Set when the company is made, so the opening at start never posts its records twice |

It also has `created_at`, `updated_at`, `created_by` and `updated_by`, like every record (see [Data model](records.md#data-model)). Text is trimmed before saving, and empty optional text is stored as `NULL`.

### memberships

Who belongs to which company. One row for each person, so one company per person.

| Column | Type | Rules |
| --- | --- | --- |
| id | INTEGER PRIMARY KEY | |
| company_id | INTEGER NOT NULL → companies | |
| email_key | TEXT NOT NULL UNIQUE | the member's email, lower-case and trimmed |
| user_id | TEXT → users, UNIQUE, ON DELETE SET NULL | the person, once they've made a request; `NULL` until then |
| created_at | TEXT NOT NULL | |
| created_by | TEXT → users, ON DELETE SET NULL | who added them; `NULL` for the first member and for the migration's |

### company_id on every record

Every organization, contact, deal, product, activity, quote, invoice, bill and journal entry has `company_id INTEGER NOT NULL → companies`, indexed. A quote's or an invoice's lines, and an entry's lines, belong to their document or entry and are reached only through it, so they have no column of their own. The rules that were unique across Ordo are unique within a company (see [records.md](records.md#data-model)).

## Joining a company

- **Setting one up.** Someone signed in who belongs to no company sees the [setup screen](#setup-screen). They name the company and become its first member. Its books are opened at once, with nothing in them.
- **Being added.** A member types someone's email in [Company settings](#company-settings). That person joins the company at their next request to Ordo, whether they're signed in already or sign in later. Until then, the list shows them as not signed in yet.
- **Claiming.** On each request, Ordo looks for the person's membership by their user id. With none, it looks for a membership with their email's key that no one has claimed yet, and claims it, in one write, so two first requests can't both claim it. With none again, the person has no company.
- **Leaving.** A member removes someone other than themselves. At the removed person's next request they have no company: every screen but the setup screen is closed to them, and the browser drops everything it had loaded, whether a 403 or the company check (`GET /api/company` answering `null`) is the first to say so. If the check names a different company (a teammate there added them), the screens load again from the start, with nothing of the old one. Nobody can remove themselves, so a company always keeps a member.
- **No company.** Every route of the records, billing, accounting and Copilot answers 403 `no_company`, "Set up your company to continue.", for someone who belongs to no company. So nobody without a company reads anything or spends Copilot's model calls.

People are still added to Ordo in Supabase's dashboard, with sign-ups off (see [Signing in](accounts.md#signing-in)). Claiming by email is safe only because of that, and because Supabase's "Secure email change" asks both the old and the new address before an email changes: otherwise anyone could take an email someone was added with.

## Separation

- **The company of a request** is the membership of the person in the token, and nothing else: never a request body, a query string or a header.
- **Every query** on a record table keeps to that company: lists, record pages, counts, totals, subqueries, the dashboard, the search, the pipeline's order, the next quote or invoice number, the books and their reports. Every record added gets that company. Lines are read and written only through a document or an entry already found in the company.
- **Another company's record doesn't exist** for a member: its address shows the not-found state, and every route answers 404 `not_found` for its id, as for an id that was never there. 403 would say that it exists.
- **A link to another company's record** (an organization, a contact, a deal, a product or a quote, in a body, in a line or in a query string) gets exactly the answer a missing one gets. A foreign key only says the row exists somewhere.
- **What stays Ordo-wide:** the people in `users` (a record shows its author's name to its own company only), the ids, which come from one counter per table, and the one write lock.
- Row level security stays as it is in [Decisions](architecture.md#decisions): on, with no policies and no rights for Supabase's API roles. Ordo's backend reaches Postgres directly, and keeps companies apart itself.

## Setup screen

- Like the [sign-in screen](accounts.md#sign-in-screen): the page background with no sidebar and no top bar, and in the middle a panel 400px wide with the Ordo wordmark.
- The heading "Set up your company", then "Company name" and a full-width primary "Create company" button, which reads "Creating…" while it saves and ignores further presses.
- Under it, in `ink-muted`: "If your company already uses Ordo, ask a teammate to add your email in Company settings." Then a "Sign out" button.
- It behaves like every other form: React Hook Form with a Zod schema and the name's rules below. Focus is on Company name when it opens; after creating, on the dashboard's heading.
- It follows the theme and the language this browser has saved.

## Company settings

At `/settings/company`, opened from **Company settings** in the [user menu](accounts.md#user-menu). It's laid out as a record page (see [Record pages](interface.md#record-pages)).

- **Header:** "Company settings", with **Edit** as its primary action.
- **Profile:** Name, Tax office, Tax number, Phone, Email and Website, as details in three columns, then Address across the panel's width, as it can run to several lines. An email or web address with no break in it wraps inside its column. An empty one reads "Not set". The website and email are links, as on an organization's and a contact's page.
- **Edit** opens the company form in a dialog: the seven fields, with Name required. Saving shows "Company settings saved", and the top bar's name changes at once.
- **Members:** a list headed "Members", with **Add member** on its right. Each row shows the member's name, or their email if they have none or haven't signed in yet. Under a name comes their email, and "Not signed in yet" until they have signed in. Your own row says "You" and has no Remove. Every other row has **Remove**.
- **Add member** opens a dialog with one field, Email. Saving shows "Member added".
- **Remove** asks first: "Remove {{name}}? They'll no longer see this company's data." with Remove and Cancel. Afterwards, "Member removed", and focus goes to the next member's Remove, or the one before it, or the Members heading when only you are left (as after a delete, in [Keyboard and focus](interface.md#keyboard-and-focus)).
- Using dialogs, not a form on the page, keeps one blocker at a time (see [Forms](interface.md#forms)).

The company's name also shows in the top bar (see [Layout and navigation](interface.md#layout-and-navigation)).

## Data rules

Checked by the forms' Zod schemas and again by the backend, with the same messages. Their cases are in `shared/cases.json`.

| Field | Rule | Message |
| --- | --- | --- |
| Company name | required | "Enter a name" |
| Company name | at most 100 characters after trimming | "Use 100 characters or fewer" |
| Tax number | optional; 10 or 11 digits, spaces ignored | "Enter 10 digits, or 11 for a sole trader" |
| Phone, email, website | as in [Data rules](records.md#data-rules) | the same messages |
| Member email | required | "Enter an email address" |
| Member email | a valid address; in local mode, a local account's address too, since email-validator refuses `.local` names | "Enter a valid email address" |
| Member email | not already in a company | "This person already belongs to a company" (409) |
| Removing a member | not yourself | "You can't remove yourself." (422) |
| Setting up a company | the person belongs to none | "You already belong to a company." (409) |

## API

| Method and path | Purpose |
| --- | --- |
| `GET /api/company` | `{"company": …}`: the profile, or `null` for someone with no company. Answers 200 either way, so the sign-in gate's own check isn't an error |
| `POST /api/company` | Set up a company with the profile's fields; 201 with the profile. It claims a waiting membership first, so someone already added answers 409 |
| `PUT /api/company` | Edit the profile |
| `GET /api/company/members` | Every member: `id`, `email`, `name` (once joined), `joined`, `is_you` |
| `POST /api/company/members` | `{email}`; 201 with the member |
| `DELETE /api/company/members/{id}` | Remove a member; 204. Your own is 422, another company's 404 |

`GET` and `POST /api/company` need a signed-in person only; the other four need a company too, and someone with none gets 403 `no_company`. Every other route but `GET /api/health` and `POST /api/local/sign-in` needs a company too (see [API](architecture.md#api)).

## Decisions

Choices that shape the behaviour in this file, with the reason for each.

- **One company per person.** Switching between companies needs a choice on every screen and a way to say which company a request is for. A business's people work in one business; more can come later.
- **No sign-up page.** People are still added in Supabase's dashboard, with sign-ups off, so nobody holding the public key can make an account, and claiming a membership by email can't be taken over (see [Joining a company](#joining-a-company)).
- **The backend keeps companies apart, not row level security.** The backend reaches Postgres directly as the database's owner, and the tests run on SQLite, which has none. So every query filters by company, and tests go over every route the app has (see [testing.md](testing.md)), so one added later without its filter fails them.
- **404, not 403, for another company's record.** A 403 would tell a member that the id is in use.
- **Adding someone who's in another company says so.** "This person already belongs to a company" tells the person adding them that the email uses Ordo. Hiding it would leave a member waiting for someone who can never join. At this size, and since adding needs the email already, that's accepted.
- **Lines have no `company_id`.** They're always reached through their document or entry, which is checked first. A copy of the parent's company would have to be kept equal to it for nothing, and the tests check every figure built from lines.
- **A new company's books are opened as it's made.** The opening at start opens any company without `books_opened_at`; a company set up on screen has nothing to open, and marking it at once means a start never posts its records a second time.
- **No logo yet, and nothing of the company on the sign-in screen.** Before someone signs in, Ordo doesn't know whose company to show; and a logo needs an upload, its type checked from its bytes, and its storage. Both are for later.
- **The team's data became company 1, "Ordo".** The shared database held one business's data before companies, so the migration put it all in one company, with everyone who had signed in as a member, and a member renames it.
