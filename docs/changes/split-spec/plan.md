# Split the spec: plan

**Intent:** [intent.md](intent.md). Documents only; no code changes.

## Steps

1. Slice `docs/spec.md` by line ranges with a script, so every line of content moves over unchanged, and check that each content line lands in exactly one file. The only lines not carried are headings, blank lines, the old contents list, the old intro, and table header rows repeated per file.
2. Area files, in `docs/specs/`:

   | File | From the old spec |
   | --- | --- |
   | `architecture.md` | Architecture (repo layout, libraries, running it, data storage); API intro, `/api/health`, the wire format and errors; decision "Node and uv" |
   | `records.md` | Data model intro and indexes; Linking and consistency; Deleting; Data rules; decision "Same-organization rules" |
   | `organizations.md`, `contacts.md` | Each one's table, endpoints, list columns (and the status filter), record page and form fields |
   | `deals.md` | The `deals` table; Stages; Changing a deal's stage; Money and rounding; Late deals; Next steps and quiet deals; `/api/stages` and the deal endpoints; list columns, record page, form; decisions "Won and Lost get today's close date", "Stage history is stored", "$100 billion" |
   | `pipeline.md` | Frontend: Pipeline; Pipeline order; the move endpoint; decision "Won and Lost columns" |
   | `activities.md` | The `activities` table; Follow-ups; Timeline; endpoints; form fields; decision "When it happened" |
   | `dashboard.md` | Frontend: Dashboard; its endpoint |
   | `interface.md` | Layout and navigation; Tables; Record pages and Forms (the shared parts); Empty states; Error states; Keyboard and focus; Browser console; decision "Refresh and closing the tab" |
   | `visual-design.md` | Visual design; decisions "Stage colours", "Dark mode colours", "Dark mode is chosen" |
   | `languages.md` | Languages with the glossary; decision "Languages" |
   | `sample-data.md`, `testing.md` | Those sections |

3. Retarget links that now cross files, and `TECH_STACK.md` from `specs/`.
4. Write the summary `docs/spec.md`: the old top sections, unchanged apart from links, plus the index.
5. Update `AGENTS.md`, `docs/REVIEW.md`, `.claude/agents/reviewer.md`, `.claude/agents/ui-check.md`, `docs/CODE_STANDARDS.md` and `docs/STATUS.md`.
6. `npm run check:quick` and `npm run secrets` (no code changed, so the tests aren't affected).

## Review Focus

1. **Nothing lost or reworded.** Compare `git show main:docs/spec.md` with `docs/spec.md` plus `docs/specs/*.md`, ignoring headings and blank lines: the only differences should be the new intros, index, Decisions lead-ins, repeated table headers and retargeted links.
2. **Every link resolves**, including anchors across files (`records.md#deleting`, `deals.md#money-and-rounding`, `../spec.md#quality-bar`, `interface.md#keyboard-and-focus`, `activities.md#follow-ups`).
3. **Each decision sits in the file it shapes**, and nothing is in two files.
4. **AGENTS.md and REVIEW.md** tell an agent to read the summary and only the touched area files, and make keeping those files current part of every change and every review.
