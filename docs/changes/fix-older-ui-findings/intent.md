# The older findings of the `ui-check` walk: Intent

`ui-check` walked the app for `fix/huge-ids-and-query-focus` (31 Dec 2026) and found two things older than that branch. The person asked for both to be fixed (2 Jan 2027).

## What's wrong

1. **The Journal's From and To date fields can't be typed into.** Each part Chrome reports (a 1 in the month, then the 2) is written to the address at once, and the field, put back to what the address last drew, starts its parts over: typing 12 in the month gives 02, and a whole date typed in one go ends in the year 0002. Aged balances' Day field keeps what is typed, as the Journal's search box does.
2. **The first press of Save on an untouched form shows only the focused field's message.** A form dialog opens with focus in its first field. Pressing Save with the mouse takes the focus (mouse down), the field's message appears on its blur, the footer moves down by the message and its count, and the mouse comes up over nothing: no click, no submit. A second press shows every message. The same happens to Cancel and the close button.

## Outcome

- A date typed into From or To stays as typed, part by part, and reaches the address once typing pauses, as the search does; a link or Back still changes the fields.
- A mouse press on Save, Cancel or the close button leaves the focus where it is, so the first press submits (every message at once, focus on the first invalid field) or closes.

## Left out

- The Journal's other dates, or any other form, beyond what these two causes reach: every form dialog uses `FormDialog`, so the second fix covers all of them.
- Reserving room for a field's message (a design change to every form).

Area files: `accounting.md` (Journal filters), `interface.md` (Forms), `testing.md`.
