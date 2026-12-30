# Visual design

Part of the [spec](../spec.md).

These rules follow the brand skill (`.claude/skills/brand/SKILL.md`), which wins over general design taste. Ordo has a light mode, the default, and a dark mode (see [Light and dark mode](#light-and-dark-mode)). Both use the same tokens; only their values change.

## Typography

- **Instrument Sans:** all UI text. The scale is 28 page title, 20 section, 16 body and inputs, 14 table and secondary text, 12 labels.
- **Instrument Serif:** accents only, such as a greeting on the dashboard. Never for labels or data.
- **JetBrains Mono:** money, counts, percentages, dates in tables, and IDs. Uses tabular figures.

## Colour tokens

Each token has a light and a dark value. A dash means the value is the same in both modes. Contrast figures are against the panel: white in light mode, black in dark mode.

| Token | Light | Dark | Use |
| --- | --- | --- | --- |
| `page` | `#F0F4F5` | `#04232E` | page background |
| `panel` | `#FFFFFF` | `#000000` | panels and cards |
| `raised` | `#FFFFFF` | `#123845` | dialogs, menus, popovers and toasts |
| `ink` | `#073B4C` (Midnight) | `#CDD8DB` (Sea Mist) | main text, ≈12:1 light, ≈14:1 dark |
| `ink-muted` | `#52707A` | `#8CA6AE` | secondary text, ≈5.3:1 light, ≈8.2:1 dark |
| `grid` | `#E3EAEC` | `#1C3D48` | chart gridlines and dividers |
| `sea-green` | `#06D6A0` | – | Won, primary fill (Midnight text) |
| `sea-green-text` | `#037A5B` | `#3EE2B6` | Sea Green as text, ≈5.3:1 light, ≈12.8:1 dark |
| `sea-tint` | `#E1F8F1` | `#07382D` | Won chip background |
| `marigold` | `#FFC145` | – | Proposal, fill (Midnight text) |
| `marigold-text` | `#8A5A00` | `#FFCF6E` | the quiet badge and "due today", ≈5.9:1 light, ≈14:1 dark |
| `marigold-tint` | `#FFF3D6` | `#3B2C0B` | Proposal chip background |
| `coral` | `#F78C6B` | – | Negotiation, fill (Midnight text) |
| `coral-text` | `#B4471F` | `#FFA184` | ≈5.4:1 light, ≈10.7:1 dark |
| `coral-tint` | `#FDE9E2` | `#3E1F16` | Negotiation chip background |
| `cerulean` | `#118AB2` | – | Qualified, information, large fills |
| `cerulean-strong` | `#0C6A8A` | `#5BC0E3` | small text and the focus ring, ≈6.1:1 light, ≈10:1 dark |
| `cerulean-tint` | `#E2F1F7` | `#0A3242` | Qualified chip background |
| `raspberry` | `#EF476F` | – | Lost, alerts, large fills |
| `raspberry-strong` | `#C42350` | `#FF7D9B` | Late badge, overdue, errors, ≈5.7:1 light, ≈8.7:1 dark |
| `raspberry-tint` | `#FDE6EC` | `#3F1220` | Lost and Late chip background |
| `sea-mist` | `#CDD8DB` | – | New, neutral fills |
| `mist-tint` | `#EEF2F3` | `#123642` | neutral chips |
| `column` | `#E8EEF0` | `#0B303C` | pipeline column background, so muted text on it reaches 4.5:1 |
| `veil` | `#FFFFFF` | `#12404E` | a soft lift, used at 60–70%: column counts, the sidebar's hover and its sample-data note |
| `scrim` | Midnight at 30% | black at 60% | behind dialogs |
| `tooltip` / `tooltip-ink` | Midnight / white | Sea Mist / Midnight | chart tooltips, the reverse of the page |
| `secondary` / `secondary-hover` | `#EEF2F3` / `#E2E9EB` | `#21505F` / `#2A5D6D` | secondary buttons (Cancel), so they stand out on a raised dialog in dark mode; ink on them reaches 4.5:1. One that does nothing here (`aria-disabled`: Aged balances' Today on today, a dialog's Cancel while it deletes) loses its fill and keeps a 1px outline in it, its words in `ink-muted` on the surface behind, as `ink-muted` on `secondary` is ≈3.4:1 in dark mode |
| `field-hover` | `#A9BABF` | `#EEF2F3` | an input's border on hover, which stands out more than its `sea-mist` border at rest in both modes |
| `midnight`, `white` | `#073B4C`, `#FFFFFF` | – | text on fills that carry text |
| `cerulean-deep`, `raspberry-deep` | `#0C6A8A`, `#C42350` | – | Qualified in the funnel, and Lost on a fill and the Delete button, all with white text |
| `sea-green-hover`, `raspberry-deep-hover` | `#05C492`, `#A91D44` | – | the primary and Delete buttons on hover |

**Fills that carry text** keep their light-mode colour and text in both modes: Midnight on Sea Green, Marigold, Coral and Sea Mist, white on `cerulean-deep` for Qualified in the funnel, and white on `raspberry-deep` for Lost on a fill (`STAGE_STYLE.lost`, ≈5.7:1) and the Delete button. So the stage colours and the primary and delete buttons look the same in both modes. No text pair is left below 4.5:1: Lost on Raspberry with Midnight (≈3.3:1) or white (≈3.6:1) would be, so its fill is the deep one. The funnel runs from New to Won, so no Lost band is drawn today; the pair is right for when one is.

Components and the rules in `styles.css` use these tokens, never a colour of their own. Code that needs a colour as a value, such as a chart or SVG fill, takes it from `frontend/src/ui/tokens.ts`, which holds both modes' values, and a test keeps that file equal to `styles.css`.

The contrast figures are approximate. In both modes every text pair reaches 4.5:1, on every surface it's shown on (page, panel, raised, column, tints and veil), checked with a contrast tool and by `ui/contrast.test.ts`. Besides the pairs it lists, that test reads `styles.css` and checks each class's text colour on the background it ends up with, its own or the one of the rule its state builds on (`.btn-secondary[aria-disabled]` on `.btn-secondary`'s); a text colour on no background of its own has to be one it checks on every surface. It doesn't read the Tailwind classes in components, which stay with the review.

**Stage colours:** New Sea Mist, Qualified Cerulean, Proposal Marigold, Negotiation Coral, Won Sea Green and Lost Raspberry (see [Decisions](#decisions)). **Chart series** follow the brand order: Sea Green, Marigold, Coral, then Cerulean and Raspberry. **Aged balances' buckets** go from calm to alarm instead: Not yet due Sea Green, 1–30 days Marigold, 31–60 Coral, 61–90 Raspberry and more than 90 `raspberry-deep`, fixed fills the same in both modes (`FIXED` in `tokens.ts`), since what's long past due is the alert (see [accounting.md](accounting.md#decisions)).

## Shapes and surfaces

- **Panels:** 16px radius, no outline, separated from the page by colour and, in light mode, a very soft shadow (`0 1px 2px rgb(7 59 76 / 0.04), 0 8px 24px rgb(7 59 76 / 0.06)`). In dark mode they have no shadow and stand apart by colour alone.
- **Controls:** 10px radius. Badges and chips are pill-shaped, and the initials button is round.
- **Borders to avoid (brand):** no border on one edge of a panel, and no line across the top of the page. Late deals stand out with a badge and coloured date, not a stripe.
- **Gradients:** at most one subtle fill, under the revenue line.
- **Spacing:** a 4px scale. Tables have comfortable 48px rows.
- **Focus:** a visible 2px `cerulean-strong` ring on every interactive element (see [Keyboard and focus](interface.md#keyboard-and-focus)).

## Copilot panel

The [Copilot panel](copilot.md#the-panel) uses only the tokens above; it brings no colour of its own.

- **The panel:** `panel`, 16px radius, no outline, the light-mode panel shadow, with the same gap from the window's edges as the page's own panels. Its heading is 20px.
- **The Copilot button:** a secondary button in the top bar with a message icon and "Copilot", on `mist-tint` while the panel is open. No sparkles and no gradient.
- **The person's messages:** on the right, on `mist-tint` with `ink` text, 12px radius, at most 85% of the panel's width.
- **Answers:** on the left, straight on the panel, in 16px `ink`, with no bubble.
- **Tool lines:** 14px `ink-muted`, each with a 16px icon. A running tool's spinner is `cerulean-strong`, a finished one's tick `sea-green-text`, and a failed one's mark and message `raspberry-strong`. Record links on them are `cerulean-strong`.
- **Confirmation cards:** on `cerulean-tint`, Cerulean being the brand's colour for information, 12px radius. The heading is 14px semibold `ink`, the fields are label and value pairs, with money, dates and numbers in JetBrains Mono, and a change reads "now → new". A stage shows as its stage badge. Confirm is the primary button, Cancel the secondary one.
- **Errors:** the message in `raspberry-strong` with a small alert icon, and "Try again" as a secondary button.
- **The line under the box:** 12px `ink-muted`.
- Everything follows the mode, like the rest of Ordo.

## Wording

- Plain business English, with short labels and no exclamation marks.
- Money always shows its currency: `$12,500`, and `$1.2M` on chart axes.
- Dates read "18 Nov 2026" in tables and "3 days ago" in timelines.
- The page tells the browser not to translate it (`translate="no"`). Chrome's translator swaps the text for its own, which makes React crash on the next change and leaves updated figures stale. Ordo has its own Turkish instead.

## Light and dark mode

- **Choosing:** a browser that hasn't chosen opens Ordo in light mode. The **Theme** choice in the [user menu](accounts.md#user-menu) has three options: **Light**, **Dark** and **System**. Picking one changes the mode at once on the screen in use, with no reload. **System** follows the device's own light or dark setting, and changes with it while Ordo is open. The choice is kept in this browser, not on the account. If the browser blocks storage, the tab keeps it until it's closed.
- **No flash:** after a refresh or a restart, Ordo opens straight in the saved mode, with System worked out from the device's setting before the first paint, without showing light mode first. The sign-in screen follows it too.
- **Everything follows:** every section, dialog, menu, toast, empty and error state, chart and chart tooltip, and the not-found and error pages. `<html>` carries the mode and the matching `color-scheme`, so the browser's own parts follow too: date pickers, scrollbars and autofill.
- **Charts** take their colours from `tokens.ts` for the current mode and redraw when it changes. Gridlines use `grid`, axis text `ink-muted`, and the series keep their brand colours. The highlight under the pointer is a line in `grid` (the revenue chart, Profit and loss, a ledger) or a band in `mist-tint` with no outline (won and lost, the Balance sheet): given a fill alone, Recharts outlines the band in its own `#ccc`, which framed it in light grey on dark mode's black panels. The revenue tooltip uses `tooltip` / `tooltip-ink`; the won-and-lost tooltip sits on `raised`, and in both modes its rows are in `ink`, Won before Lost as in the legend and their counts in JetBrains Mono, since the series' colours are too faint as text (Sea Green on white ≈1.9:1, Raspberry ≈3.6:1).
- **Toasts** follow the mode, and in dark mode sit on `raised` with `ink` text.
- **Light mode** looks as it did before dark mode existed, apart from what sign-in brought: the top bar with the search box and the user menu, and a sidebar foot with only the language switch; and the Copilot button, which joined the top bar with Copilot; and on the dashboard's won-and-lost chart, a highlight with no outline and tooltip rows in `ink` and JetBrains Mono, Won first. The end-to-end light-mode screenshots are taken from that.

## Decisions

Choices that shape the behaviour in this file, with the reason for each.

- **Stage colours.** The brand gives five colours, but there are six stages. Raspberry means "highlight or alert", and white text on Cerulean (≈4.0:1) or Raspberry (≈3.6:1) fails WCAG AA for normal text. So New gets Sea Mist, the brand's own neutral, and the others get Cerulean (Qualified), Marigold (Proposal), Coral (Negotiation), Sea Green (Won) and Raspberry (Lost). The Late marker also uses Raspberry, which never collides with Lost because only open deals can be late. Small text on these fills uses the darker tones in [Colour tokens](#colour-tokens).
- **Dark mode colours.** The brand gives dark mode its page (`#04232E`), black panels and Sea Mist ink, and says to lighten the bright colours for small text on dark. The lighter text tones and the dark tints are Ordo's own, each checked at 4.5:1. Two choices go beyond the brand, for readability. Dialogs, menus and toasts sit on a lighter `raised` surface, because a black dialog over the dimmed dark page barely stands out (≈1.1:1). And panels have no shadow in dark mode, since a shadow can't show on black. Fills that carry text keep their light-mode colour and text in both modes, so the stage colours read the same.
- **Lost on a fill is `raspberry-deep`.** Midnight on Raspberry is ≈3.3:1 and white on it ≈3.6:1, both below 4.5:1, and it was the one exception `contrast.test.ts` carried. Lost's dot, its bars and its chip keep Raspberry; only a fill that carries its name takes the deep tone, as Qualified does with `cerulean-deep`.
- **System follows the device, and Light stays the default.** People who keep their whole screen dark in the evening can have Ordo follow it, by choosing System. A browser that hasn't chosen still opens in light, so the first look is the same for everyone.
- **The theme is kept per browser, not per account.** The same person may want dark on a laptop and light on an office screen, and keeping it in the browser lets it apply before the first paint, before anyone has signed in.
