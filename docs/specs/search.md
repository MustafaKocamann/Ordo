# Search

The search box in the top bar finds any of the company's organizations, contacts and deals by part of its name, from any screen. Another company's records are never found. The tables keep their own search (see [Tables](interface.md#tables)). Part of the [spec](../spec.md).

## Matching

- A record matches when the folded query is part of its folded name. Folding lowercases, takes off letter marks and treats the Turkish ı as i, exactly as the tables' `fold()` does. So "celik" and "ÇELİK" find "Çelik", "istanbul" finds "İstanbul", and "ISIK" finds "Işık". `shared/cases.json` holds folding cases that both test suites check.
- Names that start with the query come first, then the rest, each sorted by their folded name. Each kind gives at most 5.
- A blank query finds nothing.

## API

| Method and path | Purpose |
| --- | --- |
| `GET /api/search?q=` | `{organizations, contacts, deals}`, each a list of up to 5 `{id, name, hint}`. The hint is an organization's industry, and a contact's or a deal's organization name. |

## Search box

- At the left end of the top bar, up to 480px wide, with a search icon. Its placeholder and accessible name are "Search organizations, contacts and deals". While it's empty, a "Ctrl K" hint shows in it (⌘K on a Mac).
- It follows the ARIA 1.2 combobox pattern: the input is a `combobox` and the results are a `listbox`.
- It asks the server 150 ms after the last keystroke. The previous results stay until the new ones arrive, but Enter opens nothing until the results on screen are the ones for the text in the box. The query goes as typed; folding is the server's job.
- **Results** open under the box on `raised`, as wide as the box. They're in three groups headed Organizations, Contacts and Deals (12px labels in `ink-muted`), and a group with no hits is left out. Each option shows the name, then its hint in `ink-muted`. The highlighted option sits on `cerulean-tint`, like a highlighted menu item.
- **Nothing found:** "No matches for "smith"." It shows only once the results for the text in the box have come back empty; while they're on the way, the previous results stay, and an earlier empty result doesn't speak for the new text.
- **Keys:** see [Keyboard and focus](interface.md#keyboard-and-focus). Choosing a result, by Enter or a click, opens the record (`/organizations/:id`, `/contacts/:id` or `/deals/:id`) and clears the box.

## Decisions

Choices that shape the behaviour in this file, with the reason for each.

- **Matching happens in Python on the server, not in SQL.** SQLite's `lower()` handles only ASCII letters, and Postgres treats letter marks its own way, so SQL would match differently on the two. Reading each kind's names and folding them in Python matches the same way on both, and the same way as the tables. At about 1,000 rows per table that's fast.
- **Five per kind.** The box is for jumping to a record you know; the tables are for browsing and sorting.
