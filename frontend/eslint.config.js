import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist", "coverage"] },
  js.configs.recommended,
  tseslint.configs.recommended,
  reactHooks.configs.flat.recommended,
  jsxA11y.flatConfigs.recommended,
  {
    languageOptions: { globals: globals.browser },
    rules: {
      complexity: ["error", 15],
      // Only says where the React Compiler would skip a component; Ordo doesn't use the compiler.
      "react-hooks/incompatible-library": "off",
      // A failed reload leaves isError true with the data still there, so a screen that tests it
      // throws away what it shows. Twice it did: the record pages (26 Nov) and the books' (22 Dec 2026).
      "no-restricted-syntax": [
        "error",
        {
          selector: "MemberExpression[property.name='isError']",
          message:
            "A screen keeps what it shows when loading again fails (interface.md, Error states): test `data === undefined`, not `isError`.",
        },
        // A control disabled while it works drops its focus to the page in Chrome, and jsdom
        // doesn't show it: the import's Read the data and Import (27 Dec 2026), and the deal
        // page's stage select before it. A component's prop counts too, since it's passed on; a
        // select's placeholder option can't take focus, so it's left out.
        {
          selector: "JSXOpeningElement[name.name!='option'] > JSXAttribute[name.name='disabled']",
          message:
            "While a control works, use aria-disabled and ignore a press, so it keeps its focus (interface.md, Keyboard and focus). A control that's off before anyone presses it may keep `disabled`: say why in an eslint-disable-next-line comment.",
        },
      ],
      // setSearchParams starts from the last render's params, so a change made before the page
      // redraws dropped the one before it: the table's two quick sort clicks, then the Journal's
      // From and To (22 Dec 2026). Every change to the address goes through ui/address.ts.
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "react-router",
              importNames: ["useSearchParams"],
              message:
                "Change the address with useAddressParams from ui/address.ts (interface.md, Decisions).",
            },
          ],
        },
      ],
    },
    linterOptions: { reportUnusedDisableDirectives: "error" },
  },
  { files: ["src/ui/address.ts"], rules: { "no-restricted-imports": "off" } },
  prettier,
);
