# Interface

What every screen shares. Each area's own table columns, record page and form fields are in its file. Part of the [spec](../spec.md).

## Layout and navigation

- A left sidebar holds the Ordo wordmark and the ten sections, each with an icon: Dashboard, Pipeline, Deals, Contacts, Organizations, Products, Quotes, Bills, Invoices, Accounting (Landmark). The current section is highlighted: Accounting on each of its four pages and on an account's ledger. At its foot is the **Language / Dil** switch.
- The main area starts with a top bar, 64px high, on the page background with no border or line under it. It holds the [search box](search.md#search-box) on the left and, on the right, the company's name, then the **Copilot** button and then the [user menu](accounts.md#user-menu). The name is 14px Instrument Sans in `ink-muted`, cut short with an ellipsis past 240px, with its whole text in a tooltip; it isn't a link (the user menu opens [Company settings](companies.md#company-settings)). It stays in place on every screen, the pipeline included, and the pipeline page still doesn't scroll vertically.
- Below it, a page header with the title on the left and the primary action ("New deal" etc.) on the right.
- The **Copilot** button opens the [Copilot panel](copilot.md#the-panel) on the right of the main area, in a column 400px wide with its right margin, from under the top bar to the bottom of the window. The page beside it narrows and keeps working, and what no longer fits scrolls sideways inside its own panel. The panel stays open across pages until it's closed or the page is refreshed.
- A page that has sibling pages under one sidebar item, like Accounting's four, shows a row of links to them under its title: a `nav` labelled with the section's name, in the segmented control's look (`.seg a` in `styles.css`), with the current page's link marked `aria-current="page"` and drawn as a chosen option is. It's a row of real links, not a radio group, so each is a Tab stop and Enter opens it, and focus then goes to the new page's heading as after any route change.
- It's designed for 1440px wide and works down to 1280px. Below that, the pipeline board scrolls sideways and nothing else breaks.

| Route | Screen |
| --- | --- |
| `/` | Dashboard |
| `/pipeline` | Pipeline |
| `/deals`, `/deals/:id` | Deals table, deal page |
| `/contacts`, `/contacts/:id` | Contacts table, contact page |
| `/organizations`, `/organizations/:id` | Organizations table, organization page |
| `/products`, `/products/:id` | Products table, product page |
| `/quotes`, `/quotes/new`, `/quotes/:id` | Quotes table, a new quote, a quote's page (see [Billing](billing.md)) |
| `/bills`, `/bills/:id` | Bills table, bill page |
| `/invoices`, `/invoices/new`, `/invoices/:id` | Invoices table, a new invoice, an invoice's page |
| `/accounting` | Redirects to `/accounting/profit-and-loss` |
| `/accounting/profit-and-loss`, `/accounting/balance-sheet`, `/accounting/journal`, `/accounting/aged-balances` | The four Accounting pages (see [Accounting](accounting.md#pages)) |
| `/settings/company` | Company settings (see [Companies](companies.md#company-settings)) |
| `/import` | Import records (see [Import](import.md#the-screen)) |
| `/accounting/accounts/:account` | An account's ledger (see [An account's ledger](accounting.md#an-accounts-ledger)); an account outside the chart is not found |
| `*` | Not found |

Every route needs a signed-in person in a company. Signed out, each one shows the [sign-in screen](accounts.md#sign-in-screen) at the same address, the not-found route included, and after signing in that address opens. Signed in with no company, each one shows the [setup screen](companies.md#setup-screen), and after setting one up the dashboard opens.

## Tables

All seven tables share one component built on TanStack Table.

- **Search:** one box that searches every text column, client-side, as you type. It ignores capitals and letter marks, and treats I, İ, ı and i as the same letter, so "istanbul" finds "İstanbul" and "celik" finds "Çelik". Pressing `/` anywhere on the page moves focus to the box, unless focus is already in a field or a dialog is open. A small `/` hint shows in the box while it's empty.
- **Sorting:** click a heading to sort; click again to reverse. `aria-sort` is set, and an arrow shows the direction. Text sorts in the chosen language's alphabet (in Turkish, Ç after C and Ş after S), with numbers in text by size.
- **URL state:** search, sort, the contacts status filter, the products filter and the billing filters live in the URL query, so Back and refresh keep them. So do the dashboard's period and the Journal's filters. Changes to the address apply at once, so the search box and the rows never fall out of step. Two changes made before the page redraws (a filter, then a letter in the search) both stay: every page and the table change the address through one hook, `useAddressParams` in `ui/address.ts`, never through `useSearchParams` directly.
- **Rows:** clicking a row opens the record. Each row also has a "⋯" menu with Edit and Delete.
- **Formatting:** numbers and money are right-aligned in JetBrains Mono. Dates and record numbers (Q-0004, a bill's number) are in JetBrains Mono too, and a date never breaks across two lines.

## Record pages

Each page has a header panel with the record's fields and its actions, plus panels for its linked records. Links to deleted or empty relations show "No organization" or "No main contact" in muted text.

## Forms

All forms open in a Radix dialog and use React Hook Form with the shared Zod schemas, except a quote's and an invoice's, which fill their own page (see [Billing](billing.md#quote-and-invoice-pages)).

A select still on its empty first choice ("Choose a category") shows it in the placeholder colour, as an empty text field does. Text too long for a field, such as a long organization name in a picker, ends in "…" rather than running under the chevron.


Pickers search the same way as tables: capitals, letter marks and the Turkish I don't matter.

Behaviour:

- Required fields are marked.
- Fields are checked on blur and then on every change. Messages show under the field.
- Save is never disabled, so it can always be reached with Tab. Pressing it, or Enter in a field, while the form is invalid saves nothing. Instead it shows every field's message, says how many fields need fixing above the buttons (read out by screen readers), and moves focus to the first invalid field. While a save is in progress, the button shows "Saving…" and ignores further presses, but keeps its focus. A mouse press on Save, Cancel or the close button doesn't take the focus (the press is cancelled on mouse down; the click still works): taking it blurred the field, whose message then moved the buttons before the mouse came up, so the first press of Save on an untouched form showed only the focused field's message and did nothing else (2 Jan 2027).
- Server errors map onto fields using `error.fields`, with `error.message` above the buttons. Nothing typed is lost.
- **Unsaved changes:** closing a dirty form asks "Discard changes?" with "Keep editing" and "Discard". This covers Cancel, ×, Esc and clicking outside. A `beforeunload` handler covers refresh and closing the tab with the browser's own dialog (see [Decisions](#decisions)). React Router's `useBlocker` covers leaving the page while a form is dirty. A form holds its blocker only while it's open: the router keeps one, the last registered, so a record page's closed forms each holding one warned in the console on every link and let an open form with changes be left without asking (22 Dec 2026).
- After saving, the dialog closes, a short toast confirms ("Deal saved"), and the affected queries refresh.

## Empty states

Each empty state has an illustration-free icon, one line saying what goes there, and the action that fills it.

| Where | Message | Action |
| --- | --- | --- |
| A table with no records | "No deals yet." (etc.) | "New deal" |
| Search or filter with no matches | "No contacts match "smith"." | "Clear search" |
| Pipeline column | "No deals in Proposal." | "+ Add deal" |
| Timeline | "Nothing logged yet." | "Log activity" |
| Record page panel | "No contacts at this organization yet." | "New contact" |
| Follow-ups | "No follow-ups due. You're up to date." | none |
| Profit and loss with nothing in the books | "Each month's revenue, expenses and profit will appear here once you send an invoice or add a bill." | none |
| Balance sheet with nothing in the books | "What the business owns and owes will appear here once you send an invoice or add a bill." | none |
| Aged balances with nothing owed on the day | "No customer owed us anything at the end of this day.", or "We owed no supplier anything at the end of this day." in the suppliers' view | none |
| Journal | "No entries yet.", or "No entries match these filters." when a filter or the search is set | none |
| An account's ledger, the Accounting panel | "No entries yet." | none |
| Dashboard with no deals | Charts show their axes with a short line instead of bars ("No deals closed in this period") | "New deal" |
| Top-bar search with no hits | "No matches for "smith"." | none |
| Copilot panel with no conversation | "Ask about your deals, contacts, organizations and billing, or ask for a change." | Three example questions |

## Error states

| Situation | What the user sees |
| --- | --- |
| Backend can't be reached when Ordo opens | A full-width panel in place of the whole app, without the sidebar: "Ordo can't reach its server. Check that it's running, then try again." with "Try again". Retries also run quietly every few seconds. |
| Backend can't be reached after Ordo has loaded | The page stays as it is, with anything typed in it; the check runs again quietly. A screen that already shows its data keeps it, with any open form, when loading again fails (see [Several people, one set of data](records.md#several-people-one-set-of-data)). Only a screen whose data never loaded shows its error in the page. |
| A save or delete fails | A toast with the message. An optimistic change is rolled back. |
| A record that doesn't exist (`/deals/999`, or a deal deleted in another tab) | "This deal doesn't exist. It may have been deleted." with "Back to deals" |
| An unknown address | "Page not found" with "Go to the dashboard" |
| An unexpected crash in a screen | An error boundary shows "Something went wrong on this page." with "Reload". The sidebar keeps working. |
| The session ended (a 401 from the API) | The sign-in screen at the same address, with nothing from the session left on screen (see [Signing in](accounts.md#signing-in)). |
| Wrong email or password | "Wrong email or password." above the Sign in button. |
| Supabase can't be reached while signing in | "Ordo can't reach the sign-in service. Check your connection and try again." above the Sign in button. |
| Supabase refuses a sign-in for too many tries (429) | "Too many sign-in tries. Wait a minute, then try again." above the Sign in button. |
| Copilot has no key, has reached its limit, or can't reach its model | Its message inside the panel, with "Try again" where trying again can help (see [The model and its limits](copilot.md#the-model-and-its-limits)). The page beside it isn't touched. |

No raw error text, stack trace or blank screen is ever shown.

## Keyboard and focus

Every control can be reached and used with the keyboard alone, and the focused control is always plainly visible.

**Focus:**

- **The ring:** every interactive element shows the 2px `cerulean-strong` ring with a 2px offset when focused from the keyboard (`:focus-visible`). In both modes it reaches at least 3:1 contrast against the page, panels, raised surfaces and pipeline columns.
- **Date fields:** Chrome's calendar button inside a date field is its own Tab stop. The field shows the ring while focus is anywhere in it, that button included.
- **Never hidden:** focus styles are never removed without a replacement. The ring is never clipped by a scrolling container or hidden behind a sticky header.
- **Hover:** anything that appears on hover, such as row actions, also appears on focus.

**Tab order:**

- The order follows the visual order, top to bottom and left to right. No positive `tabindex` is used.
- The first stop is a "Skip to content" link, visible when focused. It moves focus to the page without changing the address, so it never sets off the unsaved-changes question.
- After a route change, focus moves to the page's heading, so keyboard and screen-reader users start at the top of the new page. So does signing in. When only the query changes (a link such as "Show every entry"), focus moves there too if the control that held it has gone with the click and focus has fallen to the page; a control that is still there keeps it, so typing in a filter box isn't interrupted, and the page doesn't scroll to the heading (`preventScroll`), since where a click doesn't focus a button (Safari) a click that changes only the query, such as a sort, also finds focus on the page. `AppLayout`'s `useFocusHeading` does it, so no page has to remember (31 Dec 2026). Focus moves as soon as the page draws its heading, however long its data takes; one function (`ui/focusHeading.ts`) does it for both. If the person moves focus somewhere while the page loads, such as into the search box, it stays there.
- After the skip link and the sidebar come the top bar's search box, the Copilot button and the user menu, then the page, then the Copilot panel when it's open.
- The only place focus is trapped is an open dialog. Nowhere else can it get stuck, the Copilot panel included.

**How each control works:**

| Control | Keys |
| --- | --- |
| Links, buttons, sort headings | Tab to reach; Enter (and Space for buttons) to use |
| Table search | `/` from anywhere on a table page |
| Top-bar search | Ctrl+K (⌘K on a Mac) from anywhere, unless a dialog is open. Arrow keys move through the results across their groups, Enter opens the highlighted record and clears the box, Esc closes the results, and a second Esc clears the box. |
| User menu | Enter or Space on the initials opens it, arrow keys move, Enter or Space chooses (a theme keeps it open), Esc closes it, and focus goes back to the initials |
| Copilot button | Enter or Space opens the panel and moves focus to its box; pressed again, it closes the panel |
| Copilot panel | Enter sends, Shift+Enter starts a new line. Tab reaches the tool lines' record links, each card's Confirm and Cancel, Try again, New conversation and Close. When a card appears, focus goes to its heading, never to Confirm. Esc anywhere in the panel closes it, and focus goes back to the Copilot button. |
| Table rows | The record's name is a link: Enter opens it. The "⋯" button opens the row menu. |
| Row menu, selects, comboboxes | Arrow keys to move, Enter to choose, Esc to close, typing to filter (comboboxes) |
| Segmented controls (status filter, period, activity type, language) | One tab stop as a radio group; arrow keys to change |
| Checkboxes (follow-up done) | Space |
| Date fields | Can be typed as well as picked |
| Dialogs | Focus goes to the first field on open, Tab stays inside, Esc closes (going through the unsaved-changes check), and focus goes back to the button that opened it |
| Pipeline cards | Tab to a card; Enter opens the deal; Space lifts it; arrow keys move it within and across columns; Space drops it; Esc cancels and puts it back. A live region announces each step ("Moved to Proposal, position 2 of 5"). |
| Column "+" buttons | Tab and Enter, like any button |
| Toasts | Don't take focus; any button in them is reachable |

**After an action:**

- After a delete, the button that opened the dialog has gone with its record, so focus goes:
  - in a table, to the row now in the deleted one's place, the one before it if that was the last row, or the search box once the table is empty;
  - on a record page, to the heading of the list it opens, as after any route change;
  - on a timeline, to Log activity;
  - in Company settings' members, to the next member's Remove, the one before it, or the Members heading (see [companies.md](companies.md)).

  In a table and in the members list, the deleted row is still on the page until the refreshed list is drawn, so focus waits for it to go. If the place isn't there within about two seconds, focus goes to the page's heading, never to the page itself.
- While a delete is in progress, its dialog stays open: Esc and Cancel do nothing until it has finished, since the delete has been sent. Closed then, the dialog would send focus to a button that the delete was about to take away.
- After saving, focus goes back to the button that opened the form.
- **A control that's working keeps its focus.** Save, Delete, sign-in, the billing actions, Copilot's Confirm and Cancel, the deal page's stage select and the import's buttons are never `disabled` while they work, since Chrome drops a disabled control's focus to the page. Each is `aria-disabled` then, and ignores another press. `disabled` is only for a control that's off before anyone presses it, such as a combobox waiting for an organization or Import with nothing to add. Lint enforces it (see Decisions).
- On Import records, each step takes away what focus was on, so focus goes to the heading of what takes its place: after reading the data, to the model's offer or to Columns; after the model's plan or Map the columns myself, to Columns; after importing, to Import finished; after a 409, to Preview, read again; and after Import more, to The data. Read the data, Work out the columns and Import are never disabled while they work, as Save isn't: each keeps its focus and ignores another press, so a refusal leaves focus on it (see [import.md](import.md#the-screen)).

**Other accessibility:**

- Icons without text have labels.
- Charts aren't tab stops. Every recharts chart is drawn inside `ChartArea` (`ui/chartParts.tsx`), the `aria-hidden` box that also keeps recharts' layers out of the Tab order (see Decisions). Their figures are available as visually hidden text (a short summary and a table), so nothing a chart shows is mouse-only. `keyboard.spec.ts` tabs through the dashboard, Profit and loss and the Cash ledger in Chrome and fails on any stop inside an `aria-hidden` element.

## Browser console

The browser console stays free of errors on every screen and in every flow. This is checked in the dev build the user actually runs.

- **What counts as an error:**
  - `console.error` calls, including React's own warnings, such as a missing `key` or an update on an unmounted component.
  - Uncaught exceptions and unhandled promise rejections.
  - Failed requests for the app's own files.
- **Expected API failures:** the frontend handles these (401 for an ended session or a wrong password, 404 for a missing record, 422 for invalid data, 409 for a conflict) and shows them in the UI. It never logs them as errors. Chrome itself prints a "Failed to load resource" line for every 4xx response, and a page can't turn that off. That browser line is not counted for a 401, 404, 409 or 422 API response the screen handled, nor for a 429, 502 or 503 from `/api/copilot/`, which the Copilot panel shows with Try again. Ordo avoids needless ones, for example by not refetching a record it has just deleted: a record page deletes through `useLeaveDeleted` in `api.ts`, which goes to the list, reloads everything but what was loaded for the record (its own query, its timeline, its Accounting panel), and drops those once the page has left the screen. Until it has left, which can take seconds, the page shows Loading, not the deleted record: the bill end-to-end test saw the old page's Accounting panel still linking to the bill. Before it, the six record pages asked for the deleted record and its timeline again (the 27 Dec 2026 review's U2); each page's delete test counts the requests after the `DELETE`.
- **The one exception:** the "backend can't be reached" state. There, the browser itself reports the failed network requests. Ordo's code still logs nothing.
- **Warnings:** `console.warn` output is fixed, but doesn't fail a test.

## Decisions

Choices that shape the behaviour in this file, with the reason for each.

- **Every `disabled` says why, and lint checks it.** A control disabled while it works loses its focus in Chrome, and unit tests in jsdom can't see it, so REVIEW.md's keyboard rule alone missed it: the import's Read the data and Import, then the deal page's stage select, found when the rule was looked for in the code. An ESLint `no-restricted-syntax` rule errors on any JSX `disabled` attribute, a component's prop included, apart from an `<option>`'s, which can't take focus. It sees an attribute that's written out, and one in a spread of a written-out object (`{...{ disabled: busy }}`, 30 Dec 2026); a `disabled` passed in a spread of a variable (`{...props}`) gets past it, and none does today. A control that's off before use keeps `disabled` with an `eslint-disable-next-line` giving the reason. A button that goes away once pressed is something lint can't see, so it's still for the review (`ConfirmDelete`'s `focusAfterDelete` covers deletes). A focus watcher in development, which would see those too, was left out: it only sees the paths an end-to-end test walks, and every page would need one (27 Dec 2026).

- **Accounting is one sidebar item, not four.** The sidebar would grow from nine items to thirteen for reports that belong together. One item opens the first, and a row of links on each page reaches the others, so the sidebar stays short and the section still reads as one.
- **The sample-data note left the sidebar.** The data is shared and real now, and the reset command replaces it for everyone, so the sidebar no longer invites anyone to run it. The command is in [Running it](architecture.md#running-it).
- **Two search shortcuts.** `/` stays the table's own search, as before. The top-bar search takes Ctrl+K (⌘K on a Mac), which works anywhere and doesn't clash with typing a `/` in a field.
- **The "can't reach" panel has no sidebar, and shows only before Ordo has loaded.** The sidebar sits behind the sign-in gate, and until `/api/health` answers, Ordo doesn't know how to sign anyone in, so there's no session to show a sidebar for. Once it has answered, a failed check (on the way back to the tab, say) leaves the page alone: replacing it would throw away an open form, and the screens show their own errors.
- **The Copilot panel sits beside the page, not over it.** People ask about what they're looking at and then check the answer on the page, so both stay in view and usable. It isn't a dialog, so it traps no focus and the page stays reachable with Tab.
- **One hook changes the address, with one list of what's been asked.** React Router's `setSearchParams` starts from the params of the last render, so a change made before the page has drawn the previous one drops it: on a busy machine a To picked before the Journal drew its From lost the From (the full end-to-end run, 22 Dec 2026), and a filter chosen just before typing in a table's search was lost the same way on Contacts, Products, Bills, Quotes and Invoices. `useAddressParams` starts each change from the last query asked for until the page draws it, and from the address once the page draws a location nobody asked for (Back, a link). The list is one for the whole app, not one per hook, because a page and its table each call the hook and must see each other's changes. It's brought up to date in a layout effect as soon as each location is drawn, once per location, so Strict Mode running it twice changes nothing. It was first brought up to date only when the next change was made, and by then a link to a query asked for on the way (a filter, then a search, then a link to the filter alone) found it still listed and brought the search back (the review, 22 Dec 2026). Each page with two filters has a test that makes both changes with no render between them, and ESLint lets only `ui/address.ts` import `useSearchParams`, as the mistake was made twice (the table's two quick sort clicks, then the Journal). `import * as R from "react-router"` is refused too, as ESLint counts it as importing every name.
- **`ConfirmDelete` asks where focus goes.** After a delete the button that opened the dialog has gone, so the dialog can't send focus back to it. It used to leave that to each caller, each in its own way (a timer, a polling effect, an effect on its own state), and the review found three buttons that went and left focus on the page: billing's status actions (I7), Copilot's Confirm and Cancel (I1) and Remove member (I2). Now `focusAfterDelete` is a required prop, so a caller without it doesn't compile. It's `"new page"` when the caller opens another page, or a function that gives the element and answers `null` while it isn't ready. `focusWhenReady` (`ui/focusAfterDelete.ts`) asks it every 30 ms, stops if the person moves focus meanwhile, and falls back to the heading after 60 tries. The other option was a development-only console error when focus falls to the page, which the end-to-end fixture would catch. It would cover any button that goes, not only deletes, but needs a watcher on every page. It was left until a case outside `ConfirmDelete` turns up (27 Dec 2026). A table's Edit and Delete open their dialog only once the row's menu has given focus back to its "⋯" button (`onCloseAutoFocus`). Opened straight from the menu item, as before, the dialog could take the item as the button that opened it, so Cancel and Esc left focus on the page (the review, 27 Dec 2026, for Delete; Edit was moved with it in the IMPROVE pass).
- **Import records is in the user menu, not the sidebar.** It's an occasional task, as Company settings is, and the sidebar holds the places people work in every day. It isn't a dialog either: the preview needs a page's width, and a dialog closed by mistake would lose the import.
- **Refresh and closing the tab use the browser's own dialog.** Browsers only allow their generic "Leave site?" dialog for those. Ordo's own dialog is used everywhere else.
- **A chart's layers get `tabindex="-1"` from `ChartArea`.** Recharts 3 draws each layer's marks into a `<g class="recharts-zIndex-layer_…">` through a React portal, React puts its focus listeners on a portal's node, and Chrome makes an SVG `<g>` with a focus listener a Tab stop: Tab stopped 6 to 9 times inside every chart, though each is `aria-hidden` (Profit and loss's U1, found by `ui-check`). A bare page showed the cause, and that `tabindex="-1"` takes such a `<g>` out of the Tab order. The layers come after the first render, once `ResponsiveContainer` has measured, so `ChartArea` watches for them with a `MutationObserver`. `inert` would do it too, but it would also stop the clicks and the tooltips. The wrapper can go when recharts or Chrome no longer does this; the end-to-end test says so (29 Dec 2026).
