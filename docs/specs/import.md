# Import

Bringing organizations, contacts, deals and products into Ordo from a CSV file or pasted rows: a Salesforce Data Loader export, another system's export, or a spreadsheet. Part of the [spec](../spec.md).

Nothing is saved until the person accepts the preview. The server keeps nothing between requests: the browser holds the text and sends it each time, and the import adds no table.

## Reading the text

The code is in `backend/ordo/imports/`: `parse.py` reads the text, `formats.py` holds the fixed rules and the mapping.

- **Limits:** up to 1 MB of text (counted in UTF-8 bytes) and 1,000 rows. The size is checked before anything is read, the rows before any is checked.

  | Case | Status and code | Message |
  | --- | --- | --- |
  | Over 1 MB | 413 `import_too_large` | "This is over 1 MB. Split it into smaller files." |
  | Over 1,000 rows | 422 `import_too_many_rows` | "This has more than 1,000 rows. Split it into smaller files." |
  | Column names and no rows | 422 `import_no_rows` | "There are no rows under the column names." |

- **The header** is the first line that isn't blank. A byte-order mark before it is dropped.
- **The separator** is the one of tab, `;` and `,` that splits the header into the most columns, outside quotes. A tie goes to the tab, then the semicolon, since a comma is the likeliest inside a value.
- **Rows** are read with Python's `csv` module, so a quoted value can hold the separator, quotes and line breaks, as Data Loader writes them. Blank lines are skipped. Each row keeps the line it starts on in the file, counting the line breaks inside quotes, so the person can find it.
- **One value** is read as Ordo stores it, or passed on as the text it was, so the area's own rules refuse it with the form's message. No reading makes up a message of its own.
  - An amount: `$` and spaces are dropped; then, by the mapping's `amounts`, `1,234.56` (`dot`) or `1.234,56` (`comma`), with the thousands grouped by threes or not at all and at most two decimals. It becomes whole cents through `Decimal`, never a float. `-40`, `12.345` in the `dot` style, or `about 400` stay as text.
  - A date: an ISO date, or a date-time whose date is taken (`2026-12-27T00:00:00.000Z`), reads the same whatever the style. Otherwise, by the mapping's `dates`, day first (`dmy`: `27.12.2026`, `27/12/2026`) or month first (`mdy`: `12/27/2026`). The `iso` style reads nothing else.
  - A probability: a whole number, with an optional `%` and a decimal part of zeros (`60.0`).
  - A blank value is no value.

## The mapping

A mapping is the whole plan for reading a text: the same object whether it comes from the fixed rules, the model or the person.

| Key | What it holds |
| --- | --- |
| `kind` | `organizations`, `contacts`, `deals` or `products` |
| `columns` | one entry per header, in order: a field of the kind, or `null` for "Don't import" |
| `amounts` | `dot` or `comma` |
| `dates` | `iso`, `dmy` or `mdy` |
| `values` | for deals `{"stage": {source text: stage}}`, for contacts `{"status": {source text: status}}` |

Each kind has a fixed list of fields, and a mapping can name no other. A field goes to one column at most. Anything else is refused: an unknown key, another kind's field, a field twice, a `values` entry for a field the kind doesn't have or with a target that isn't an Ordo stage or status, more than 100 values, or a source text over 200 characters.

| Kind | Fields (required in bold) |
| --- | --- |
| organizations | **name**, website, industry, notes |
| contacts | **name**, or **first_name** and **last_name** (one is enough), email, phone, mobile_phone, job_title, organization, status |
| deals | **name**, **organization**, **stage**, **value**, probability, **close_date** |
| products | **name**, description, **unit_price** |

## The fixed rules

Headers and values are compared ignoring capitals, extra spaces and Turkish dots (`OLASILIK` is `Olasılık`).

**The headers Ordo knows:**

- Salesforce Data Loader's columns, which it writes as in the export's query, often in capitals: an Account's `Name`, `Website`, `Industry`, `Description` (Notes); a Contact's `FirstName`, `LastName`, `Name`, `Email`, `Phone`, `MobilePhone`, `Title` (Job title), `Account.Name` (Organization); an Opportunity's `Name`, `StageName`, `Amount`, `Probability`, `CloseDate`, `Account.Name`; a PricebookEntry's `Product2.Name` or `Name`, `Product2.Description`, `UnitPrice`.
- Ordo's own field labels, in English and as the Turkish screens show them: Name (Ad), Website (Web sitesi), Industry (Sektör), Notes (Notlar), Email (E-posta), Phone (Telefon), Job title (Unvan), Organization (Kuruluş), Status (Durum), Stage (Aşama), Value (Tutar), Probability (Olasılık), Close date (Kapanış tarihi), Description (Açıklama), Unit price (Birim fiyat).
- Any other column is "Don't import" until the person or the model maps it. When two columns name the same field, the first one takes it.

**The values Ordo knows:** Salesforce's stages (Prospecting is New; Qualification and Needs Analysis are Qualified; Value Proposition, Id. Decision Makers, Perception Analysis and Proposal/Price Quote are Proposal; Negotiation/Review is Negotiation; Closed Won is Won; Closed Lost is Lost), and Ordo's own stage and status names in English and Turkish.

**The kind,** when the person didn't choose one, is the kind whose required fields are all found and that finds the most columns. When no kind has its required fields, or two find as many columns (a file with only a Name column), the kind is left to the person.

**A file is settled** when its kind is known and every required field of that kind has a column. A settled file needs no model.

**The guesses** the person can change:

- Amounts are `comma` when a money column has a value ending in a comma and one or two digits, or grouped by dots (`12.000`); else `dot`.
- Dates are `iso` when every close date is ISO; `dmy` when one has a `.` or starts with a number over 12; else `mdy`.

**Hints** the preview shows:

- A contacts or deals file with `AccountId` and no `Account.Name`: "This export has AccountId but not Account.Name. Add Account.Name to the export's query, so Ordo can find each organization by its name."
- A file with a Product2 column such as `ProductCode` or `Family` and no `UnitPrice`: "This looks like a Product2 export, which has no prices. Export PricebookEntry with Product2.Name, Product2.Description and UnitPrice instead."

## Decisions

Choices that shape the behaviour in this file, with the reason for each.

- **The browser holds the import, not the server.** The text goes with each request and the server keeps nothing between them, so there's no table to add, nothing to clean up after an abandoned import, and nothing the next request can find from another person's. 1 MB a request is small enough for that.
- **A value that can't be read goes on as text.** The area's own model then refuses it with the form's message, so the import has no second set of messages that could drift from the forms'.
- **Turkish headers are written in the server and checked against `tr.json`.** The server has no catalogs, as Copilot's glossary doesn't, so a test keeps the two the same.
