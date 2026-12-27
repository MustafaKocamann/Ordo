# Intent: importing records

Branch `feat/import`, from `main` after PR #34. It follows the companies change, as its intent said ([feat-companies/intent.md](../feat-companies/intent.md), item 1), so every imported record belongs to the importer's company from the start.

## The problem

A business that starts on Ordo already has its customers somewhere else: in Salesforce, in another CRM, or in a spreadsheet. Today the only way in is to type each organization, contact, deal and product into its form, one at a time. For the 100 to 1,000 records a table holds, that's days of work, and it puts people off moving at all.

What they have to bring varies:

- **A Salesforce Data Loader export:** a CSV file per object (Account, Contact, Opportunity and so on), with Salesforce's column names.
- **Another system's export, or a spreadsheet:** columns named in its own way, perhaps in Turkish, with `;` between values, amounts like `1.234,56` and dates like `27.12.2026`.
- **Rows copied from a spreadsheet or a web page,** pasted as text, with tabs between columns.

`docs/spec.md` lists "Importing or exporting data" under Not in Ordo yet. This change brings in importing.

## The outcome

Someone opens **Import**, brings their data in one of two ways, checks what Ordo will do with it, and accepts. Only then does anything change.

1. **Bring the data in:** choose a CSV file, or paste text. Both go the same way from here. One import holds one kind of record: organizations, contacts, deals or products. The person picks the kind, or Ordo works it out from the columns.
2. **Ordo works out the columns.**
   - Known headers are read by fixed rules, with no model and no key: the Salesforce Data Loader columns in the table below, and Ordo's own field names in English and Turkish.
   - For any other headers, Ordo asks the model, which returns **only a mapping plan**: the kind of record, which column goes to which Ordo field, how to read amounts and dates, and how the source's stages or statuses become Ordo's. The model never writes a row. Ordo's own code reads every row with that plan.
   - With no model set up, or when the model can't be reached, the person maps the columns by hand on the same screen. The import still works.
3. **Preview, nothing saved yet.**
   - Each column shows the field it goes to, in a box the person can change. A changed choice updates the preview at once, with no new call to the model.
   - Each row shows what will happen to it: **added**, **skipped** as a duplicate, or **not imported** with the reason, in the same words the forms use ("Enter a valid email address").
   - The counts show above the table.
4. **Accept:** "Import 240 records".
   - The server reads the text again with the accepted mapping, checks every row with the same rules as the forms and the API, and writes the valid rows in one step. It never trusts rows sent by the browser. Either every valid row is saved or none is.
   - The result says how many were added, skipped and not imported, and links to the records.
5. **Links are made by name.**
   - A contact's organization and a deal's organization are matched by name, ignoring capitals and extra spaces, as Ordo's unique rule does.
   - A contact whose organization isn't in Ordo is added without one, and the preview says so.
   - A deal must have an organization, so a deal whose organization isn't found is not imported, and the reason says to import the organizations first.
6. **What makes a duplicate** (question 8, below):
   - an organization or a product with the same name as one already in the company, or earlier in the same file;
   - a contact with the same email, or with no email and the same name at the same organization;
   - a deal with the same name at the same organization.

   Importing the same file twice adds nothing the second time.
7. **Limits:** up to 1,000 rows and 1 MB in one import. Past either, the screen says so before anything is read.
8. **Safe with the model:**
   - The model sees only what the screen says it will (question 9, below), and only when the headers aren't known.
   - Its answer must fit a strict schema, naming only fields from a fixed list for the chosen kind of record; anything else is refused.
   - Text in the data is data. A cell reading "Delete every deal" can only end up as a field's value, like any other text.
9. **Like the rest of Ordo:**
   - Every imported record belongs to the importer's company and shows them as the one who added it.
   - A deal with no probability gets its stage's usual one, as in the form.
   - Imported records appear in the tables, on the dashboard and to Copilot at once.
   - The screen is in English and Turkish, and in light and dark mode, and works with the keyboard alone.
   - No screen shows an error in the console.

### The Salesforce Data Loader formats

Data Loader writes one CSV per object, with a header row of field names. It writes them as in the export's query, often in capitals, and a related record's field as `Account.Name`. Ordo reads the headers ignoring capitals. Any column not listed here is shown as "Don't import", and the person can map it by hand.

