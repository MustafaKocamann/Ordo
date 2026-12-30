import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import jsxA11y from "eslint-plugin-jsx-a11y";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

const DISABLED =
  "While a control works, use aria-disabled and ignore a press, so it keeps its focus (interface.md, Keyboard and focus). A control that's off before anyone presses it may keep `disabled`: say why in an eslint-disable-next-line comment.";

// setSearchParams starts from the last render's params, so a change made before the page
// redraws dropped the one before it: the table's two quick sort clicks, then the Journal's
// From and To (22 Dec 2026). Every change to the address goes through ui/address.ts. The
// named import is refused, and so is `import * as R`, which ESLint counts as importing every name.
const ADDRESS = {
  name: "react-router",
  importNames: ["useSearchParams"],
  message: "Change the address with useAddressParams from ui/address.ts (interface.md, Decisions).",
};

const PDF_MESSAGE =
  "The PDF library loads only when a quote or invoice opens: reach it through PdfPreview's import() (billing.md, Decisions).";

// The PDF library is big, so it loads only when a quote or invoice opens: PdfPreview reaches
// billing/pdf/render by import(), which this rule doesn't see, and nothing else imports it.
const PDF_FILES = {
  // Matched against the import as written, so a relative path ("../pdf/render") counts too.
  regex: "^@react-pdf/|(^|/)pdf/(render|DocumentPdf|fonts)$",
  message: PDF_MESSAGE,
};

// Inside billing/pdf, PdfPreview reaches them as siblings: only render, the document and the
// fonts, and their tests, may import them or the library statically.
const PDF_SIBLINGS = { regex: "^\\./(render|DocumentPdf|fonts)$", message: PDF_MESSAGE };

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
          message: DISABLED,
        },
        // A spread of a written-out object hides the attribute from the rule above. A spread of a
        // variable ({...rest}) can't be read here, so the review checks those.
        {
          selector:
            "JSXOpeningElement[name.name!='option'] > JSXSpreadAttribute > ObjectExpression > Property[key.name='disabled']",
          message: DISABLED,
        },
      ],
      "no-restricted-imports": ["error", { paths: [ADDRESS], patterns: [PDF_FILES] }],
    },
    linterOptions: { reportUnusedDisableDirectives: "error" },
  },
  // A flat config's later block replaces a rule's options, so each exception keeps the other guard.
  {
    files: ["src/ui/address.ts"],
    rules: { "no-restricted-imports": ["error", { patterns: [PDF_FILES] }] },
  },
  {
    files: ["src/billing/pdf/**"],
    rules: {
      "no-restricted-imports": ["error", { paths: [ADDRESS], patterns: [PDF_FILES, PDF_SIBLINGS] }],
    },
  },
  {
    files: [
      "src/billing/pdf/render.tsx",
      "src/billing/pdf/DocumentPdf.tsx",
      "src/billing/pdf/fonts.ts",
      "src/billing/pdf/render.test.tsx",
    ],
    rules: { "no-restricted-imports": ["error", { paths: [ADDRESS] }] },
  },
  prettier,
);
