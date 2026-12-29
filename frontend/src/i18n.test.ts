// Guards for the Turkish interface: the language choice, and that the catalog and the code agree.
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it, vi } from "vitest";
import cases from "../../shared/cases.json";
import en from "./locales/en.json";
import tr from "./locales/tr.json";
import { UNREACHABLE } from "./api";
import { applyLanguage, pickLanguage, readChoice, saveChoice, t } from "./i18n";

/** Files whose text isn't translated yet. Each task removes the files it converts. */
const NOT_YET: string[] = [];

/** Props whose value people read or hear. */
const TEXT_PROPS = new Set([
  "aria-label",
  "placeholder",
  "title",
  "label",
  "message",
  "description",
  "sub",
  "summary",
  "deletedMessage",
  "savedMessage",
  "backLabel",
  "noneLabel",
  "emptyText",
  "hint",
  "text",
]);
const ALLOWED = new Set(["Ordo", "English", "Türkçe", "npm run seed"]);

const SRC = join(__dirname);
const sourceFiles = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? sourceFiles(join(dir, e.name))
      : /\.tsx?$/.test(e.name) && !/\.test\.tsx?$|testing\.tsx$|test-setup\.ts$/.test(e.name)
        ? [join(dir, e.name)]
        : [],
  );
const files = sourceFiles(SRC).map((path) => ({
  name: relative(SRC, path).replaceAll("\\", "/"),
  ast: ts.createSourceFile(
    path,
    readFileSync(path, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    path.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  ),
}));

function walk(node: ts.Node, visit: (n: ts.Node) => void) {
  visit(node);
  node.forEachChild((c) => walk(c, visit));
}

const literal = (n: ts.Node | undefined) =>
  n && (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) ? n.text : null;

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
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory()
      ? pythonFiles(join(dir, e.name))
      : e.name.endsWith(".py")
        ? [join(dir, e.name)]
        : [],
  );
for (const path of pythonFiles(join(SRC, "..", "..", "backend", "ordo")))
  for (const m of readFileSync(path, "utf8").matchAll(/"([^"\\\n]+)"/g)) literals.add(m[1]);

const counted = (key: string) => key.startsWith("{{count}}");
const entries = (key: string) => (counted(key) ? [`${key}_one`, `${key}_other`] : [key]);
const trKeys = Object.keys(tr);
const caseMessages = new Set<string>(
  [
    ...cases.rules.map((r: { message: string | null }) => r.message),
    ...((cases as { server_messages?: string[] }).server_messages ?? []),
  ].filter((m): m is string => !!m),
);

afterEach(() => applyLanguage("en"));

