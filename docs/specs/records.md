# Records

What organizations, contacts, deals, products and activities share. Each one's own columns, endpoints and screens are in its file: [organizations.md](organizations.md), [contacts.md](contacts.md), [deals.md](deals.md), [products.md](products.md) and [activities.md](activities.md). Quotes, invoices and bills follow the same rules; their own are in [billing.md](billing.md). Part of the [spec](../spec.md).

## Data model

All five tables have `id INTEGER PRIMARY KEY`, `company_id` (`INTEGER NOT NULL → companies`, indexed: the [company](companies.md) the record belongs to), `created_at` and `updated_at` (local ISO datetime, set by the backend), and `created_by` and `updated_by` (`TEXT NULL → users, ON DELETE SET NULL`, the people who added it and last changed it; see [Who added each record](accounts.md#who-added-each-record)). Records from the sample data have neither. Text is trimmed before saving, and empty optional text is stored as `NULL`.

Every rule below that says unique means unique within the company: two companies can each have an organization called Acme. Every query keeps to the company of the person asking (see [Separation](companies.md#separation)).

Indexes: each table's `company_id`, `contacts.organization_id`, `deals.organization_id`, `deals.contact_id`, `deals(company_id, stage, position)`, `activities.contact_id`, `activities.deal_id`, `activities.happened_at`, `activities.follow_up_date`.

## Linking and consistency

- Links always point at records that exist in the same company: a form only offers the company's existing records to link to, deleting follows the rules in [Deleting](#deleting), and an id of another company's record, sent straight to the API, gets the same answer as an id that doesn't exist.
- A deal's main contact must belong to the deal's organization. This is checked only when the deal is created, or when its organization or main contact changes (see [Decisions](#decisions)).
- An activity needs a contact, a deal, or both. This is checked when it's created or when its links change. An orphaned activity can still be edited, marked done or deleted without relinking.
- When an activity has both, the contact must belong to the deal's organization. This is checked under the same conditions.
- When an activity is logged from a deal, the contact picker offers that organization's contacts, with the deal's main contact preselected. When it's logged from a contact, the deal picker offers deals of the contact's organization, with none preselected. A contact with no organization can't be linked to a deal, and the picker says why.
- `stage_change` entries can't be created, edited or deleted through the API.
- An [import](import.md#linking-by-name) links a contact or a deal to its organization by the organization's name, compared as the unique rule compares it, and skips a record that's already in the company by the same rules (see [Duplicates](import.md#duplicates)).
- A follow-up can only be marked done if it has a follow-up date. Clearing the date also clears "done".

## Deleting

Deleting always asks first and says what will happen to linked records. It never removes linked records: they are kept and unlinked. Each delete runs in one transaction; the foreign keys' `SET NULL` is only a safety net.

| Deleting | What happens to linked records |
| --- | --- |
| Organization | Its contacts and deals stay, with no organization, and so do its quotes and invoices; the dialog mentions those only when there are some. |
| Contact | Deals where they're the main contact stay, with no main contact. Their quotes and invoices stay, with no contact, and the dialog says so when there are some. Their activities stay. `contact_deleted` is set on each one. |
| Deal | Its activities, including stage changes, stay. `deal_deleted` is set on each one. |
| Product | Quote and invoice lines made from it stay, with their description and price, without the link. |
| Quote | An invoice made from it stays, without the link. |
| Activity | Nothing else changes. |

`GET /api/{resource}/{id}/delete-impact` returns the counts for the confirmation dialog. Examples of the dialog's wording:

- "Delete Northgate Supply? Its 4 contacts and 3 deals will be kept, without an organization. Its quotes and invoices will be kept, without an organization. This can't be undone."
- "Delete Dana Reyes? 2 deals will be kept with no main contact. 5 activities will be kept: 3 stay on their deals, and 2 will only show on the dashboard, labelled Deleted contact."

An activity linked to both a contact and a deal stays in the timeline of whichever is left. An activity with neither left shows only in the dashboard's recent activity and follow-ups, labelled "Deleted contact" or "Deleted deal", so the history is kept.

## Data rules

Each rule is checked by the Zod schema in the form, so mistakes are caught before saving, and again by the backend, which refuses invalid data. Both use the messages below, so the user sees the same wording whichever catches the problem. `shared/cases.json` holds cases that both test suites check.

| Field | Rule | Message |
| --- | --- | --- |
| Any required field | not blank after trimming | "Enter a name" / "Choose an organization" / "Enter a value" etc., naming the field |
| Organization name | unique in the company, ignoring capitals and extra spaces | "An organization with this name already exists" |
| Product name | unique in the company, ignoring capitals and extra spaces | "A product with this name already exists" |
| Website | valid http(s) address | "Enter a valid web address, like example.com" |
| Email | valid address | "Enter a valid email address" |
| Email | unique among the company's contacts, ignoring capitals | "Another contact already uses this email" |
| Phone | digits, spaces and `+ - ( )`, at least one digit | "Use only digits, spaces and + - ( )" |
| Value | number ≥ 0 with at most 2 decimals | "Enter an amount of $0 or more" |
| Value | at most $100 billion | "Enter an amount up to $100 billion" |
| Unit price | the same two rules as Value | "Enter an amount of $0 or more" / "Enter an amount up to $100 billion" |
| Probability | whole number 0–100 | "Enter a whole number from 0 to 100" |
| Close date | a valid date | "Choose a close date" |
| Main contact | belongs to the deal's organization | "This contact isn't at the deal's organization" |
| Activity links | a contact or a deal | "Link this to a contact or a deal" |
| Activity contact + deal | contact belongs to the deal's organization | "This contact isn't at the deal's organization" |
| When it happened | not in the future | "This can't be in the future. Use a follow-up date for things still to do" |
| Done | needs a follow-up date | "Add a follow-up date first" |

Required fields: organization name; contact name and status (lead by default); deal name, organization, stage, value and close date; product name and unit price ("Enter a unit price"); activity type, description, when it happened, and a contact or a deal.

The rules for quotes, invoices and bills are in [billing.md](billing.md#data-rules).

Uniqueness can only be fully checked on the server. The form shows the server's message next to the field without losing anything typed.

## Several people, one set of data

Everyone in a company works on the same records: the company's.

- **Seeing others' changes:** a screen shows a teammate's change the next time it loads its data: on opening the screen, after a save of your own, or on coming back to Ordo's tab from another tab or app. An open screen doesn't change while you're looking at it.
- **An open form keeps what's typed:** an edit form takes the record's values once, when it opens. A reload while it's open, with a teammate's change in it, doesn't touch the form; saving still sends the whole form (see the next point).
- **A reload that fails:** if loading a screen's data again fails (the server down for a moment, say), the screen keeps what it showed, and an open form keeps what's typed. This holds for record pages, the tables, the pipeline, the dashboard and the timelines. On a record page, a 404 still shows the not-found state, since the record is gone.
- **Two people editing the same record:** the later save wins, without a warning. A save sends the whole form, so it also puts back any field the other person changed in the meantime.
- **A record someone else deleted:** its page shows the not-found state (see [Error states](interface.md#error-states)). Saving an edit to it, or moving its card, fails with a toast, and the card goes back.
- **Two people moving cards at once:** each move is placed from the order the server holds at that moment, and the columns are renumbered in one write, so both moves land and no position is lost.

## Decisions

Choices that shape the behaviour in this file, with the reason for each.

- **The later save wins.** Warning about a conflicting edit needs a version on every record and a screen to settle the difference. A team of a handful of people rarely edits the same record in the same minute, so that's for later (see [Not in Ordo yet](../spec.md#not-in-ordo-yet)).
- **Data loads again when you come back to the tab.** With one person, nothing could change while the tab was in the background. With a team, a screen left open over lunch would show the morning's pipeline. Loading again on return is cheap at this volume, and nothing typed in an open form is replaced.
- **A screen keeps its data when a reload fails.** Loading again on return to the tab means a reload can now fail while someone is in the middle of an edit. Swapping the screen for an error would throw away an open form for a hiccup the next reload fixes. Only a 404 on a record page says the record is really gone, so only that replaces a screen that has loaded.

- **Same-organization rules are checked only when a link changes.** A deal's main contact, and the contact on an activity linked to both, must be at the deal's organization. A contact can later move, and an organization can be deleted, so checking on every save could make fixing a deal's value fail because of a contact who moved months ago. The rule is checked only when the organization or contact on that record changes. A deal left with no organization must get one the next time it's edited.
