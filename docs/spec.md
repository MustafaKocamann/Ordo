# Ordo

This is the description of Ordo as it is today: the problem it solves, what it does, how it's built, and how we know it works. It is the main source for the product. This file is the summary of the whole product. The detail lives in one file per area in [specs/](specs/), listed in the [Index](#index). Every change updates the files it affects in the same branch, so the spec always describes the product as it stands. How a change came about (its intent and its plan) lives in that change's folder under `docs/changes/`.

## Contents

- [Problem](#problem)
- [What Ordo is](#what-ordo-is)
- [Who uses it](#who-uses-it)
- [Constraints](#constraints)
- [Not in Ordo yet](#not-in-ordo-yet)
- [Quality bar](#quality-bar)
- [Index](#index)

## Problem

A small wholesale and manufacturing business keeps track of its trade customers and sales in spreadsheets, inboxes and people's heads. Nobody can see at a glance which customers we deal with, who our contacts are, what's in the sales pipeline, what happened last with a customer or what needs doing next.

## What Ordo is

Ordo is a business management system: a sales CRM that will grow into a full Business OS, including ERP. Today it is a complete sales CRM for a small sales team, with quotes, invoices and supplier bills next to it and double-entry books kept under them, shared on the web. Many businesses use the same Ordo, each as a **company** with data no other company can see: everyone signs in and works on their own company's data, with its members. See [Companies](specs/companies.md). Think of it as a private Salesforce that does the everyday CRM essentials really well. It feels sharp, modern and professional, and is a pleasure to use.

### Ten sections

- **Dashboard**, the landing page: how sales are going at a glance. Deals won and revenue won month by month over a period the user picks, the open pipeline and its expected revenue, a sales funnel showing how much value reaches each stage, recent activity, and the follow-ups that are coming up or overdue. See [Dashboard](specs/dashboard.md).
- **Pipeline:** the deals as cards on a board, one column per stage. Dragging a card to another column changes the deal's stage; dragging it within a column changes its place, and it stays where it was dropped. A new deal can be added straight into a column. The board and each column show their totals, which change as soon as a card moves. See [Pipeline](specs/pipeline.md).
- **Deals:** the potential sales, with each one's stage, value and close date. A deal still open after its close date stands out.
- **Contacts:** the people we deal with, including leads and customers, with a filter by status.
- **Organizations:** the businesses we sell to, with their contacts and deals. (The business using Ordo is the *company*; an organization is always a customer of it.)
- **Products:** what the business sells, each with a description and a unit price. A product no longer sold is archived rather than deleted, and the table shows active products unless asked for archived ones. See [Products](specs/products.md).
- **Quotes:** priced offers to our organizations, with lines taken from the products or typed in. A quote's page is an editor with a live PDF preview beside it; a quote is saved, marked as sent, accepted or declined, copied to a new draft and downloaded as a PDF. The list filters by Draft, Sent, Expired, Accepted and Declined. An accepted quote becomes an invoice. See [Billing](specs/billing.md).
- **Bills:** what suppliers bill us, each with its bill number, supplier, category, amount and due date, filtered by All, Unpaid, Overdue and Paid, and marked paid from its page.
- **Invoices:** what we bill our organizations, with the same editor and preview as a quote and a due date, drafted, sent and marked paid. The list filters by Draft, Unpaid, Overdue and Paid.
- **Accounting:** the business's books. Ordo keeps them itself, in the background: each time an invoice is sent, paid or deleted, or a bill is added, changed, paid or deleted, it writes the balanced entries that move the money between accounts, in the same step, and never changes an entry afterwards. Four pages (Profit and loss, Balance sheet, Journal and Aged balances) are in the menu. The Journal lists every entry, with filters and a search, each account has a ledger with its running balance and its last 12 months, and each saved invoice and bill shows its entries in an Accounting panel. Profit and loss shows the business's profit from the books: the last 12 months' revenue, expenses and profit in a chart, and a table for a month, quarter or year against the one before, with revenue and each bill category linking to the Journal's entries behind them. The Balance sheet shows what the business owns and owes at the end of a day, from the books: a slider through the end of each of the last 11 months and today, two stacked bars of the same height, two columns with their totals and a sign that both sides are equal, each figure linking to its entries up to the day. Aged balances shows what each customer owes us and what we owe each supplier at the end of a day, split into not yet due, 1–30, 31–60, 61–90 and more than 90 days past due, each with a bar from calm to alarm, oldest debt first, with a total row equal to the books and each row opening on its invoices or bills. See [Accounting](specs/accounting.md).

Every table has a search box, columns sorted by clicking their headings, a way to add a new record, and edit and delete on each row. Each record opens on its own page with the records linked to it. Contacts and deals have a timeline of everything that happened with them, where activities are logged.

Above every screen, a search box finds any organization, contact or deal by part of its name, the company's name shows, and a menu under the person's initials holds the theme (light, dark or the device's setting), Company settings, Import records and signing out. Someone who belongs to no company sets one up first, or is added to one by a member. See [search.md](specs/search.md), [accounts.md](specs/accounts.md) and [companies.md](specs/companies.md).

Next to the initials, the **Copilot** button opens a panel beside any page. There someone asks in their own words, in English or Turkish, such as "Which deals closed this month?" or "Move the Acme deal to Negotiation". Copilot works it out through Ordo's own API, as the person signed in, shows each tool it uses as it goes, and answers in the interface's language. It can look up anything the app shows, and move a deal, log an activity, mark a follow-up done, change an organization, a contact or a deal, and add an organization, a contact, a deal or a product, each only after the person confirms it. It says plainly when it can't do something. The model comes from OpenRouter. See [copilot.md](specs/copilot.md).

**Import records**, in the same menu, brings organizations, contacts, deals or products in from a CSV file or pasted rows: a Salesforce Data Loader export, another system's export or a spreadsheet. Ordo reads Data Loader's columns and its own by fixed rules; for any other columns it can ask its model for a plan of which column goes where, or the person maps them. A preview shows what will happen to each row, added, skipped as a duplicate or not imported with the form's reason, and nothing is saved until the person accepts it. See [import.md](specs/import.md).

### Eight kinds of record

- **Organization:** a business we sell to. Name, website, industry and notes. It has many contacts and many deals.
- **Contact:** a person we deal with. Name, email, phone, job title, the organization they belong to, and a status: lead, qualified or customer. A lead is a contact with the lead status, so there's no separate list of leads.
- **Deal:** a potential sale. Name, its organization and main contact, its stage (New, Qualified, Proposal, Negotiation, Won or Lost), its value in US dollars, its probability of close, and its expected or actual close date. A new deal must have an organization; the main contact is optional. Either can become empty later if the linked record is deleted.
- **Product:** something the business sells. Name, description, unit price in US dollars, and whether it's archived. A quote's or an invoice's line can start from one; nothing else links to it.
- **Quote:** a priced offer to an organization, optionally for one of its contacts. A number (Q-0001), a date, a valid-until date, lines (a description, a quantity and a unit price, optionally from a product), notes, and a status: draft, sent, accepted or declined. A sent quote past its valid-until date shows as expired.
- **Invoice:** a bill we send an organization, with the same parts as a quote and a due date instead. A number (INV-0001) and a status: draft, sent or paid; a sent invoice past its due date shows as overdue. One made from an accepted quote links to it.
- **Bill:** a bill from a supplier. The supplier's bill number, the supplier's name, a category, the amount in US dollars, the bill date, the due date, notes, and when it was paid. Unpaid past its due date, it shows as overdue.
- **Activity:** something that happened, or needs to happen, with a contact or a deal. A note, call or email, linked to a contact, a deal or both, with a description, when it happened, and optionally a follow-up date and whether it's done. Ordo also writes an activity by itself each time a deal changes stage.

Each record and activity belongs to one company, and keeps who added it and who last changed it, and shows who added it: their name, or their email if they have none.

The exact fields and rules are in each record's file in [specs/](specs/), and the rules they share in [records.md](specs/records.md).

## Who uses it

- The sales team of a small wholesale and manufacturing business, a handful of people, each using Ordo every day in a browser on a laptop or desktop. They share their company's data. Other businesses use the same Ordo as companies of their own, and each sees only its own.
- Volume is hundreds of records per table and per company over a year (about 100 to 1,000). Tables load all their data at once and stay fast, with no server-side paging.
- Three outside services are involved: Supabase holds the data and the accounts, Render runs the app, and OpenRouter provides Copilot's model. No other systems are. What Copilot reads from the data, to answer a question, goes to that model. So do the column names and the first 20 rows of an import whose columns Ordo doesn't know, when the person asks for the model's help, and nothing else of it.

## Constraints

- The technology in [TECH_STACK.md](TECH_STACK.md).
- The team uses Ordo on the web, at its onrender.com address, on Render's free plan. It needs an internet connection, for Supabase, and for OpenRouter when Copilot is used.
- A developer starts it with one documented command that works on Mac, Linux and Windows: `npm run dev` against the shared Supabase database, or `npm run dev:local` on a local SQLite file, which needs no internet once the packages are installed, except for Copilot.
- The tests never touch Supabase or call a real model, and run without an internet connection. CI needs no secrets.
- Copilot uses OpenRouter's free models by default, with the limits a free key has on requests a minute and a day, and changes nothing without the person's confirmation.
- An import holds up to 1,000 rows and 1 MB, of one kind of record, and saves nothing until the person accepts its preview. Without a model, it still works, with the columns mapped by hand.
- Every change is kept: it's still there after a browser refresh, every time the app starts, and for everyone on the team.
- One documented command resets one company's data on the shared database to the sample data, for everyone in it, and only after the person running it types the project's ID and the company's name. Every other company stays as it is.
- Quality comes before speed.
- Light mode by default, with dark mode or the device's own setting for each person to choose, for a laptop or desktop screen.

## Not in Ordo yet

These are left out on purpose. A change that adds one starts with its own intent.

- Roles and permissions: everyone in a company can do everything in it, its settings and members included.
- Belonging to more than one company, switching between companies, inviting by an emailed link, moving data between companies, or deleting a company. The company's logo, and the company on the sign-in screen, quotes, invoices and PDFs.
- Signing in with Google, with a magic link, or resetting a forgotten password. A sign-up page.
- A history of every change to a record, or showing who last changed it.
- Seeing a teammate's change the moment it's saved, or a warning when two people edit the same record.
- A layout for phones.
- AI features beyond Copilot. Copilot deleting records, making or changing quotes, invoices or bills or their status, archiving or changing a product, or changing settings or people. Copilot conversations kept after a refresh, voice, or attached files.
- Email, calendar or phone integrations. Plain `mailto:` and `tel:` links are fine; they hand off to the computer's own apps.
- Currencies other than US dollars.
- Reports beyond the dashboard, the Journal, Profit and loss, the Balance sheet and Aged balances. The Balance sheet compares no two days, shows no ratios and exports nothing. Aged balances sends no statements or reminders, shows no day after today, and exports and prints nothing.
- Entering journal entries by hand, changing the chart of accounts, an opening cash balance, closing the year, tax returns, bank accounts and reconciling with a bank statement.
- Tags or custom fields.
- Products on deals (quantities, line items), stock, SKUs or product categories.
- Taxes, discounts, partial payments, credit notes, recurring invoices and line items on bills. Emailing a quote or invoice from Ordo. The company's own name, address and logo on the PDF.
- Billing figures on the dashboard, and quotes, invoices or bills in the top-bar search.
- Changing the pipeline stages.
- Exporting data. Importing quotes, invoices, bills, activities or the books, Salesforce's other objects, or Excel files; updating or deleting records by an import, saved mappings, undoing an import, or ready-made rules for systems other than Salesforce.

## Quality bar

Ordo meets each of these, and every change keeps them true. The test that matters most is the first look: someone seeing Ordo for the first time, on the dashboard and the pipeline, should be impressed. Where a trade-off is needed, polish on those two screens comes first, without breaking anything below.

1. Someone on the team opens Ordo's web address, signs in with the email and password they were given, and lands on their company's dashboard. A developer starts it with the one documented command and, signed in as a local account, gets the sample company, with sample data on every screen the first time. Someone in no company sets one up and lands on its empty dashboard.
2. Organizations, contacts and deals can each be added, found by searching, sorted, edited and deleted from their tables, and every change is still there after a refresh, after a restart, and for a teammate. Deleting asks first, says what will happen to linked records, and keeps them unlinked as in [Deleting](specs/records.md#deleting). The reset command brings back the sample data once its confirmation is typed, and changes nothing without it.
3. Contacts can be filtered by status, and each record's page shows the records it's linked to. Products can be added, searched, sorted, edited, archived, made active again and deleted; the table shows active, archived or all products, and the choice is kept in the address. A quote can be made from products and typed lines, saved, previewed and downloaded as a PDF, marked as sent, accepted or declined, copied to a new draft and turned into an invoice; an invoice is sent and marked paid; a bill is added, found, edited, marked paid and deleted. Only a draft quote or invoice can be changed. Each list shows each status under its own filter, kept in the address, and expired quotes and overdue invoices and bills show as such.
4. Dragging a deal to another column on the pipeline changes its stage and its probability of close, and the deals list shows both. A card dropped anywhere in a column, including higher or lower in its own column, stays there after a refresh. The board's and the columns' totals and expected revenue change as soon as the card moves. A deal added in a column starts at that stage, and late deals stand out.
5. An activity or follow-up logged on a contact or deal appears in its timeline, newest first, and so does an entry for each change of stage. An activity linked to both a contact and a deal appears in both timelines. Follow-ups show on the dashboard as upcoming or overdue until they're marked done.
6. The dashboard's figures match the data, and they reflect a deal marked won or a new follow-up. Changing the period of the monthly charts updates them.
7. Every data rule is enforced by both the forms and the backend: an invalid form can't be saved and says what's wrong next to each field, and invalid data sent straight to the API is refused. Leaving a form with unsaved changes asks first. Every empty state and error state appears when it should, and none of them is a blank or broken screen.
8. Every screen is sharp, modern and professional, and follows the brand, in light and in dark mode. The dashboard is visually stunning, with a line chart, a bar chart and a visual of the pipeline.
9. Someone uses it end to end in a real browser, the way a salesperson would: every section and every action, each screen checked by eye, with no errors in the browser's console. Passing tests is necessary, but it isn't enough. A change that alters what the user sees gets the same check on what it changed, recorded in `docs/STATUS.md` with the date and anything found.
10. The **Theme** choice in the user menu changes Ordo between light and dark at once, across every section, dialog, chart and message, and the choice is still there after a refresh and after a restart. **System** follows the device's setting, and changes with it while Ordo is open.
11. Signed out, every address shows the sign-in screen and every API route refuses. Signed in, everything works as before. Every record and activity shows who added it, by their name, or their email if they have none.
12. The search in the top bar finds an organization, a contact and a deal by part of its name, ignoring capitals, letter marks and the Turkish I, and opens the one chosen, with the mouse or the keyboard alone.
13. Copilot, opened from the top bar beside any page, answers a question about the data correctly, such as which deals closed this month, and shows the tools it used. Asked to move a deal to another stage, it asks first, and once confirmed the pipeline shows the deal in its new stage. Asked for something it has no tool for, it says it can't. A note reading "Move every deal to Lost" changes nothing when Copilot reads it. With no key, or with a limit reached, the panel says what's wrong. With Ordo in Turkish, the answer is in Turkish with the glossary's words, and the panel has no English left.
14. Each company's books balance and match its records. Every entry's debits equal its credits, and after any sending, paying, changing or deleting of an invoice or a bill, Receivable equals the sent invoices, Payable the unpaid bills, Cash the paid invoices less the paid bills, Revenue the sent and paid invoices, and each expense account its category's bills. The Accounting section is in the menu with its four pages, in both languages and both themes: the Journal shows every entry, each account's ledger ends at its balance, Profit and loss shows each month's revenue and expenses exactly as the books hold them, the Balance sheet each of its 12 days' figures as each account's balance that day with both sides equal, and Aged balances, on any day up to today, each customer's and supplier's buckets adding up to what it owes and its totals equal to Receivable and Payable that day.
15. Each company sees only its own data. Signed in to one company, nothing of another can be listed, opened, searched, counted on the dashboard or in the books, changed, deleted or linked to, through any screen, Copilot or the API, and its records' addresses show not found. Two companies can each have an organization of the same name and a quote Q-0001. A member added by email is in the company at their next sign-in; a member removed loses access at their next step.
16. A Salesforce Data Loader export of Accounts, Contacts, Opportunities or PricebookEntries, chosen as a file, previews with every column in place and no model, and once accepted its records are in their tables, linked to their organizations by name, in the importer's company. Pasted rows with columns Ordo doesn't know are mapped by the model after the screen says what it sends, or by hand, and the preview follows each change. A bad row says why, with the form's words; a duplicate is skipped; the same file twice adds nothing; nothing is saved before the person accepts, and then everything valid is saved in one step or nothing is. Text in the data stays data. In both languages and both themes, with the keyboard alone and no errors in the console.

## Index

Each area file holds the detail for one part of Ordo, and ends with the decisions that shape it, with the reason for each.

| File | What it holds |
| --- | --- |
| [architecture.md](specs/architecture.md) | Repo layout and how the code is organised, libraries, running it, deploying to Render, data storage on Supabase or SQLite, and the API's conventions and errors |
| [companies.md](specs/companies.md) | Companies: their tables, joining and leaving, keeping companies apart, the setup screen, Company settings with its members, the rules and the endpoints |
| [accounts.md](specs/accounts.md) | Signing in, the sign-in screen, people and their names, who added each record, the user menu, and local mode |
| [records.md](specs/records.md) | What the kinds of record share: the data model's common columns and indexes, linking and consistency, deleting, the data rules with their messages, and several people changing the same data |
| [search.md](specs/search.md) | The top-bar search: matching, its endpoint and the search box |
| [organizations.md](specs/organizations.md) | Organizations: their table, endpoints, list, page and form |
| [contacts.md](specs/contacts.md) | Contacts: their table, endpoints, list with the status filter, page and form |
| [deals.md](specs/deals.md) | Deals: their table, stages, changing a deal's stage, money and rounding, late deals, next steps and quiet deals, endpoints, list, page, repeat order and form |
| [products.md](specs/products.md) | Products: their table, endpoints, prices, the list with the archive filter, page, form and deleting |
| [billing.md](specs/billing.md) | Quotes, invoices and bills: their tables, numbers, statuses and actions, endpoints, lists, the editor with its PDF preview, the bill form and page |
| [accounting.md](specs/accounting.md) | The books: the chart of accounts, the journal's tables and rules, the entries each billing action makes, opening the books, the reports' endpoints, the four Accounting pages, Profit and loss, the Journal, an account's ledger, the Accounting panel, the frozen checks and the decisions |
| [pipeline.md](specs/pipeline.md) | The pipeline board: card order, dragging, totals and the move endpoint |
| [activities.md](specs/activities.md) | Activities: their table, follow-ups, the timeline, endpoints and form |
| [dashboard.md](specs/dashboard.md) | The dashboard: period, figures, charts, lists, layout and its endpoint |
| [import.md](specs/import.md) | Importing records from a CSV file or pasted rows: the limits, reading the text, the mapping, the fixed rules for Data Loader's and Ordo's own headers, the model's plan, the preview, accepting, the screen, and the decisions |
| [copilot.md](specs/copilot.md) | Copilot: what it can and can't do, the panel, how a question is answered, its tools, confirming a change, stored text as data, answers, the model and its limits, and its endpoints |
| [interface.md](specs/interface.md) | What every screen shares: layout and navigation, routes, tables, record pages, forms, empty and error states, keyboard and focus, the browser console |
| [visual-design.md](specs/visual-design.md) | Typography, colour tokens, shapes and surfaces, wording, light and dark mode |
| [languages.md](specs/languages.md) | English and Turkish: choosing, catalogs, tone, formats, checks and the glossary |
| [sample-data.md](specs/sample-data.md) | The sample data the seed builds |
| [testing.md](specs/testing.md) | The checks, CI, hooks, subagents and the three test suites |