describe("language choice", () => {
  it("picks the stored language, then the browser's, then English", () => {
    expect(pickLanguage("tr", ["en-US"])).toBe("tr");
    expect(pickLanguage(null, ["tr-TR", "en"])).toBe("tr");
    expect(pickLanguage("de", ["de-DE"])).toBe("en");
    expect(pickLanguage(null, [])).toBe("en");
  });

  it("keeps the choice across a reload in this tab when storage is blocked", () => {
    const blocked = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    try {
      saveChoice("tr");
      expect(readChoice()).toBe("tr");
      saveChoice("en");
      expect(readChoice()).toBe("en");
    } finally {
      vi.restoreAllMocks();
      window.name = "";
    }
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
    const missing = [...keys]
      .filter(counted)
      .flatMap(entries)
      .filter((k) => !(k in en));
    expect(missing).toEqual([]);
  });

  it("has no Turkish entries the code no longer uses", () => {
    const base = (k: string) => k.replace(/_(one|other|status)$/, "");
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
        if (ts.isCallExpression(n.parent) && n.parent.arguments.includes(n as ts.Expression))
          formMessages.add(text);
        if (ts.isPropertyAssignment(n.parent) && n.parent.name.getText() === "message")
          formMessages.add(text);
      });
    expect(formMessages.size).toBeGreaterThan(10);
    // The fallbacks api.ts uses when a response has no message of its own.
    for (const f of files.filter((f) => f.name === "api.ts"))
      walk(f.ast, (n) => {
        if (!ts.isNewExpression(n) || n.expression.getText() !== "ApiError") return;
        const arg = n.arguments?.[2];
        const each = (e: ts.Expression | undefined): void => {
          if (!e) return;
          if (ts.isBinaryExpression(e)) return (each(e.left), each(e.right));
          const text = literal(e);
          if (text !== null) formMessages.add(text);
        };
        each(arg);
      });
    const missing = [...caseMessages, ...formMessages, UNREACHABLE].filter((m) => !(m in tr));
    expect(missing).toEqual([]);
  });

  it("has every message interface.md's Empty states and Error states tables quote", () => {
    // The spec kept Profit and loss's coming-soon line after the page dropped it (its review's I2).
    // A checkout on Windows (core.autocrlf) has CRLF line ends, and the sections are found by `\n`.
    const spec = readFileSync(
      join(SRC, "..", "..", "docs", "specs", "interface.md"),
      "utf8",
    ).replace(/\r\n/g, "\n");
    const blank = (s: string) => s.replace(/\{\{\w+\}\}/g, "…");
    // The tables fill a placeholder with an example: a search for "smith", the Proposal stage.
    const example = (s: string) => s.replace(/"smith"/g, '"…"').replace(/\bProposal\b/g, "…");
    const known = new Set(trKeys.map((k) => blank(k.replace(/_(one|other|status)$/, ""))));
    const rows = spec
      .split(/^## /m)
      .filter((section) => /^(Empty|Error) states\n/.test(section))
      .flatMap((section) =>
        section
          .split("\n")
          .filter((l) => /^\| (?!---)/.test(l))
          .slice(1),
      );
    // A message is in double quotes, and may hold a quoted example word.
    const quoted = rows.flatMap((row) =>
      [...row.split("|")[2].matchAll(/"((?:[^"]|"\w+")*)"/g)].map((m) => m[1]),
    );
    expect(quoted.length).toBeGreaterThan(20);
    expect(quoted.filter((q) => !known.has(blank(example(q))))).toEqual([]);
  });

  it("has every file converted", () => expect(NOT_YET).toEqual([]));

  it("has no invisible control characters in the code, which an editor hides and retyping loses", () => {
    // Every file, tests included.
    const all = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
        e.isDirectory()
          ? all(join(dir, e.name))
          : /\.tsx?$/.test(e.name)
            ? [join(dir, e.name)]
            : [],
      );
    // Control characters below space, except tab, newline and carriage return.
    const isHidden = (ch: string) => ch < " " && !"\t\n\r".includes(ch);
    const found = all(SRC)
      .filter((path) => [...readFileSync(path, "utf8")].some(isHidden))
      .map((path) => relative(SRC, path));
    expect(found).toEqual([]);
  });

  it("leaves no English outside t() in converted files", () => {
    const found: string[] = [];
    const letters = (s: string) => /[A-Za-z]/.test(s) && !ALLOWED.has(s.trim());
    for (const f of files.filter((f) => f.name.endsWith(".tsx") && !NOT_YET.includes(f.name))) {
      walk(f.ast, (n) => {
        const where = () =>
          `${f.name}:${f.ast.getLineAndCharacterOfPosition(n.getStart()).line + 1}`;
        if (ts.isJsxText(n) && letters(n.text)) found.push(`${where()} text "${n.text.trim()}"`);
        // Text that can reach the screen from an expression: the expression itself, either branch of a
        // ternary, either side of ?? || &&, a template. Not a comparison like state === "done", and not
        // a t() key. Nested JSX is left to this same pass.
        const rendered = (e: ts.Expression, label: string): void => {
          if (ts.isParenthesizedExpression(e)) return rendered(e.expression, label);
          if (ts.isConditionalExpression(e))
            return (rendered(e.whenTrue, label), rendered(e.whenFalse, label));
          if (
            ts.isBinaryExpression(e) &&
            [
              ts.SyntaxKind.QuestionQuestionToken,
              ts.SyntaxKind.BarBarToken,
              ts.SyntaxKind.AmpersandAmpersandToken,
            ].includes(e.operatorToken.kind)
          )
            return (rendered(e.left, label), rendered(e.right, label));
          const text = literal(e);
          if (text !== null && letters(text)) found.push(`${where()} ${label}"${text}"`);
          // A form error's message is English from the schema: shown bare, it stays English.
          if (ts.isPropertyAccessExpression(e) && e.name.text === "message")
            found.push(`${where()} ${label}${e.getText()}`);
          if (
            ts.isTemplateExpression(e) &&
            [e.head, ...e.templateSpans.map((s) => s.literal)].some((p) => letters(p.text))
          )
            found.push(`${where()} ${label}\`…\``);
        };
        if (
          ts.isJsxExpression(n) &&
          n.expression &&
          (ts.isJsxElement(n.parent) || ts.isJsxFragment(n.parent))
        )
          rendered(n.expression, "");
        const attribute = (a: ts.JsxAttribute) => {
          const init = a.initializer;
          if (!TEXT_PROPS.has(a.name.getText()) || !init) return;
          if (ts.isStringLiteral(init) && letters(init.text))
            found.push(`${where()} ${a.name.getText()}="${init.text}"`);
          if (ts.isJsxExpression(init) && init.expression)
            rendered(init.expression, `${a.name.getText()}=`);
        };
        if (ts.isJsxAttribute(n)) attribute(n);
        if (
          ts.isCallExpression(n) &&
          /^toast(\.\w+)?$/.test(n.expression.getText()) &&
          n.arguments[0]
        )
          rendered(n.arguments[0], "toast ");
      });
    }
    expect(found).toEqual([]);
  });
});
