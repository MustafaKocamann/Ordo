# Products

The products the business sells. Part of the [spec](../spec.md); the rules all records share are in [records.md](records.md).

## Data model

| Column | Type | Rules |
| --- | --- | --- |
| name | TEXT NOT NULL | |
| name_key | TEXT NOT NULL | lower-case name with runs of spaces collapsed; unique within the company (`uq_products_company_name_key`), backing "no two products share a name" |
| description | TEXT | |
| unit_price_cents | BIGINT NOT NULL | 0 to 10,000,000,000,000 ($100 billion), as a deal's value |
| archived | INTEGER NOT NULL | 0 or 1; 0 for a new product |

A product links to no other record. A quote's or an invoice's line can record the product it started from (see [Billing](billing.md)); the line keeps its own description and price.

## API

| Method and path | Purpose |
| --- | --- |
| `GET, POST /api/products` | List (every product, archived ones included, with `archived`) / create |
| `GET, PUT, DELETE /api/products/{id}` | Read (with `created_by_name`) / update / delete |

`archived` goes over the wire as `true` or `false`. A create or an update sends `name`, `description`, `unit_price_cents` and `archived`; a create without `archived` makes an active product.

## Prices

- The unit price is typed in dollars, like a deal's value ("1,250.50", "$4.99"), and goes over the wire as integer cents.
- It's shown with its cents, unlike a deal's value: `$4.99`, `$1,250.00`, `$0.00`. In Turkish: `$4,99`, `$1.250,00`.

## Table

| Table | Columns | Default sort |
| --- | --- | --- |
| Products | Name, Description, Unit price | Name |

- The description shows on one line, cut short with an ellipsis, in `ink-muted`; "–" when there's none.
- **Filter:** a segmented control next to the search box, labelled "Show": **Active**, **Archived** and **All**, each with its count. Active is the default. The choice lives in the address as `?show=archived` or `?show=all`, like the contacts' status filter.
- In the All view, an archived product's row shows an "Archived" chip before its description.
- **Empty states:** no products at all shows "No products yet." with "New product". A filter that leaves nothing shows "No products match this filter." with "Clear filter", which switches to All. A search that finds nothing shows "No products match "…"." with "Clear search".

## Record page

- **Product:** under its name, a link back to Products and who added it (see [Who added each record](accounts.md#who-added-each-record)), and the "Archived" chip if it is. Then its details: unit price and status (Active or Archived), then the description ("No description" when there's none). Edit and Delete.

## Form

- **Product:** name\*, unit price\* (in US dollars), description, and an **Archived** checkbox with the hint "Archived products stay out of the active list." The checkbox is unticked for a new product.
- Saving shows "Product saved".

## Deleting

- "Delete {name}?" with "This can't be undone." Quote and invoice lines made from it stay as they are, without the link, and their quotes and invoices record who deleted it as their last change. Afterwards, "Product deleted".

## Decisions

- **Archiving is a field, edited in the form.** A product no longer sold keeps its name and price for whoever looks it up. A checkbox in the form needs no new endpoint or row action, and a product is made active again the same way.
- **Active is the default view.** The table is for selling from, so it shows what's sold today. All is one click away, and the filter in the address keeps it across refreshes.
- **Prices show their cents.** Deal values are totals and read better in whole dollars; a unit price like $4.99 isn't, and rounding it would show the wrong price.
- **The price's limits are the deal value's.** One set of money rules and messages, already checked by both test suites, and the same limit that keeps a value exact in SQLite and the browser.
- **Names are unique, like organizations'.** Two products with the same name in one catalogue would be a mistake, and the table finds them by name.
- **Products are in the CRM area.** They're what the sales team sells. Inventory, if it comes, will be its own area and can take them over.
