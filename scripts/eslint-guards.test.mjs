// `npm run test:scripts`: Ordo's own ESLint guards in frontend/eslint.config.js refuse each way of
// writing what they guard, from the folder where it would be written, and leave the files they
// exempt alone. Three times a guard let through a spelling its probe hadn't tried: a `disabled` in
// a spread (busy controls' M1, 28 Dec 2026), then a relative path to the PDF files and a whole
// folder exempted for one file's sake (the tests-and-guards review's I1 and I2, 30 Dec 2026).
// A new guard, or a new spelling of one, gets its cases here. Still out of reach: a conditional
// spread, `{...(b && { disabled: true })}` (REVIEW.md, that review's open M3).
import assert from "node:assert/strict";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { ESLint } from "eslint";

const FRONTEND = fileURLToPath(new URL("../frontend/", import.meta.url));
const GUARDS = new Set(["no-restricted-syntax", "no-restricted-imports"]);
const eslint = new ESLint({ cwd: FRONTEND });

/** The guards' complaints about `code`, linted as if it were the file at `path` under frontend/. */
async function guarded(path, code) {
  const [result] = await eslint.lintText(code, { filePath: join(FRONTEND, path) });
  return result.messages.filter((m) => GUARDS.has(m.ruleId)).map((m) => m.ruleId);
}

const REFUSED = [
  ["a `disabled` attribute", "src/crm/Probe.tsx", "export const A = (b: boolean) => <button disabled={b}>x</button>;"],
  ["a `disabled` in a written-out spread", "src/crm/Probe.tsx", "export const A = (b: boolean) => <button {...{ disabled: b }}>x</button>;"],
  ["a query's isError", "src/crm/Probe.tsx", "export const a = (q: { isError: boolean }) => q.isError;"],
  ["useSearchParams by name", "src/crm/Probe.tsx", 'import { useSearchParams } from "react-router";\nexport { useSearchParams };'],
  ["useSearchParams through a namespace", "src/crm/Probe.tsx", 'import * as R from "react-router";\nexport const a = () => R.useSearchParams();'],
  ["the PDF library from a page", "src/billing/documents/Probe.tsx", 'import { pdf } from "@react-pdf/renderer";\nexport { pdf };'],
  ["the PDF render file by a relative path", "src/billing/documents/Probe.tsx", 'import { pdfBlob } from "../pdf/render";\nexport { pdfBlob };'],
  ["the PDF render file from src", "src/Probe.tsx", 'import { pdfBlob } from "./billing/pdf/render";\nexport { pdfBlob };'],
  ["the PDF fonts from a page", "src/billing/documents/Probe.tsx", 'import { FONT } from "../pdf/fonts";\nexport { FONT };'],
  ["render statically in PdfPreview", "src/billing/pdf/PdfPreview.tsx", 'import { pdfBlob } from "./render";\nexport { pdfBlob };'],
  ["the PDF library in PdfPreview", "src/billing/pdf/PdfPreview.tsx", 'import { pdf } from "@react-pdf/renderer";\nexport { pdf };'],
  // Each exemption keeps the other guard: a flat config's later block replaces a rule's options.
  ["useSearchParams in the PDF render file", "src/billing/pdf/render.tsx", 'import { useSearchParams } from "react-router";\nexport { useSearchParams };'],
  ["the PDF library in the address hook", "src/ui/address.ts", 'import { pdf } from "@react-pdf/renderer";\nexport { pdf };'],
];

const ALLOWED = [
  ["the library in the render file", "src/billing/pdf/render.tsx", 'import { pdf } from "@react-pdf/renderer";\nimport { DocumentPdf } from "./DocumentPdf";\nexport { pdf, DocumentPdf };'],
  ["the fonts in the document", "src/billing/pdf/DocumentPdf.tsx", 'import { FONT } from "./fonts";\nexport { FONT };'],
  ["render in its own test", "src/billing/pdf/render.test.tsx", 'import { pdfBlob } from "./render";\nexport { pdfBlob };'],
  ["render by import() in PdfPreview", "src/billing/pdf/PdfPreview.tsx", 'export const make = async () => (await import("./render")).pdfBlob;'],
  ["useSearchParams in the address hook", "src/ui/address.ts", 'import { useSearchParams } from "react-router";\nexport { useSearchParams };'],
  ["an option's `disabled`", "src/crm/Probe.tsx", "export const A = () => <option disabled>x</option>;"],
];

describe("the ESLint guards", () => {
  for (const [what, path, code] of REFUSED)
    it(`refuse ${what} (${path})`, async () => {
      assert.notDeepEqual(await guarded(path, code), [], `${what} in ${path} got past the guards`);
    });

  for (const [what, path, code] of ALLOWED)
    it(`allow ${what} (${path})`, async () => {
      assert.deepEqual(await guarded(path, code), [], `${what} in ${path} was refused`);
    });
});
