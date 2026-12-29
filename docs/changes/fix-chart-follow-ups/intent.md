# Intent: what Profit and loss's review left open, and the Linux baselines as a check

Branch `fix/chart-follow-ups`, from `docs/improve-profit-loss` (`ae11f91`, pushed, not yet merged), since that branch's REVIEW.md lists the findings this change closes. The person asked for it on 29 Dec 2026: fix U1, U3 and M4 from [the review](../../REVIEW.md#28-dec-2026-profit-and-loss), and put the Linux baseline check in `npm run lint`, the first of the IMPROVE pass's three options in `docs/STATUS.md`.

## The problems

- **U1 (Important): Tab stops inside every chart.** In Chrome, Tab stops on recharts' `g.recharts-zIndex-layer_*` groups: 6 on Profit and loss, more on the dashboard and a ledger, though the chart is `aria-hidden` and `interface.md` says charts aren't tab stops. The cause, reproduced on a bare page: React's `createPortal` puts its event listeners, `focusin` and `focusout` among them, on the node it renders into, and Chrome makes an SVG `<g>` with a focus listener focusable and a Tab stop. Recharts renders each layer's children into its `<g>` through a portal. A `<g>` with `tabindex="-1"` and the same listener isn't a Tab stop.
- **U3 (Minor): half ticks on the money axis.** With no ticks given, recharts picks steps such as 3.5k or 4.5k, so on a small range a tick reads `$10.5k`. The sample year's `-$9k` to `$27k` is round only by chance (steps of 9k).
- **M4 (Minor): a year before 1000 in the address.** `?period=year&at=1000` is a valid address, and its period before is 999, which `monthsOf` writes as `999-01`. The server answers 422 and the table shows the error panel. Earlier from there writes `at=999`, which the page reads as today's period. `at=0999` is read as the year 999.
- **The Linux baselines fell behind four times.** The rule (REVIEW.md, Known traps) and `npm run baselines:linux` didn't stop it, because nothing checks the Linux set: CI doesn't compare it.

## The outcome

- **No Tab stop inside a chart.** One shared wrapper in `ui/chartParts.tsx`, used by every recharts chart (Profit and loss, the dashboard's two, a ledger's), is the `aria-hidden` box around the chart and gives each layer `tabindex="-1"` as recharts draws it. An end-to-end test tabs through the dashboard, Profit and loss and the Cash ledger in Chrome and fails if focus ever lands inside an `aria-hidden` element; it fails on today's code.
- **Round ticks on Profit and loss's money axis.** The page works the ticks out itself: steps of 1, 2 or 5 times a power of ten, `$0` always among them, at most six, and each tick whole in its own unit (`$500k` and `$1M`, never `$1.5M` or `$10.5k`). Unit tests cover the cases; the end-to-end check that every tick is round stays. The sample year's axis becomes `-$10k` to `$30k`, so `accounting.png` is remade on Windows and on Linux.
- **The earliest period is the one that starts in January 1000.** A year before 1000 in the address is read as a bad `at`, so today's period, as a later one is. At the earliest period Earlier is `aria-disabled` and does nothing, as Later is at today's. The table never asks for a month before `1000-01`: the period before January 1000, Q1 1000 or 1000 counts as nothing, as a month not loaded does. Unit tests.
- **`npm run lint` fails when a Linux baseline is behind its Windows one.** For each shot in `e2e/__screenshots__/light-unchanged.spec.ts/win32/`, the last commit that changed it must be the last Linux commit's ancestor or that commit itself, unless the Linux shot is changed in the working tree or the index (so the commit that brings the Linux set passes). A Windows shot with no Linux one fails, and so does a Linux shot with no Windows one. A shot whose Windows change needs no Linux one (Windows fonts only) is named in the script with that Windows commit. The commit hook and CI run lint, so the commit after a Windows remake is refused until `npm run baselines:linux` has run, which reads that commit. CI checks out the whole history, so `git log` works there. The script fails with a message naming the shots and the command.
- **The spec and the review say it:** `accounting.md` (the ticks, the earliest period), `interface.md` (the charts' Tab stops, a Decision on why), `testing.md` (the new tests, the lint check), REVIEW.md (U1, U3 and M4 fixed, the Linux trap now a check), STATUS.

## Left out

- The dashboard's and the ledger's axes, which keep recharts' ticks: U3 was found on Profit and loss only.
- A fix in recharts itself. The wrapper's comment says why it's there, so it can go when recharts or Chrome changes.
- Comparing the Linux set on CI (option 2), which the lint check makes unnecessary.

## Area files

`docs/specs/accounting.md`, `docs/specs/interface.md` and `docs/specs/testing.md`. Also `docs/REVIEW.md` and `docs/STATUS.md`.
