# Plan: quality gates

## Steps

1. **Tools.** Frontend dev packages: `eslint` 9 (jsx-a11y doesn't support 10 yet), `@eslint/js`, `typescript-eslint`, `eslint-plugin-react-hooks` 7, `eslint-plugin-jsx-a11y`, `eslint-config-prettier`, `globals`, `prettier`, `@vitest/coverage-v8` 3 (matches Vitest 3). Backend dev group: `ruff`, `ty`, `pytest-cov`. gitleaks is a separate program, installed once like uv.
2. **Config.**
   - `frontend/eslint.config.js`: the recommended sets, `complexity: 15`, unused disable comments are errors. `react-hooks/incompatible-library` is off: it only says where the React Compiler would skip, and Ordo doesn't use the compiler.
   - `frontend/.prettierrc.json`: width 100 (the code's existing width), line endings left as git checks them out.
   - `pyproject.toml`: ruff at width 100 with its default rules plus C901 at 15; ty on Python 3.13; coverage of `backend/ordo` must reach 80%.
   - `frontend/vite.config.ts`: V8 coverage of `src/`, 80% for lines, statements, functions and branches. `main.tsx` (fonts, styles and mounting) is left out.
   - `.gitleaks.toml`: the default rules; the directory scan skips installed packages, build and test output, and the local database.
3. **Scripts.** `npm run lint`, `typecheck`, `secrets`, `format`, and `check` (all of them, then `npm test`). `npm test` measures coverage.
4. **Fix what the tools found.**
   - Format every file.
   - React Hooks: no ref writes during render (opener and latest-columns refs move into layout effects); state synced from props during render instead of in an effect (follow-up checkbox, form dialog's error reset); the navigation blocker's dialog is derived, and Keep editing or Esc resets the blocker; the drop-click guard uses a timer, not `Date.now()` during render.
   - Accessibility: a pipeline card's `li` stays a list item and a `div` inside it is the button that's dragged and opened. The combobox option keeps its click without a key handler, because the input handles the keys through `aria-activedescendant`; that one line says so.
   - Complexity: `DashboardPage` (key figures), `DealPage` (details list) and `seed.build` (one function per step, with identical output) are split; the i18n test's attribute check moves into its own function.
   - ruff: `pairwise`, import order, a thread test that re-raises its threads' errors. Pydantic validators keep `ValueError` (a `TypeError` would become a 500), with a comment.
   - ty: typed stages, month and stage totals; `RETURNING` for new ids; `validated()` for fields a model already required.
5. **Coverage.** The route table moves to `routes.tsx` so tests can render the whole app in memory. `crm/testing.tsx` gains a fake backend (`fakeServer`) and `renderApp`. New tests for every screen: dashboard, pipeline, deals, contacts, organizations, the layout and error states.
6. **Docs.** spec (Testing, and the code checks), TECH_STACK, AGENTS, CODE_STANDARDS, REVIEW, STATUS.

## Review Focus

- The React Hooks fixes keep behaviour: focus returns to the opener after a dialog, the unsaved-changes guard on navigation (Keep editing, Discard, Esc), the click after a drop is ignored, the follow-up box follows the server.
- The pipeline card's new `div`: drag, Enter to open, keyboard moves and the focus ring, all still covered by the e2e tests.
- `seed.build` produces exactly the same data as before (checked by comparing a full dump for 18 Nov 2026).
- No rule is switched off to make a problem go away. The three exceptions (`incompatible-library`, one combobox line, two `ValueError` lines) each say why.
- The new unit tests test behaviour through the screen, not internals.
