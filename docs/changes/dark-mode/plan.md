# Plan: dark mode

How the change in [intent.md](intent.md) gets built. `docs/spec.md` already describes the result: the colour token table with its Dark column, [Light and dark mode](../../spec.md#light-and-dark-mode), Quality bar item 10, and the tests under Testing.

No new dependencies. Tailwind's theme variables, Radix, sonner, Recharts and Playwright's own screenshot comparison cover everything.

## Files that change

**Frontend**

| File | Change |
| --- | --- |
| `frontend/index.html` | A small inline script in `<head>` that reads the saved mode and sets it on `<html>` before the first paint, so a refresh never flashes light. |
| `frontend/src/styles.css` | New tokens `raised`, `veil`, `scrim`, `tooltip`, `tooltip-ink`, with light values equal to what's on screen today. A `:root[data-theme="dark"]` block with every dark value from the spec, `color-scheme: dark`, and no panel shadow. |
| `frontend/src/ui/tokens.ts` | Both modes' values, and a hook that gives chart code the current mode's colours and updates when the mode changes. The fixed colours for fills that carry text (Midnight, white on `#0C6A8A`). |
| `frontend/src/theme.ts` (new) | The mode: read, save, apply to `<html>`, and fall back to the tab when storage is blocked. Same behaviour as the language, kept in step with the inline script. |
| `frontend/src/i18n.ts` | Its `window.name` fallback shares the slot with the mode's, so neither overwrites the other. |
| `frontend/src/ui/AppLayout.tsx` | The **Theme** switch (Light / Dark) at the sidebar foot, next to Language / Dil, built like it. `veil` for the nav hover and the sample-data note. The sonner `Toaster` follows the mode. |
| `frontend/src/ui/FormDialog.tsx`, `frontend/src/ui/ConfirmDelete.tsx` | `scrim` behind dialogs; dialogs on `raised`. |
| `frontend/src/ui/fields.tsx`, `frontend/src/ui/DataTable.tsx` | Menus, comboboxes and popovers on `raised`. |
| `frontend/src/ui/badges.tsx` | Stage fills and their text from the fixed fill colours, not `COLOR.ink` / `COLOR.panel`, so the funnel looks the same in both modes. |
| `frontend/src/crm/dashboard/charts.tsx` | Colours from the mode hook; the tooltip on `tooltip` / `tooltip-ink`. |
| `frontend/src/crm/pipeline/PipelinePage.tsx` | Column counts on `veil`. |
| `frontend/src/locales/tr.json` | Theme → Tema, Light → Açık, Dark → Koyu. |
| Any other component the extended colour test flags | Moved onto tokens. |

**Tests**

| File | Change |
| --- | --- |
| `frontend/src/ui/tokens.test.ts` | Checks both modes against `styles.css`. The "no colour of its own" check also catches `white`, `black` and `ink/` opacity classes. |
| `frontend/src/ui/contrast.test.ts` (new) | Every text pair and the focus ring, in both modes. |
| `frontend/src/theme.test.ts` (new) | Reading, saving, applying, the storage fallback, and living alongside the language's fallback. |
| `frontend/src/ui/AppLayout.test.tsx`, `frontend/src/crm/dashboard/*.test.tsx` | The switch, and charts following the mode. |
| `e2e/light-unchanged.spec.ts` (new), with its baseline screenshots | Every screen in light mode against screenshots taken before any style changed. |
| `e2e/theme.spec.ts` (new) | The switch end to end. |
| `e2e/keyboard.spec.ts`, `e2e/console.spec.ts`, `e2e/turkish.spec.ts` | A dark-mode pass of the focus-ring, console and Turkish checks. |
| `e2e/playwright.config.ts` | Where baselines live per platform, and the comparison settings. |

**Docs**

| File | Change |
| --- | --- |
| `docs/changes/dark-mode/*.png` | The dashboard and the pipeline in both modes (success criterion 3). |
| `docs/STATUS.md` | The work, and the by-hand check. |
| `docs/spec.md` | Brought in line if building shows something the spec got wrong. |

## Order of work

Each phase ends with `npm run check` passing, and is its own commit.

**Phase 0: freeze light mode.** No style changes yet.

1. Write `e2e/light-unchanged.spec.ts`. It opens every route and one dialog of each kind on the seeded database, at a fixed clock and size, with the Theme switch's place in the sidebar masked.
2. Save the baselines from today's code, for Windows Chrome locally and for Linux Chromium (see Risks 2).
3. Run the test twice to show it's stable. Commit the baselines.

**Phase 1: tokens, with nothing visible changing.**

1. Add `raised`, `veil`, `scrim`, `tooltip` and `tooltip-ink` with today's light values.
2. Move every hard-coded colour onto tokens: `bg-white/60`, `bg-white/70`, `bg-ink/30`, the chart tooltip's `bg-ink text-white`, and the stage text in `badges.tsx`.
3. Extend the colour test so these can't come back.
4. Phase 0's test must still pass. That proves light mode is untouched.

**Phase 2: dark values.**

1. Add the `[data-theme="dark"]` block, `color-scheme`, and no shadow in dark.
2. Give `tokens.ts` both modes, and add the contrast test.
3. Nothing switches to dark yet, so the light screenshots still pass.

**Phase 3: choosing the mode.**

1. Write `theme.ts` and the inline script in `index.html`, and share the `window.name` fallback with `i18n.ts`.
2. Add the Theme switch, its translations, and the `Toaster` following the mode.

**Phase 4: everything follows.**

1. Add the colour hook and update the charts.
2. Walk every screen in dark mode in the browser, fixing whatever the tokens didn't cover: dialogs, menus, toasts, empty and error states, the not-found page, native date pickers.

**Phase 5: proof.**

1. Write `e2e/theme.spec.ts` and add the dark passes to the keyboard, console and Turkish tests.
2. Save the four docs screenshots.
3. Do the by-hand check in both languages and record it in `docs/STATUS.md`.
4. Run `npm run check`, and confirm CI is green.

Then review, the fixes, and [docs/IMPROVE.md](../../IMPROVE.md) before the merge.

## Risks

1. **Light mode drifts without anyone noticing.** A token that's slightly off, or a class moved, changes a few pixels. *Mitigation:* the baselines come first, from untouched code (Phase 0), and Phase 1 must pass against them before any dark value exists.
2. **The screenshots differ by platform.** Chrome on Windows and Chromium on Linux (CI) don't render identically, so each needs its own baseline, made from today's code. *Mitigation:* make the Linux baselines in Playwright's Docker image (Docker Desktop is installed but not running), or with a one-off CI run whose artifact is downloaded. If neither works, the comparison runs only locally, and that's written down rather than hidden.
3. **The screenshots aren't stable.** Recharts animates, relative dates depend on the clock, and fonts load late. *Mitigation:* a fixed `ORDO_TODAY`, Playwright's clock, waiting for fonts, disabled CSS animations, and Playwright's wait for two identical frames. Anything still moving is masked, and each mask is named in the test.
4. **The new switch moves the sidebar foot.** Adding a control shifts Language / Dil and the note, which shows up as a change. *Mitigation:* the masked area covers the sidebar foot. The intent allows "apart from the toggle", and the light screenshots show what's masked.
5. **Charts can't read CSS variables.** Recharts sets fills as SVG attributes, where `var()` doesn't work. *Mitigation:* the colour hook in `tokens.ts` re-renders charts when the mode changes. A unit test and the end-to-end test check a chart after switching.
6. **Light flashes on load.** React applies the mode too late on its own. *Mitigation:* the inline script in `index.html`. It and `theme.ts` read the same keys, and the end-to-end test checks that `<html>` is already dark before the app script runs.
7. **The storage fallback breaks the language.** Both settings fall back to `window.name`. *Mitigation:* one shared format, with unit tests that set both and read both back.
8. **Parts outside the page tree stay light.** Radix portals render in `<body>`, so the mode on `<html>` reaches them, but sonner has its own theme, and native date pickers need `color-scheme`. *Mitigation:* both are set explicitly, and the by-hand check opens each.
9. **A hard-coded colour is missed.** *Mitigation:* the extended colour test, and the dark pass of the console test, which opens every route and dialog.
10. **A known light-mode contrast bug stays.** Midnight on Raspberry (Lost) is ≈3.3:1. The intent keeps light mode unchanged, so it's left as it is and the contrast test lists it as a known exception. It should get its own change.

## Proof

**Unit tests (Vitest)**

- `tokens.test.ts`:
  - `tokens.ts` matches `styles.css` for every token in both modes.
  - No component writes a colour of its own, including `white`, `black` and opacity classes on `ink`.
- `contrast.test.ts` (new):
  - Every text pair in the spec's token table reaches 4.5:1 in both modes, on every surface it's shown on: page, panel, raised, column, tints and the veil at 60% and 70%.
  - The focus ring reaches 3:1 against the page, panel, raised and column in both modes.
  - Fills that carry text are identical in both modes.
- `theme.test.ts` (new):
  - The default is light.
  - A choice is saved and read back.
  - The mode lands on `<html>` with the matching `color-scheme`.
  - With storage blocked, the tab keeps the mode.
  - The language's fallback is untouched, and the language survives a mode change.
- `AppLayout.test.tsx`:
  - The Theme switch is one radio group with Light and Dark.
  - Arrow keys change the mode without a reload.
  - It reads Tema / Açık / Koyu in Turkish.
  - The toaster follows the mode.
- Dashboard chart tests: charts take the current mode's colours and redraw when it changes.
- The existing catalog check covers the new Turkish entries.

**End-to-end tests (Playwright)**

- `light-unchanged.spec.ts` (new): every screen and one dialog of each kind in light mode match the Phase 0 baselines, apart from the masked Theme switch area.
- `theme.spec.ts` (new):
  - Switching to dark turns the page, a panel, an open dialog and a chart's gridlines to their dark values.
  - After a reload, `<html>` is dark before the app script runs, so there's no flash.
  - A new page in the same browser opens dark.
  - Switching back brings light back.
  - The switch works with the keyboard alone.
- `keyboard.spec.ts`: the focus-ring check also runs in dark mode.
- `console.spec.ts`: the visit to every route and dialog also runs in dark mode with no console errors.
- `turkish.spec.ts`: the Theme switch reads Tema / Açık / Koyu.

**Beyond the tests**

- Screenshots of the dashboard and the pipeline in both modes in `docs/changes/dark-mode/`.
- The by-hand check: every screen in dark mode, in English and in Turkish, including dialogs, messages, empty and error states and the focus ring, recorded in `docs/STATUS.md`.
- `npm run check` passes locally, and CI is green.

## Review Focus

- **Light mode is unchanged.** Every new token's light value equals the colour it replaced, and `light-unchanged.spec.ts` passes on both platforms (win32 here, Linux on CI) with `maxDiffPixels: 0`.
- **No colour of its own.** No component, and no rule in `styles.css` outside its two token blocks, writes a colour that doesn't follow the mode (`tokens.test.ts`).
- **Fills that carry text stay the same in both modes** and use `midnight` / `white`, not `ink` / `panel` (`contrast.test.ts`).
- **Contrast in both modes:** text 4.5:1 on every surface it's shown on, the focus ring 3:1, and a hover state never weaker than its rest state.
- **No flash of light,** with storage working and with it blocked: `index.html`'s inline script and `theme.ts` read the same keys the same way (`theme.spec.ts`).
- **Theme and language share the tab fallback** without overwriting each other (`theme.test.ts`).
- **Charts redraw** with the mode through `useColors()`.
- **CI is green on the last commit,** not only `npm run check` here.
