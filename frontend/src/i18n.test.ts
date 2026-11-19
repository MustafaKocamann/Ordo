// Guards for the Turkish interface: the language choice, and that the catalog and the code agree.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it } from "vitest";
import cases from "../../shared/cases.json";
import en from "./locales/en.json";
import tr from "./locales/tr.json";
import { UNREACHABLE } from "./api";
import { applyLanguage, pickLanguage, t } from "./i18n";

/** Files whose text isn't translated yet. Each task removes the files it converts. */
const NOT_YET = [
  "crm/dashboard/DashboardPage.tsx",
  "crm/dashboard/charts.tsx",
  "crm/pipeline/PipelinePage.tsx",
];

/** Props whose value people read or hear. */
const TEXT_PROPS = new Set(["aria-label", "placeholder", "title", "label", "message", "description", "sub", "summary", "deletedMessage", "savedMessage", "backLabel", "noneLabel", "emptyText", "hint"]);
const ALLOWED = new Set(["Ordo", "English", "Türkçe", "npm run seed"]);

const SRC = join(__dirname);
const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sourceFiles(join(dir, e.name)) : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$|testing\.tsx$|test-setup\.ts$/.test(e.name) ? [join(dir, e.name)] : [],
  );
const files = sourceFiles(SRC).map((path) => ({
  name: relative(SRC, path).replaceAll("\\", "/"),
  ast: ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS),
}));

function walk(node: ts.Node, visit: (n: ts.Node) => void) {
  visit(node);
  node.forEachChild((c) => walk(c, visit));
}

const literal = (n: ts.Node | undefined) => (n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : null);

/** Every key the code passes to t() as a literal. */
const keys = new Set<string>();
/** Every string literal in the code: a catalog entry is in use if its English text appears somewhere. */
const literals = new Set<string>();
for (const f of files)
  walk(f.ast, (n) => {
    const text = literal(n);
    if (text !== null) literals.add(text);
    if (ts.isCallExpression(n) && n.expression.getText() === "t") {
      const key = literal(n.arguments[0]);
      if (key !== null) keys.add(key);
    }
  });

/** Text the server sends that the frontend shows, like stage names, also counts as in use. */
const pythonFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? pythonFiles(join(dir, e.name)) : e.name.endsWith(".py") ? [join(dir, e.name)] : []));
for (const path of pythonFiles(join(SRC, "..", "..", "backend", "ordo")))
  for (const m of readFileSync(path, "utf8").matchAll(/"([^"\\\n]+)"/g)) literals.add(m[1]);

const counted = (key: string) => key.startsWith("{{count}}");
const entries = (key: string) => (counted(key) ? [`${key}_one`, `${key}_other`] : [key]);
const trKeys = Object.keys(tr);
const caseMessages = new Set<string>(
  [...cases.rules.map((r: { message: string | null }) => r.message), ...((cases as { server_messages?: string[] }).server_messages ?? [])].filter(
    (m): m is string => !!m,
  ),
);

afterEach(() => applyLanguage("en"));

describe("language choice", () => {
  it("picks the stored language, then the browser's, then English", () => {
    expect(pickLanguage("tr", ["en-US"])).toBe("tr");
    expect(pickLanguage(null, ["tr-TR", "en"])).toBe("tr");
    expect(pickLanguage("de", ["de-DE"])).toBe("en");
    expect(pickLanguage(null, [])).toBe("en");
  });

  it("switches t() and the page's lang attribute", () => {
    applyLanguage("tr");
    expect(document.documentElement.lang).toBe("tr");
    expect(t("Dashboard")).toBe("Panel");
    applyLanguage("en");
    expect(document.documentElement.lang).toBe("en");
    expect(t("Dashboard")).toBe("Dashboard");
  });
});

describe("Turkish catalog", () => {
  it("has Turkish for every key the code asks for", () => {
    const missing = [...keys].flatMap(entries).filter((k) => !(k in tr));
    expect(missing).toEqual([]);
  });

  it("has English count forms for every counted key", () => {
    const missing = [...keys].filter(counted).flatMap(entries).filter((k) => !(k in en));
    expect(missing).toEqual([]);
  });

  it("has no Turkish entries the code no longer uses", () => {
    const base = (k: string) => k.replace(/_(one|other)$/, "");
    const unused = trKeys.filter((k) => !literals.has(base(k)) && !caseMessages.has(base(k)));
    expect(unused).toEqual([]);
  });

  it("has Turkish for every message the server and the forms can send", () => {
    // Form schemas (crm/*/api.ts) give their messages as literal arguments or `message:` properties.
    const formMessages = new Set<string>();
    for (const f of files.filter((f) => /^crm\/[^/]+\/api\.ts$/.test(f.name)))
      walk(f.ast, (n) => {
        const text = literal(n);
        if (text === null || !/^[A-Z][a-z]*( |$)/.test(text) || !text.includes(" ")) return;
        if (ts.isCallExpression(n.parent) && n.parent.arguments.includes(n as ts.Expression)) formMessages.add(text);
        if (ts.isPropertyAssignment(n.parent) && n.parent.name.getText() === "message") formMessages.add(text);
      });
    expect(formMessages.size).toBeGreaterThan(10);
    const missing = [...caseMessages, ...formMessages, UNREACHABLE].filter((m) => !(m in tr));
    expect(missing).toEqual([]);
  });

  it("leaves no English outside t() in converted files", () => {
    const found: string[] = [];
    const letters = (s: string) => /[A-Za-z]/.test(s) && !ALLOWED.has(s.trim());
    for (const f of files.filter((f) => f.name.endsWith(".tsx") && !NOT_YET.includes(f.name))) {
      walk(f.ast, (n) => {
        const where = () => `${f.name}:${f.ast.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
        if (ts.isJsxText(n) && letters(n.text)) found.push(`${where()} text "${n.text.trim()}"`);
        if (ts.isJsxExpression(n) && n.expression && ts.isJsxElement(n.parent ?? n)) {
          const e = n.expression;
          if (literal(e) !== null && letters(literal(e)!)) found.push(`${where()} {"${literal(e)}"}`);
          if (ts.isTemplateExpression(e) && [e.head, ...e.templateSpans.map((s) => s.literal)].some((p) => letters(p.text))) found.push(`${where()} {\`…\`}`);
        }
        if (ts.isJsxAttribute(n) && TEXT_PROPS.has(n.name.getText()) && n.initializer) {
          const init = n.initializer;
          if (ts.isStringLiteral(init) && letters(init.text)) found.push(`${where()} ${n.name.getText()}="${init.text}"`);
          // Anywhere inside the expression (a ternary, a template), text that isn't the key of a t() call.
          // JSX nested inside is left to the main pass, which checks its own text and props.
          const visit = (e: ts.Node) => {
            if (ts.isJsxElement(e) || ts.isJsxSelfClosingElement(e) || ts.isJsxFragment(e)) return;
            const insideT = ts.isCallExpression(e.parent) && e.parent.expression.getText() === "t";
            const text = literal(e);
            if (text !== null && letters(text) && !insideT) found.push(`${where()} ${n.name.getText()}={"${text}"}`);
            if (ts.isTemplateExpression(e) && !insideT && [e.head, ...e.templateSpans.map((s) => s.literal)].some((p) => letters(p.text)))
              found.push(`${where()} ${n.name.getText()}={\`…\`}`);
            e.forEachChild(visit);
          };
          if (ts.isJsxExpression(init) && init.expression) visit(init.expression);
        }
      });
    }
    expect(found).toEqual([]);
  });
});
