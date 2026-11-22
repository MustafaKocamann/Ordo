# Split the spec by product area

## Problem

`docs/spec.md` has grown past 800 lines. Every change reads all of it, although most changes touch two or three parts of the product. Reading everything costs an agent's context and time, and it makes it easy to miss the part that matters.

## Outcome

- `docs/spec.md` stays at the same path as a short summary of the whole product: the problem, what Ordo is, who uses it, its constraints, what's not in it yet, the quality bar, and an index of the area files.
- The detail moves into one file per area in `docs/specs/`, such as `docs/specs/deals.md`. Each area file ends with the decisions that shape it.
- What the spec says doesn't change, only where it lives. The only new text is the headings, a line at the top of each file, the index, and links that now point across files.
- `AGENTS.md` says: read `docs/spec.md` first, then only the area files the current change touches, and keep the files a change affects up to date in the same change.
- `docs/REVIEW.md`'s spec checks cover the area files.
- Documents that named spec sections that have moved (the two subagents' instructions and `docs/CODE_STANDARDS.md`) point at the area files.

## Left out

- Any code change. Code comments that name a spec section, such as `(spec: Decisions)` in `ui/badges.tsx`, stay as they are; the sections they name still exist under the same names in the area files.
- Rewording or correcting the spec.
- Older change folders and past review log entries, which are history.
- `docs/changes/multi-user/plan.md`, which is on another branch. Its Task 12 updates `docs/spec.md`; after this change merges, it updates the area files the change touches instead.
