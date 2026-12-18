# Intent: products

## Problem

The team sells from a catalogue of products, but Ordo has no list of them. Prices live in a spreadsheet. A product that's no longer sold has to be deleted or kept, with nothing in between.

## Proposed outcome

A sixth section in the sidebar, **Products**, after Organizations. It is a table of the products the business sells, each with a name, a description and a unit price in US dollars. Like the other sections, it has a search box, columns sorted by clicking their headings, **New product**, and edit and delete on each row. Each product opens on its own page.

A product that's no longer sold can be **archived** instead of deleted. Archived products stay out of the table by default. A filter above the table switches between Active, Archived and All, and an archived product can be made active again.

## Constraints

- A product is a record like the others: it keeps who added it and when, shows who added it, and is shared by the whole team.
- Data rules, checked by the form's Zod schema and again by the backend, with the same messages, and listed in `shared/cases.json`:
  - Name is required, and unique, ignoring capitals and extra spaces: "A product with this name already exists".
  - Unit price is required, from $0 to $100 billion, with at most 2 decimals, the same rules as a deal's value: "Enter a unit price", "Enter an amount of $0 or more", "Enter an amount up to $100 billion".
  - Description is optional free text.
- A unit price shows with its cents ($4.99, $1,250.00), because a catalogue price isn't rounded to the dollar. In Turkish it reads $4,99.
- The filter lives in the URL, like the contacts' status filter.
- Deleting asks first and can't be undone. Nothing else links to a product, so nothing else changes.
- The schema change is a new Alembic migration, so the shared Supabase database keeps its data. The new table is closed to Supabase's Data API, as every table is.
- The sample data gains a catalogue of products, a few of them archived. The existing sample records stay exactly as they are.
- English and Turkish, light and dark mode, following the brand.
- No new dependencies.

## Not in this change

- Linking products to deals: quantities, line items, a deal's value worked out from its products.
- Stock, SKUs, categories, product images, other currencies or taxes.
- Products in the top-bar search, or on the dashboard.
- Importing or exporting the catalogue.

## Area files this change touches

[spec.md](../../spec.md) (the sections, the kinds of record, the Quality bar, the index), [interface.md](../../specs/interface.md) (the sidebar, routes, tables), [records.md](../../specs/records.md) (the data rules), [languages.md](../../specs/languages.md) (the glossary, the price format), [sample-data.md](../../specs/sample-data.md), [architecture.md](../../specs/architecture.md) (the layout) and [testing.md](../../specs/testing.md). A new area file, `products.md`, holds the table, endpoints, list, page and form.

## Success criteria

1. `npm run check` passes, and CI is green on the last commit.
2. A product can be added, found by searching, sorted, edited and deleted from the table, and every change is still there after a refresh and for a teammate.
3. Archiving a product moves it from Active to Archived; making it active again moves it back. The filter is kept in the address.
4. An invalid form can't be saved and says what's wrong next to each field. The same data sent straight to the API is refused with the same message.
5. The migration runs on a database that already holds data and loses none of it.
6. The new screens, in light and dark mode and in both languages, are checked by eye in a real browser, and recorded in `docs/STATUS.md`.
