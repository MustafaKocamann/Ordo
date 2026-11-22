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

A small wholesale and manufacturing business keeps track of its trade customers and sales in spreadsheets, inboxes and people's heads. Nobody can see at a glance which companies we deal with, who our contacts are, what's in the sales pipeline, what happened last with a customer or what needs doing next.

## What Ordo is

Ordo is a business management system: a sales CRM that will grow into a full Business OS, including ERP. Today it is a complete sales CRM for one person, running on their own computer. Think of it as a private Salesforce that does the everyday CRM essentials really well. It feels sharp, modern and professional, and is a pleasure to use.

### Five sections

- **Dashboard**, the landing page: how sales are going at a glance. Deals won and revenue won month by month over a period the user picks, the open pipeline and its expected revenue, a sales funnel showing how much value reaches each stage, recent activity, and the follow-ups that are coming up or overdue. See [Dashboard](specs/dashboard.md).
- **Pipeline:** the deals as cards on a board, one column per stage. Dragging a card to another column changes the deal's stage; dragging it within a column changes its place, and it stays where it was dropped. A new deal can be added straight into a column. The board and each column show their totals, which change as soon as a card moves. See [Pipeline](specs/pipeline.md).
- **Deals:** the potential sales, with each one's stage, value and close date. A deal still open after its close date stands out.
- **Contacts:** the people we deal with, including leads and customers, with a filter by status.
- **Organizations:** the companies we do business with, with their contacts and deals.

Every table has a search box, columns sorted by clicking their headings, a way to add a new record, and edit and delete on each row. Each record opens on its own page with the records linked to it. Contacts and deals have a timeline of everything that happened with them, where activities are logged.

### Four kinds of record

- **Organization:** a company we do business with. Name, website, industry and notes. It has many contacts and many deals.
- **Contact:** a person we deal with. Name, email, phone, job title, the organization they belong to, and a status: lead, qualified or customer. A lead is a contact with the lead status, so there's no separate list of leads.
- **Deal:** a potential sale. Name, its organization and main contact, its stage (New, Qualified, Proposal, Negotiation, Won or Lost), its value in US dollars, its probability of close, and its expected or actual close date. A new deal must have an organization; the main contact is optional. Either can become empty later if the linked record is deleted.
- **Activity:** something that happened, or needs to happen, with a contact or a deal. A note, call or email, linked to a contact, a deal or both, with a description, when it happened, and optionally a follow-up date and whether it's done. Ordo also writes an activity by itself each time a deal changes stage.

The exact fields and rules are in each record's file in [specs/](specs/), and the rules they share in [records.md](specs/records.md).

## Who uses it

- One salesperson at a small wholesale and manufacturing business, using Ordo on their own computer every day. The rest of the sales team joins later.
- Volume is hundreds of records per table over a year (about 100 to 1,000). Tables load all their data at once and stay fast, with no server-side paging.
- No other systems are involved.

## Constraints

- The technology in [TECH_STACK.md](TECH_STACK.md).
- It runs locally with one documented command that works on Mac, Linux and Windows, and needs no internet connection to use.
- Every change is kept: it's still there after a browser refresh, and every time the app starts.
- One documented command resets the data to the sample data, to start again from scratch.
- Quality comes before speed.
- Light mode by default, with a dark mode the user can choose, for a laptop or desktop screen.

## Not in Ordo yet

These are left out on purpose. A change that adds one starts with its own intent.

- Sign-in, user accounts, several people sharing the same data, or a record of who did what.
- Making Ordo available beyond the computer it runs on.
- Following the device's own dark mode setting, or a layout for phones.
- AI features.
- Email, calendar or phone integrations. Plain `mailto:` and `tel:` links are fine; they hand off to the computer's own apps.
- Currencies other than US dollars.
- Reports beyond the dashboard.
- Tags or custom fields.
- Changing the pipeline stages.
- Importing or exporting data.

## Quality bar

