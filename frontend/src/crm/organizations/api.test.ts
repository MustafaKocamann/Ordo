import { afterEach, describe, expect, it } from "vitest";
import { applyLanguage } from "../../i18n";
import { sortIndustries, sortOrganization, type Organization } from "./api";

afterEach(() => applyLanguage("en"));

const org = (names: string[]): Organization => ({
  id: 1,
  name: "Acme",
  website: null,
  industry: null,
  notes: null,
  created_at: "2026-11-02T10:00:00",
  created_by_name: null,
  contacts: names.map((name, i) => ({ id: i + 1, name, job_title: null, status: "lead" })),
  deals: [],
});

describe("lists the server sends in SQLite's order", () => {
  it("puts an organization's contacts in the Turkish alphabet in Turkish", () => {
    applyLanguage("tr");
    // SQLite's order puts Ç, Ö and Ş after Z.
    expect(
      sortOrganization(org(["Ahmet", "Zeynep", "Çağla", "Şule"])).contacts.map((c) => c.name),
    ).toEqual(["Ahmet", "Çağla", "Şule", "Zeynep"]);
  });

  it("puts industry suggestions in the alphabet's order", () => {
    applyLanguage("tr");
    expect(sortIndustries(["Yazılım", "Gıda", "Çelik", "Ölçüm"])).toEqual([
      "Çelik",
      "Gıda",
      "Ölçüm",
      "Yazılım",
    ]);
  });
});
