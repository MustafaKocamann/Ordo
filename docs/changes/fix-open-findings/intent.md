# Intent: the review log's open findings worth fixing

## The problem

`docs/REVIEW.md` holds about 70 findings left open across eleven reviews. One is Important: after a record is deleted from its own page, the page still shown asks the server for the record again, and for its timeline, and the 404 shows in the browser's console, against `interface.md`'s "not refetching a record it has just deleted" (where focus goes after a delete, U2, 27 Dec 2026). Some of the Minor ones are small faults a person can see or a server error a request can cause; others are already fixed or settled, and still read as open. The person asked for the best way forward on them (29 Dec 2026).

## The outcome

1. **No refetch after a delete** (U2, Important): on the six record pages (organization, contact, deal, product, a quote or an invoice, a bill), deleting the record goes to its list and nothing asks for the deleted record or its timeline again; the console stays clean. One helper does it for all six.
2. **A ledger before the year 1000** (the Journal's M3): `GET /api/accounting/accounts/{account}/ledger?on=0999-05-01` gives a 422 "Choose a date", not a 500, and the month names write the year in four digits, as Profit and loss's do (its I1).
3. **The toaster's label in Turkish** (dark mode's U4): the notifications region is labelled in the interface's language.
4. **Copilot's Try again** (Copilot's M2): a question too long for Copilot shows its message without a Try again that can't work.
5. **The log tells the truth:** findings already fixed or settled are marked so, with where: billing's M1 (the Linux baselines are a lint check now), billing's U3 (fixed after `ui-check`), the address hook's U1 (fixed in its IMPROVE pass), the books' M6 (settled by `ui-check`), dark mode's D1 and D7 (CI no longer runs the end-to-end suite; the IMPROVE pass ran again after), and the books' M4 (now `npm run books:check`, still the person's at a deploy).

## Left out

- The other open Minor findings: tidy-ups, thin tests for code that works, cosmetic offsets and 400-line files. Each stays open where it is.
- Discard's Turkish, "Sil ve kapat" (companies' U7): the glossary gives "Değişiklikler silinsin mi?" for "Discard changes?", so it's a wording choice for the person, not a fault.
- The won-and-lost tooltip's order and colon (dark mode's U3): it changes `tooltip-won-lost.png`, whose Linux shot needs Docker Desktop, started only at the person's word, so it goes with the next change that remakes the light-mode shots.
- Dark mode's D2, the by-hand pass in dark mode: it's the person's.
- Copilot's live region (M4, U7) and the 1280 layouts: each needs a design of its own.

## Area files this change touches

`interface.md` (record pages after a delete), `accounting.md` (the ledger's date), `languages.md` (the toaster's label), `copilot.md` (a question too long), `testing.md`, and `docs/REVIEW.md`.
