# Billing

Quotes and invoices to our customers, and the bills our suppliers send us. Part of the [spec](../spec.md); the rules all records share are in [records.md](records.md). Billing is its own business area, next to the sales CRM: `backend/ordo/billing/` and `frontend/src/billing/`.

## Data model

### quotes and invoices

| Column | Type | Rules |
| --- | --- | --- |
| number | INTEGER NOT NULL | given by Ordo: one more than the company's largest so far, from 1, so each company starts at 1; unique within the company (`uq_quotes_company_number`, `uq_invoices_company_number`). Shown as `Q-0001` for a quote, `INV-0001` for an invoice |
| organization_id | INTEGER → organizations, ON DELETE SET NULL | required when saved; becomes empty if the organization is deleted |
| contact_id | INTEGER → contacts, ON DELETE SET NULL | optional; a contact at that organization |
| issue_date | TEXT NOT NULL | the quote's or the invoice's date, YYYY-MM-DD |
| expiry_date (quotes) | TEXT NOT NULL | valid until; on or after `issue_date` |
| due_date (invoices) | TEXT NOT NULL | on or after `issue_date` |
| status | TEXT NOT NULL | quotes: `draft`, `sent`, `accepted`, `declined`. Invoices: `draft`, `sent`, `paid` |
| paid_on (invoices) | TEXT | the day it was marked paid |
| quote_id (invoices) | INTEGER → quotes, ON DELETE SET NULL | the quote it was made from |
| notes | TEXT | printed on the PDF |

### quote_lines and invoice_lines

| Column | Type | Rules |
| --- | --- | --- |
| quote_id / invoice_id | INTEGER NOT NULL → its document, ON DELETE CASCADE | |
| position | INTEGER NOT NULL | the line's place, from 0 |
| product_id | INTEGER → products, ON DELETE SET NULL | optional: the product the line was taken from |
| description | TEXT NOT NULL | |
| quantity | INTEGER NOT NULL | 1 to 1,000,000 |
| unit_price_cents | BIGINT NOT NULL | a deal value's money rules |

A line's amount is quantity × unit price, and a document's total is the sum of its lines, all in integer cents. The total can't pass $100 billion. A line keeps its description and price when its product is changed or deleted: what was quoted stays quoted.

### bills

| Column | Type | Rules |
| --- | --- | --- |
| number | TEXT NOT NULL | the supplier's own bill number |
| number_key | TEXT NOT NULL | the supplier's key and the number's, lower-case, with runs of spaces collapsed; unique within the company (`uq_bills_company_number_key`) |
| supplier | TEXT NOT NULL | the supplier's name |
| category | TEXT NOT NULL | one of the categories below |
| amount_cents | BIGINT NOT NULL | a deal value's money rules |
| bill_date | TEXT NOT NULL | |
| due_date | TEXT NOT NULL | on or after `bill_date` |
| paid_on | TEXT | the day it was marked paid; empty while unpaid |
| notes | TEXT | |

**Categories**, in this order: Inventory (`inventory`), Raw materials (`raw_materials`), Shipping (`shipping`), Utilities (`utilities`), Rent (`rent`), Software (`software`), Equipment (`equipment`), Professional services (`professional_services`), Office supplies (`office_supplies`), Other (`other`). `shared/cases.json` lists them for both test suites.

## Statuses