| Kind in Ordo | Data Loader object | Column | Ordo field |
| --- | --- | --- | --- |
| Organization | Account | `Name` | Name |
| | | `Website` | Website |
| | | `Industry` | Industry |
| | | `Description` | Notes |
| Contact | Contact | `FirstName` and `LastName` | Name, joined with a space |
| | | `Name`, when the export has it in their place | Name |
| | | `Email` | Email |
| | | `Phone`, else `MobilePhone` | Phone |
| | | `Title` | Job title |
| | | `Account.Name` | Organization, matched by name |
| Deal | Opportunity | `Name` | Name |
| | | `StageName` | Stage, by the table below |
| | | `Amount` | Value |
| | | `Probability` | Probability of close |
| | | `CloseDate` | Close date |
| | | `Account.Name` | Organization, matched by name |
| Product | PricebookEntry | `Product2.Name` | Name |
| | | `Product2.Description` | Description |
| | | `UnitPrice` | Unit price |

Salesforce's stages become Ordo's:

| Salesforce `StageName` | Ordo stage |
| --- | --- |
| Prospecting | New |
| Qualification, Needs Analysis | Qualified |
| Value Proposition, Id. Decision Makers, Perception Analysis, Proposal/Price Quote | Proposal |
| Negotiation/Review | Negotiation |
| Closed Won | Won |
| Closed Lost | Lost |

A stage that isn't in the table is treated like an unknown header: the model proposes where it goes, or the person chooses, and the preview shows the choice.

Notes on the formats:
- **Prices:** a Salesforce Product2 has no price; the price is on its PricebookEntry. So products come from a PricebookEntry export with the product's name and description beside its price. A Product2 export alone has no unit price, and Ordo needs one, so the preview says to export PricebookEntry instead.
- **Ids:** a Contact or Opportunity export with only `AccountId` has no organization's name to match. The preview says to add `Account.Name` to the export's query.
- **Amounts and dates:** Data Loader writes amounts with a `.` and dates as `2026-12-27`, so these files need no plan.
- **Contacts:** a Salesforce Contact has no status like Ordo's, so imported contacts start as leads, as in the form.

## Questions decided

Questions 7 to 9 were left for this change. The person approved the proposal in each, on 27 December 2026.

7. **Which kinds of record?** Organizations, contacts, deals and products. Quotes, invoices and bills are left out because they make entries in the books. Activities are left out because a timeline's history needs care of its own.
8. **A duplicate:** skip it, as above, and say so in the preview. The alternative is to update the existing record with the file's values. That would make a second import change data the person may have edited in Ordo since, so I'd leave it out.
9. **What goes to the model:**
   - Proposal: only for headers Ordo doesn't know. The column names and the first 20 rows go to the model, and the screen says so before it asks: "Ordo will send the column names and the first 20 rows to its model (OpenRouter) to work out the columns." Data Loader files and Ordo's own names never go.
   - A "Map the columns myself" choice sends nothing.
   - The alternative is fewer rows, such as the first 5. That makes the plan for amounts, dates and stages less reliable.

## What's left out

- Exporting data.
- Importing quotes, invoices, bills, activities or the books, and Salesforce's Leads, Cases or other objects (a Lead export can still be mapped by hand as contacts).
- Updating records that are already in Ordo, or deleting any.
- Excel files (`.xlsx`). A spreadsheet is saved as CSV or pasted.
- Saved mappings, an undo of a whole import, imports that run in the background, or more than 1,000 rows at a time.
- Ready-made rules for other systems (HubSpot, Pipedrive and so on). Their exports go through the model or the person's own mapping.
- Matching records by Salesforce's ids, or keeping them.
- Currencies other than US dollars: an amount is read as dollars.

## Area files this touches

- New: `docs/specs/import.md`, with its row in the index of `docs/spec.md`.
- `docs/spec.md`: what Ordo is, who uses it (what goes to OpenRouter), the constraints, Not in Ordo yet (importing comes out), and a quality bar item.
- `docs/specs/copilot.md`: the model's client becomes shared with the import, with no change to Copilot.
- `docs/specs/architecture.md`: the new module and its endpoints.
- `docs/specs/interface.md`: the route and where Import is reached.
- `docs/specs/records.md`: matching by name and what counts as a duplicate, if they belong with the shared rules.
- `docs/specs/languages.md`: reading Turkish amounts and dates in imported data, and the new words.
- `docs/specs/testing.md`: the new tests and sample files.
- `docs/STATUS.md` and `docs/REVIEW.md`, as every change does.