Ordo meets each of these, and every change keeps them true. The test that matters most is the first look: someone seeing Ordo for the first time, on the dashboard and the pipeline, should be impressed. Where a trade-off is needed, polish on those two screens comes first, without breaking anything below.

1. Someone non-technical can start Ordo with the one documented command, open it in a browser and land on the dashboard, with sample data on every screen.
2. Organizations, contacts and deals can each be added, found by searching, sorted, edited and deleted from their tables, and every change is still there after a refresh and after a restart. Deleting asks first, says what will happen to linked records, and keeps them unlinked as in [Deleting](specs/records.md#deleting). The reset command brings back the sample data.
3. Contacts can be filtered by status, and each record's page shows the records it's linked to.
4. Dragging a deal to another column on the pipeline changes its stage and its probability of close, and the deals list shows both. A card dropped anywhere in a column, including higher or lower in its own column, stays there after a refresh. The board's and the columns' totals and expected revenue change as soon as the card moves. A deal added in a column starts at that stage, and late deals stand out.
5. An activity or follow-up logged on a contact or deal appears in its timeline, newest first, and so does an entry for each change of stage. An activity linked to both a contact and a deal appears in both timelines. Follow-ups show on the dashboard as upcoming or overdue until they're marked done.
6. The dashboard's figures match the data, and they reflect a deal marked won or a new follow-up. Changing the period of the monthly charts updates them.
7. Every data rule is enforced by both the forms and the backend: an invalid form can't be saved and says what's wrong next to each field, and invalid data sent straight to the API is refused. Leaving a form with unsaved changes asks first. Every empty state and error state appears when it should, and none of them is a blank or broken screen.
8. Every screen is sharp, modern and professional, and follows the brand, in light and in dark mode. The dashboard is visually stunning, with a line chart, a bar chart and a visual of the pipeline.
9. Someone uses it end to end in a real browser, the way a salesperson would: every section and every action, each screen checked by eye, with no errors in the browser's console. Passing tests is necessary, but it isn't enough. A change that alters what the user sees gets the same check on what it changed, recorded in `docs/STATUS.md` with the date and anything found.
10. The **Theme** switch on every page changes Ordo between light and dark at once, across every section, dialog, chart and message, and the choice is still there after a refresh and after a restart. Light mode looks exactly as it did before dark mode existed, apart from the switch.

## Index

Each area file holds the detail for one part of Ordo, and ends with the decisions that shape it, with the reason for each.

| File | What it holds |
| --- | --- |
| [architecture.md](specs/architecture.md) | Repo layout and how the code is organised, libraries, running it, data storage, and the API's conventions and errors |
| [records.md](specs/records.md) | What the four kinds of record share: the data model's common columns and indexes, linking and consistency, deleting, and the data rules with their messages |
| [organizations.md](specs/organizations.md) | Organizations: their table, endpoints, list, page and form |
| [contacts.md](specs/contacts.md) | Contacts: their table, endpoints, list with the status filter, page and form |
| [deals.md](specs/deals.md) | Deals: their table, stages, changing a deal's stage, money and rounding, late deals, next steps and quiet deals, endpoints, list, page, repeat order and form |
| [pipeline.md](specs/pipeline.md) | The pipeline board: card order, dragging, totals and the move endpoint |
| [activities.md](specs/activities.md) | Activities: their table, follow-ups, the timeline, endpoints and form |
| [dashboard.md](specs/dashboard.md) | The dashboard: period, figures, charts, lists, layout and its endpoint |
| [interface.md](specs/interface.md) | What every screen shares: layout and navigation, routes, tables, record pages, forms, empty and error states, keyboard and focus, the browser console |
| [visual-design.md](specs/visual-design.md) | Typography, colour tokens, shapes and surfaces, wording, light and dark mode |
| [languages.md](specs/languages.md) | English and Turkish: choosing, catalogs, tone, formats, checks and the glossary |
| [sample-data.md](specs/sample-data.md) | The sample data the seed builds |
| [testing.md](specs/testing.md) | The checks, CI, hooks, subagents and the three test suites |
