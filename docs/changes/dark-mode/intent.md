# Intent: dark mode

## Problem

Ordo only has a light mode, and some people prefer a dark screen.

## Proposed outcome

A dark mode with a toggle on every page, across every section.

The toggle is a **Light / Dark** switch at the foot of the sidebar, next to **Language / Dil**, and works the same way: one tab stop, arrow keys to change, translated into Turkish. Unlike the language switch, it changes the mode at once, without a reload.

## Constraints

- Light mode stays the default, and the app remembers the choice.
- Light mode looks exactly as it does today, apart from the toggle.
- Colors stay in one place, as tokens, with no scattered overrides.
- Text in dark mode meets the same contrast rules as spec.md.
- Charts, dialogs and messages follow the mode too.
- No new dependencies unless the plan makes the case for one.

## Not in this change

- Following the device's own dark mode setting.
- A layout for phones.

## Success Criteria

1. `npm run check` passes.
2. A new end-to-end test proves that the toggle works and is remembered after a reload.
3. Screenshots of the dashboard and the pipeline in both modes are saved in `docs/changes/dark-mode`.
4. Light mode is proven unchanged: before the work starts, light-mode screenshots of every screen are saved, and a test compares every screen against them after the change, apart from the toggle. It uses Playwright's own screenshot comparison, so it adds no dependency.
5. Every screen is checked by hand in dark mode, in English and in Turkish, including dialogs, messages, empty and error states, and the keyboard focus ring. The check is recorded in `docs/STATUS.md`, with the date and anything found.