What a list or a page shows is worked out from the stored status and today, like a [late deal](deals.md#late-deals), and is what the API sends as `status`:

| Record | Shown status | When |
| --- | --- | --- |
| Quote | Draft, Accepted, Declined | as stored |
| Quote | Sent | sent, valid until today or later |
| Quote | **Expired** | sent, with a valid-until date before today |
| Invoice | Draft, Paid | as stored |
| Invoice | Sent | sent, due today or later |
| Invoice | **Overdue** | sent, with a due date before today |
| Bill | Paid | `paid_on` is set |
| Bill | Unpaid | not paid, due today or later |
| Bill | **Overdue** | not paid, with a due date before today |

Badge colours: Draft in mist, Sent in cerulean, Expired in marigold, Accepted and Paid in sea green, Declined and Overdue in raspberry, Unpaid in coral.

### Changing a status

Each change is its own endpoint, refused with a 409 and its message from any other status:

| Action | From | To | Refused with |
| --- | --- | --- | --- |
| **Mark as sent** (quote or invoice) | draft | sent | "Only a draft can be marked as sent." |
| **Mark as accepted** (quote) | sent or expired | accepted | "Only a sent quote can be marked as accepted." |
| **Decline** (quote) | draft, sent or expired | declined | "Only a draft or sent quote can be declined." |
| **Mark as paid** (invoice) | sent or overdue | paid, `paid_on` today | "Only a sent invoice can be marked as paid." |
| **Mark as unpaid** (invoice) | paid | sent | "Only a paid invoice can be marked as unpaid." |
| **Mark as paid** (bill) | unpaid or overdue | paid, `paid_on` today | "This bill is already paid." |
| **Mark as unpaid** (bill) | paid | unpaid | "This bill isn't paid yet." |
| **Create invoice** (quote) | accepted, not invoiced yet | a new draft invoice | "Only an accepted quote can be invoiced."; "This quote has already been invoiced." |

Only a draft quote or invoice can be saved again: a change to any other is refused with "Only a draft can be changed. Copy it to a new draft to make changes." **Copy to new draft** works from any status: a new draft with the same organization, contact, lines and notes, dated today, valid for 30 days (a quote) or due in 30 days (an invoice). **Create invoice** does the same from an accepted quote, once, linking the invoice to it. A bill can be edited in any status.

### Entries in the books

Invoice and bill actions also write journal entries, in the same transaction as the change, so there is never a change without its entries or entries without their change. [accounting.md](accounting.md#the-entries-each-action-makes) has each entry's accounts, amounts and dates; in short:

| Action | Its entries |
| --- | --- |
| Mark an invoice as sent | Receivable and Revenue up by the total, dated its `issue_date` |
| Mark an invoice as paid | the total from Receivable to Cash, dated its `paid_on` |
| Mark an invoice as unpaid | the payment's entry reversed, on the payment's date |
| Delete a sent or paid invoice | its payment reversed if it has one, then its issue, each on its own date |
| Add a bill | its category's expense up and Payable up by the amount, dated its `bill_date` |
| Change a bill's amount, category or bill date | its entry reversed and written again; a paid bill's payment too when the amount changed |
| Mark a bill as paid or unpaid | the amount from Payable to Cash, dated its `paid_on`, or that entry reversed |
| Delete a bill | its payment reversed if it has one, then its entry |

Nothing else makes an entry: a draft invoice, a quote, Copy to new draft, Create invoice, and a change to a bill's number, supplier, due date or notes make none. Deleting a record doesn't delete its entries; it reverses them.

## API

| Method and path | Purpose |
| --- | --- |
| `GET, POST /api/quotes` | List / create (a draft) |
| `GET, PUT, DELETE /api/quotes/{id}` | Read (with its lines, `created_by_name` and `invoice_id`) / update a draft / delete |
| `POST /api/quotes/{id}/send`, `/accept`, `/decline` | Change its status; answers with the quote |
| `POST /api/quotes/{id}/copy` | Copy to a new draft quote (201) |
| `POST /api/quotes/{id}/invoice` | Create a draft invoice from it (201) |
| `GET, POST /api/invoices` | List / create (a draft) |
| `GET, PUT, DELETE /api/invoices/{id}` | Read (with its lines, `created_by_name` and `quote_number`) / update a draft / delete |
| `POST /api/invoices/{id}/send`, `/pay`, `/unpay` | Change its status |
| `POST /api/invoices/{id}/copy` | Copy to a new draft invoice (201) |
| `GET, POST /api/bills` | List / create |
| `GET, PUT, DELETE /api/bills/{id}` | Read (with `created_by_name`) / update / delete |
| `POST /api/bills/{id}/pay`, `/unpay` | Mark paid (today) or unpaid |

A quote or invoice is saved with `organization_id`, `contact_id`, `issue_date`, its `expiry_date` or `due_date`, `notes` and `lines`, each line with `product_id`, `description`, `quantity` and `unit_price_cents`. The answer adds `number`, `status`, `total_cents`, `organization_name`, `contact_name` and, for each line, `amount_cents`. A list row has the number, organization, dates, status and total, without lines.

## Lists

| Table | Columns | Default sort | Filter (`?show=`) |
| --- | --- | --- | --- |
| Quotes | Number, Organization, Date, Valid until, Total, Status | Number, newest first | All, Draft, Sent, Expired, Accepted, Declined |
| Invoices | Number, Organization, Date, Due date, Total, Status | Number, newest first | All, Draft, Unpaid, Overdue, Paid |
| Bills | Bill number, Supplier, Category, Bill date, Due date, Amount, Status | Due date | All, Unpaid, Overdue, Paid |

- The filter is a segmented control next to the search box, labelled "Show", each choice with its count, All by default. It lives in the address like the products' filter. Unpaid holds every sent invoice and every bill not paid yet, overdue ones included (a draft invoice isn't unpaid yet: it's under Draft); Overdue only those past their due date.
- A quote or invoice opens on its page from its number; **New quote** and **New invoice** open an empty editor. **New bill** opens the bill form. Each row's "⋯" menu has Edit and Delete; Edit on a quote or invoice opens its page.
- **Empty states**, as the other lists: "No quotes yet." with "New quote", "No quotes match this filter." with "Clear filter", "No quotes match "…"." with "Clear search"; the same for invoices and bills.

## Quote and invoice pages

- **Header:** the number (or "New quote", "New invoice") and its status badge; under it a link back to the list and who added it. For an invoice made from a quote, "From Q-0003", linking to it; for an invoiced quote, "Invoiced as INV-0004".
- **Actions**, by status. Quote: Draft has Save quote, Mark as sent, Decline, Copy to new draft, Download PDF and Delete; Sent and Expired have Mark as accepted, Decline, Copy to new draft, Download PDF and Delete; Accepted has Create invoice, or Open invoice once one exists, Copy to new draft, Download PDF and Delete; Declined has Copy to new draft, Download PDF and Delete. Invoice: Draft has Save invoice, Mark as sent, Copy to new draft, Download PDF and Delete; Sent and Overdue have Mark as paid; Paid has Mark as unpaid; each also has Copy to new draft, Download PDF and Delete. A new one has Save and Download PDF.
- **Editor**, on the left: Organization\*, Contact (that organization's contacts), the date\*, Valid until\* or Due date\*, then the lines, then Notes. Each line has a product to start from (picking one fills in its name and unit price, both still editable), Description\*, Qty\*, Unit price\* and its amount, and can be removed; **Add line** adds one. The total shows under the lines. A new quote is dated today and valid for 30 days; a new invoice is due in 30 days; both start with one empty line. Anything but a draft shows its fields read-only, with "Only drafts can be changed. Copy to a new draft to make changes."
- **PDF preview**, on the right: the PDF itself, as the customer will see it, redrawn a moment after each change in the editor, with the whole page in view at any width.
- **Accounting**, under both, on a saved invoice only (not on a quote or a new invoice): the entries the invoice made in the books, in two sections, the invoice's own (its issue and its reversal) and **Payment** (its payment and its reversals), a section left out when it has none; a draft says "No entries yet." Each entry is shown as in [accounting.md](accounting.md#how-an-entry-reads). The panel is drawn by `DocumentPage` for the invoice kind, since a new or a missing invoice has no panel. After a status change the page refreshes everything, the panel included, so a new entry shows without a reload.
- Any action on a draft with unsaved changes (Mark as sent, Decline, Copy to new draft) saves them first; an invalid form saves nothing and shows its messages. Leaving the page with unsaved changes asks first, as a form dialog does. After a save, "Quote saved" or "Invoice saved"; after each status change its own message ("Quote marked as sent", "Quote declined", "Quote marked as accepted", "Invoice marked as sent", "Invoice marked as paid", "Invoice marked as unpaid"). Copy and Create invoice open the new draft, saying "Copied to a new draft" or "Invoice created". After a status change, focus goes to the heading, which shows the new status; after Remove line, to the description of the line now in its place.
- **Delete:** "Delete Q-0004?" with "This can't be undone." An invoice made from a deleted quote stays, without its link. Afterwards, "Quote deleted" or "Invoice deleted", back on the list.

## The PDF

- A4, made in the browser with `@react-pdf/renderer`, in Instrument Sans (its Latin and Latin Extended files, so Turkish letters show) and the interface's language.
- At the top, the brand's three bars, the title ("Quote" or "Invoice") and the number; on the right the date and valid-until or due date. Then "For" (a quote) or "Bill to" (an invoice): the organization and the contact. Then the lines: Description, Qty, Unit price and Amount, with prices shown with their cents, as a product's price is. Then the total, the notes, and "All prices are in US dollars." at the foot.
- **Download PDF** saves what the preview shows, named after the number: `Q-0004.pdf`, `INV-0002.pdf`. A new one not yet saved is `quote.pdf` or `invoice.pdf`.
- The library is loaded only when a quote or invoice page opens, so the rest of Ordo loads as fast as before.

## Bill page and form

- **Page:** under the bill number, a link back to Bills, who added it, and its status badge. Its details: supplier, category, amount, bill date, due date, paid on ("Not paid yet" until it is), notes ("No notes" when there are none). Mark as paid or Mark as unpaid, Edit and Delete. "Bill marked as paid", "Bill marked as unpaid".
- **Accounting**, under the details: the bill's entries, in the same two sections, the bill's own (Bill: its adding, and each change's reversal and new entry) and **Payment**. It refreshes after Mark as paid, Mark as unpaid and an edit.
- **Form:** Bill number\*, Supplier\*, Category\* (a select), Amount\* (in US dollars), Bill date\*, Due date\*, Notes. A new bill is dated today and due in 30 days. Saving shows "Bill saved".
- **Delete:** "Delete bill {number}?" with "This can't be undone." Afterwards, "Bill deleted".

## Data rules

Checked by each form's Zod schema and again by the backend, with the same messages; every case is in `shared/cases.json`.

| Field | Rule | Message |
| --- | --- | --- |
| Quote or invoice organization | required, and must exist | "Choose an organization"; "This organization doesn't exist. It may have been deleted." |
| Quote or invoice contact | optional; must exist and be at the organization | "This contact doesn't exist. It may have been deleted."; "This contact isn't at this organization" |
| Date, bill date | a real date | "Choose a date" |
| Valid until | a real date, not before the quote's date | "Choose a date"; "Choose a date on or after the quote's date" |
| Due date | a real date, not before the invoice's or the bill's date | "Choose a due date"; "Choose a due date on or after the invoice's date"; "Choose a due date on or after the bill's date" |
| Lines | at least one; total up to $100 billion | "Add at least one line"; "The total can be at most $100 billion" |
| Line description | required | "Enter a description" |
| Line quantity | a whole number from 1 to 1,000,000 | "Enter a whole number from 1 to 1,000,000" |
| Line unit price | a deal value's money rules | "Enter a unit price"; "Enter an amount of $0 or more"; "Enter an amount up to $100 billion" |
| Line product | optional; must exist | "This product doesn't exist. It may have been deleted." |
| Bill number | required; unique for its supplier, ignoring capitals and extra spaces | "Enter the bill number"; "This supplier already has a bill with this number" |
| Supplier | required | "Enter the supplier" |
| Category | one of the categories | "Choose a category" |
| Bill amount | a deal value's money rules | "Enter an amount"; "Enter an amount of $0 or more"; "Enter an amount up to $100 billion" |

## Decisions

- **Billing is its own area.** Quotes, invoices and bills are the start of the ERP side, and [architecture.md](architecture.md) puts a new business area in its own folder on both sides. It reads the CRM's organizations, contacts and products; the CRM knows nothing of it beyond counting an organization's documents before a delete.
- **A quote is invoiced once.** A second invoice from the same quote would bill the customer twice. Copy to new draft is there for a repeat order.
- **Only drafts change.** What a customer was sent must stay as it was sent. Copy to new draft is one click, so a correction costs nothing and the history stays true.
- **Expired and overdue are worked out, not stored.** Like a late deal, they change with the date alone, so storing them would need a job to keep them right.
- **Numbers are Ordo's for quotes and invoices, the supplier's for bills.** We number what we send, in order; a bill already has the supplier's number, and the same number from two suppliers is two bills.
- **The supplier is a name, not an organization.** Organizations are the customers we sell to; making suppliers into them would fill the CRM's lists with companies nobody sells to. A supplier list can come with purchasing.
- **The contact rule is checked when the links change.** As for a deal's main contact ([records.md](records.md#decisions)): a draft whose contact has since moved to another organization can still be saved, and changing the organization or the contact checks it again.
- **Lines copy the product, not link to it.** A quote records the price it was given at; changing or archiving a product later doesn't change it.
- **The PDF is made in the browser.** The preview and the download are the same file, it needs no server work on Render's free plan, and the browser already has the brand's fonts in the bundle. `@react-pdf/renderer` lays it out with React, as the rest of the interface is, and embeds the font, which plain PDF fonts can't do for Turkish letters. It's big, so it loads only when a quote or invoice opens: `PdfPreview` reaches `billing/pdf/render` by `import()`, and an ESLint rule refuses a static import of the library or of `billing/pdf/`'s render, document and fonts files, by any path (`../pdf/render`, `./render`), anywhere but those three files and render's test, `PdfPreview` included (30 Dec 2026; the review found the first version let both through). `fonts.test.ts` checks the Latin Extended files are registered in every weight.
- **The preview's frame marks its own focus.** Tab moves into the browser's PDF viewer, and Chrome then matches no focus selector on the frame, so it showed no ring. `PdfPreview.tsx` sets `data-focused` on the frame while focus is inside it, and the ring is drawn inside its edge, since the preview's box clips anything outside. The Tab walk found it once a quote's and an invoice's page joined it (23 Dec 2026).
- **The preview fits the whole page.** Its box has an A4 page's shape, so the browser's viewer is asked to fit the page (`#view=Fit`); fitting only the width cut off the bottom and the right edge. The dark grey round the page is the viewer's own, which a page can't change.
- **No taxes yet.** The business sells to the trade, and taxes need rules per customer that belong in their own change. The books keep a Tax payable account at zero for it.
- **The books are written by the actions, not found afterwards.** The routes call the journal on the connection they already hold, so a failure in either undoes both. Working the books out from the records afterwards would lose what a deleted or changed record once was.
