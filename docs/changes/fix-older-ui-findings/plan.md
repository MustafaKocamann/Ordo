# The older findings of the `ui-check` walk: Plan

**Goal:** Close the intent's two findings, each with a test shown to fail first.

**Spec:** [intent.md](intent.md).

## Global Constraints

- Every new test is shown to fail before it passes, with its fix taken out by hand (then put back).
- No test is skipped, removed or weakened; no time limit is raised; no new dependency.

## Tasks

1. **Dates.** `JournalPage.tsx`: the search's `useSettledSearch` becomes `useSettledText` and holds From and To too; each field's `min` or `max` is the other's text as typed. Tests: `journal.test.tsx` (the field shows what was typed before the address has drawn; a link or Back changes it) and `journal.spec.ts` (keys typed into a real date field).
2. **Save.** `FormDialog.tsx`: a mouse down on Save, Cancel and the close button is cancelled, so the field isn't blurred. Tests: `FormDialog.test.tsx` (the press is cancelled and focus stays) and `forms.spec.ts` (the first press of Save on an untouched New deal form shows all four messages).
3. **Docs.** `accounting.md`, `interface.md`, `testing.md`, STATUS, REVIEW.

## Review Focus

1. **Typing in a date field.** Every part typed keeps its place in both fields, in either order of month and day; Tab from From to To within 150 ms of the last key doesn't restart To's parts (the `min` and `max` come from the typed text).
2. **The address and the fields.** A link or Back to another range changes both fields; the field's own write coming back isn't taken for a change from outside; clearing a field removes its filter; a To before the From still says so and asks for nothing.
3. **A press that is cancelled.** Keyboard Enter and Space on Save, Cancel and Close are unchanged; a mouse press on Save still submits once, shows every message, and moves focus to the first invalid field; Cancel and Close on a dirty form still ask first.
4. **What is left.** Any control in a dialog that still blurs a field on a mouse press (the footer is covered; the fields' own controls aren't in scope).
