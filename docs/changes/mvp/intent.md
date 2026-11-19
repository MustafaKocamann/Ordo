# Intent: the Ordo MVP

## Problem

A small wholesale and manufacturing business keeps track of its trade customers and sales in spreadsheets, inboxes and people's heads. Nobody can see at a glance which companies we deal with, who our contacts are, what's in the sales pipeline, what happened last with a customer or what needs doing next.

## Proposed outcome

Ordo is a business management system: a sales CRM that will grow into a full Business OS, including ERP. This first version, the MVP, is a complete sales CRM for one person, running on their own computer. Think of it as a private Salesforce that does the everyday CRM essentials really well. It should feel sharp, modern and professional, and be a pleasure to use.

### Five sections

- **Dashboard**, the landing page: how sales are going at a glance. Deals won and revenue won month by month (the period is selectable: the last 6 or 12 months, or the calendar year, with the last 12 months as the default), the open pipeline and its expected revenue (each deal's value times its probability of close), a sales funnel showing how much value reaches each stage, recent activity, and the follow-ups that are coming up or overdue. It should be visually stunning, with at least a line chart, a bar chart and a visual of the pipeline. Which figures each one shows, and how, is the designer's call.
- **Organizations**: the companies we do business with. Open one to see its contacts and deals.
- **Contacts**: the people we deal with, including leads and customers, with a filter by status. Open one to see their organization and a timeline of everything that has happened with them.
- **Deals**: the potential sales, with each one's stage, value and close date. Open one to see its details and its timeline. A deal still open after its expected close date stands out, in the table and on its pipeline card.
- **Pipeline**: the deals as cards on a board, one column per stage. Drag a card to another column to change the deal's stage, or within a column to change its place; a card can be dropped anywhere in a column, and it stays where it was dropped. A new deal can be added straight into a column, at that stage. The board shows the total value and expected revenue of the deals still open, each column shows its own, and the figures change as soon as a card moves.

Every table has a search box, columns you can sort by clicking their headings, a way to add a new record, and edit and delete on each row. That's how we add a new deal, a new lead or a new customer. Deleting asks first, and says what will happen to the records linked to the one being deleted. Deleting never removes linked records; they are kept and unlinked:

- Deleting an organization keeps its contacts and deals, which then show no organization.
- Deleting a contact keeps its deals (the main contact becomes empty) and its activities.
- Deleting a deal keeps its activities.
- An activity linked to both a contact and a deal stays in the timeline of whichever one is left.
- Activities left with neither a contact nor a deal stay in the dashboard's recent activity and follow-ups, labelled as belonging to a deleted contact or deal, so the history is kept. They don't appear in any contact's or deal's timeline.

From any contact or deal you can log an activity (a note, call or email) and give it a follow-up date. An activity can be linked to a contact, a deal or both: logged from a deal, it can also name one of the contacts involved, and logged from a contact, it can also name one of their deals. An activity linked to both appears in both timelines. A follow-up shows on the dashboard as a task until it's marked done. Activities can be edited and deleted too. When a deal moves to another stage, including Won or Lost, an entry such as "Moved from Proposal to Negotiation" appears in its timeline and in the dashboard's recent activity by itself.

### Four kinds of record

- **Organization**: a company we do business with. Name, website, industry and notes. An organization has many contacts and many deals.
- **Contact**: a person we deal with. Name, email, phone, job title, the organization they belong to, and a status (lead, qualified or customer). A lead is a contact with the lead status, so there's no separate list of leads.
- **Deal**: a potential sale. Name, the organization and the main contact it is with, its stage (New, Qualified, Proposal, Negotiation, Won or Lost), its value in US dollars, its probability of close, and its expected or actual close date. A new deal must have an organization; the main contact is optional. Either can become empty later if the linked record is deleted. Each stage has a usual probability of close: New 10%, Qualified 30%, Proposal 60%, Negotiation 80%, Won 100% and Lost 0%. A deal takes its new stage's probability when it moves; a probability set by hand is kept until the stage changes.
- **Activity**: something that happened, or needs to happen, with a contact or deal. Type (note, call or email), the contact, the deal or both that it relates to, a description and when it happened, and optionally a follow-up date and whether it's done.

### Data rules

Every rule below is checked in the form, so mistakes are caught before saving, and again by the backend, which refuses invalid data with a clear message, so bad data can't get in by any route.

| Record | Required | Other rules |
| --- | --- | --- |
| Organization | Name | No two organizations share a name (ignoring capitals and extra spaces). Website, if given, is a valid web address. |
| Contact | Name, status (lead by default) | Email, if given, is a valid address and no other contact has it. Phone, if given, holds only digits, spaces and `+ - ( )`. Organization is optional. |
| Deal | Name, organization, stage, value, close date | Value is zero or more, in whole dollars or cents. Probability of close is a whole number from 0 to 100. The main contact is optional; if given, they belong to the deal's organization. |
| Activity | Type, description, when it happened, and a contact or a deal (or both) | When both are given, the contact belongs to the deal's organization. A follow-up can only be marked done if it has a follow-up date. |

Links between records always point at records that exist: a form only offers existing records to link to, and deleting follows the unlink rules above. Text is trimmed of leading and trailing spaces before saving.

### Forms, empty states and errors

- **Forms** show which fields are required, check each field as it's filled in, and show the problem next to the field in plain words (for example "Enter a valid email address" or "An organization with this name already exists"). Saving is not possible while a field is invalid, and the first invalid field gets the focus. If the backend refuses a save, its message is shown in the form and nothing typed is lost.
- **Unsaved changes**: closing a form, leaving the page or refreshing the browser with unsaved changes asks first whether to discard them.
- **Empty states**: every place that can be empty has a designed empty state that says what goes there and offers the action to fill it: a table with no records, a search or filter with no matches (with a way to clear it), a pipeline column with no deals, a timeline with no activity, a dashboard with no data yet, and no follow-ups due.
- **Error states**: when something goes wrong the user sees a clear, on-brand message and a way forward, never a blank screen or a raw error: the backend can't be reached (with a retry), a save or delete fails (the change is undone on screen and the user is told), and a record that doesn't exist, such as one opened from an old link after it was deleted (with a way back to its list). Unknown addresses show a not-found page.

### Sample data

Ordo comes with realistic sample data, so every screen looks alive the first time it starts: organizations that are wholesale and manufacturing trade customers (retailers, distributors, factories, contractors and the like) across several industries, with product orders and supply contracts as deals, contacts at every status, deals at every stage (including deals won and lost over the past months, deals expected to close in the months ahead and a few running late), and activities with some follow-ups due soon and some overdue.

### Look and feel

The look follows Ordo's brand guidelines, which take priority over any general design guidance. The MVP is light mode, designed for a laptop or desktop screen.

## Affected users and systems

- One salesperson at a small wholesale and manufacturing business, using Ordo on their own computer every day. The rest of the sales team joins later.
- Expected volume is hundreds of records per table over a year (about 100 to 1,000), so tables stay fast and load their data at once, with no need for server-side paging.
- No other systems are involved yet.

## Constraints

- The technology in `docs/TECH_STACK.md`.
- It runs locally with one documented command that works on Mac, Linux and Windows, and needs no internet connection to use.
- Every change is kept: it's still there after a browser refresh, and every time the app starts it shows every change made before.
- One documented command resets the data to the sample data, to start again from scratch.
- No deadline: quality comes before speed, and the whole scope here is expected to be done properly.
- Not in the MVP: sign-in, user accounts or several users; a dark mode or a layout for phones; AI features; email, calendar or phone integrations; currencies other than US dollars; reports beyond the dashboard; tags or custom fields; changing the pipeline stages; importing or exporting data.

## Success criteria

The test that matters most is the first look: someone seeing Ordo for the first time, on the dashboard and the pipeline, should be impressed. Where a trade-off is needed, polish on those two screens comes first, without breaking any criterion below.

1. Someone non-technical can start Ordo with the one documented command, open it in a browser and land on the dashboard, with sample data on every screen.
2. Organizations, contacts (leads, qualified contacts and customers) and deals can each be added, found by searching, sorted, edited and deleted from their tables, and every change is still there after a refresh and after a restart. Deleting asks first, says what will happen to linked records, and then keeps them unlinked as described above. The reset command brings back the sample data.
3. Contacts can be filtered by status, and each record's page shows the records it's linked to.
4. Dragging a deal to another column on the pipeline changes its stage and its probability of close, and the deals list shows both. A card dropped anywhere in a column, including higher or lower in its own column, stays there after a refresh. The board's and the columns' totals and expected revenue change as soon as the card moves. A deal added in a column starts at that stage, and late deals stand out.
5. An activity or follow-up logged on a contact or deal appears in its timeline, newest first, and so does an entry for each change of stage. An activity linked to both a contact and a deal appears in both timelines. Follow-ups show on the dashboard as upcoming or overdue until they're marked done.
6. The dashboard's figures match the data, and they reflect a deal marked won or a new follow-up. Changing the period of the monthly charts updates them.
7. Every data rule above is enforced by both the forms and the backend: an invalid form can't be saved and says what's wrong next to each field, and invalid data sent straight to the API is refused. Leaving a form with unsaved changes asks first. Every empty state and error state described above appears when it should, and none of them is a blank or broken screen.
8. Every screen is sharp, modern and professional, and follows the brand. The dashboard is visually stunning, with a line chart, a bar chart and a visual of the pipeline.
9. Before it's called done, someone has used it end to end in a real browser, the way a salesperson would: every section and every action above, each screen checked by eye, with no errors in the browser's console. Passing tests is necessary, but it isn't enough.

## Open questions

- Sign-in, several people sharing the same data, and a record of who did what are for a later intent.
- Making Ordo available to people beyond the computer it runs on is for later too.
