# Intent: billing

## Problem

The team quotes prices to customers, invoices them and pays its own suppliers, but none of it is in Ordo. Quotes are typed in a word processor and saved as PDFs by hand, nobody can see which quotes are still waiting for an answer or have run out, and unpaid bills sit in an inbox until someone notices they're late.

## Proposed outcome

Three new sections in the sidebar, after Products: **Quotes**, **Bills** and **Invoices**. They make a new business area, billing, next to the sales CRM.

- **Quotes.** A quote is a priced offer to one of our organizations, with lines taken from the products or typed in. Its page is an editor with a live PDF preview beside it, showing exactly what the customer will get. **Save quote**, **Mark as sent**, **Decline**, **Copy to new draft** and **Download PDF** all work from that page. The list filters by status: **Draft**, **Sent**, **Expired**, **Accepted** and **Declined**, with All as the default. A sent quote past its valid-until date is expired. An accepted quote can be turned into an invoice.
- **Invoices.** The same editor and preview for what we bill customers, with a due date. An invoice is drafted, sent and marked paid; a sent invoice past its due date is overdue. The list filters by **Draft**, **Unpaid**, **Overdue** and **Paid**.
- **Bills.** What suppliers bill us: the supplier's **bill number**, the supplier, a **category**, the amount, the bill date and the due date. The list filters by **All**, **Unpaid**, **Overdue** and **Paid**, and a bill is marked paid or unpaid from its page.

## Constraints

- Every quote, invoice and bill is a record like the others: it keeps who added it and when, shows who added it, and is shared by the whole team.
- Data rules are checked by the forms' Zod schemas and again by the backend, with the same messages, listed in `shared/cases.json`. Amounts follow a deal value's money rules.
- Only a draft quote or invoice can be changed. Anything else is copied to a new draft first, so what a customer was sent never changes under them.
- Expired and overdue are worked out from today, like a late deal, and never stored.
- The PDF uses the brand's font and colours, works in both languages (Turkish letters included), and is made in the browser.
- The schema change is a new Alembic migration, so the shared Supabase database keeps its data. The new tables are closed to Supabase's Data API.
- The sample data gains quotes, invoices and bills in every status. The existing sample records stay exactly as they are.
- English and Turkish, light and dark mode, following the brand.
- One new dependency, `@react-pdf/renderer`, for making the PDF: it's the popular React library for it, and the brand font needs a library that can embed it.

## Not in this change

- Taxes, discounts, other currencies, and payment terms beyond a due date.
- Emailing a quote or invoice from Ordo: Mark as sent records that it went, and Download PDF gives the file to attach.
- Partial payments, credit notes, recurring invoices, and bill line items.
- The company's own name, address and logo on the PDF: that waits for the company settings change.
- Billing figures on the dashboard, and quotes, invoices or bills in the top-bar search.

## Area files this change touches

[spec.md](../../spec.md) (the sections, the kinds of record, the Quality bar, the index), [interface.md](../../specs/interface.md) (the sidebar, routes, tables), [records.md](../../specs/records.md) (the data rules), [organizations.md](../../specs/organizations.md) (deleting), [languages.md](../../specs/languages.md) (the glossary), [sample-data.md](../../specs/sample-data.md), [architecture.md](../../specs/architecture.md) (the layout, the libraries) and [testing.md](../../specs/testing.md). A new area file, `billing.md`, holds the tables, endpoints, statuses, lists, pages, forms and the PDF.

## Success criteria

1. `npm run check` passes, and CI is green on the last commit.
2. A quote can be made from products and typed lines, saved, previewed, downloaded as a PDF, marked as sent, accepted or declined, and copied to a new draft; every change is still there after a refresh and for a teammate.
3. The quotes list shows each status under its own filter, and a sent quote past its valid-until date shows as expired. The filter is kept in the address.
4. An invoice can be made from an accepted quote or from scratch, sent, marked paid and downloaded as a PDF; an overdue one shows as overdue.
5. A bill can be added with its number and category, found, edited, marked paid and deleted, and the All, Unpaid, Overdue and Paid filters show the right bills.
6. An invalid form can't be saved and says what's wrong next to each field. The same data sent straight to the API is refused with the same message.
7. The migration runs on a database that already holds data and loses none of it.
8. The new screens, in light and dark mode and in both languages, are checked by eye in a real browser, and recorded in `docs/STATUS.md`.
