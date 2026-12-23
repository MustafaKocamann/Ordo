// Every area's Zod schema must give the same verdict and message as the backend for each
// rule in shared/cases.json, and expectedCents() must match every rounding case.
import { describe, expect, it } from "vitest";
import type { ZodType } from "zod";
import cases from "../../../shared/cases.json";
import { setToday } from "../format";
import { activitySchema } from "./activities/api";
import { contactSchema } from "./contacts/api";
import { dealSchema, expectedCents } from "./deals/api";
import { organizationSchema } from "./organizations/api";
import { productSchema } from "./products/api";
import { billSchema, CATEGORIES } from "../billing/bills/api";
import { INVOICES } from "../billing/invoices/kind";
import { QUOTES } from "../billing/quotes/kind";
import { companySchema, memberSchema } from "../company/api";

setToday("2026-11-18");

const SCHEMAS: Record<string, ZodType> = {
  organization: organizationSchema,
  contact: contactSchema,
  deal: dealSchema,
  product: productSchema,
  activity: activitySchema,
  quote: QUOTES.schema,
  invoice: INVOICES.schema,
  bill: billSchema,
  company: companySchema,
  member: memberSchema,
};

const LINKS: Record<string, unknown> = { $org: 1, $deal: 1 };

type Case = { schema: string; field: string; form?: unknown; message: string | null };

function messageFor(
  schema: ZodType,
  values: Record<string, unknown>,
  field: string,
): string | null {
  const result = schema.safeParse(values);
  if (result.success) return null;
  return result.error.issues.find((i) => i.path[0] === field)?.message ?? null;
}

describe.each(Object.keys(SCHEMAS))("%s schema", (name) => {
  const rules = (cases.rules as Case[]).filter((c) => c.schema === name && "form" in c);
  const base = Object.fromEntries(
    Object.entries(
      (cases.bases as Record<string, { form: Record<string, unknown> }>)[name].form,
    ).map(([k, v]) => [k, typeof v === "string" && v in LINKS ? LINKS[v] : v]),
  );

  it("accepts the valid base record", () => {
    expect(SCHEMAS[name].safeParse(base).success).toBe(true);
  });

  it.each(rules.map((r) => [`${r.field} = ${JSON.stringify(r.form)}`, r] as const))(
    "%s",
    (_, rule) => {
      expect(messageFor(SCHEMAS[name], { ...base, [rule.field]: rule.form }, rule.field)).toBe(
        rule.message,
      );
    },
  );
});

describe("expectedCents", () => {
  it.each(cases.rounding.map((c) => [c.why, c] as const))("%s", (_, c) => {
    expect(expectedCents(c.value_cents, c.probability)).toBe(c.expected_cents);
  });
});

describe("bill categories", () => {
  it("are the shared ones, in their order", () => {
    expect([...CATEGORIES]).toEqual(cases.bill_categories.map((c) => c.key));
  });
});
