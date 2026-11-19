import { afterEach, describe, expect, it } from "vitest";
import { applyLanguage } from "../../i18n";
import { contactDeleteText } from "../contacts/api";
import { organizationDeleteText } from "../organizations/api";
import { dealDeleteText } from "./api";

const deal = (activities: number, on: number, only: number) => ({ activities, activities_on_contacts: on, activities_dashboard_only: only });

describe("delete texts", () => {
  afterEach(() => applyLanguage("en"));

  it("read exactly as before in English", () => {
    expect(dealDeleteText("Big order", deal(1, 1, 0))).toEqual({ title: "Delete Big order?", body: "1 activity will be kept on their contacts. This can't be undone." });
    expect(dealDeleteText("Big order", deal(3, 0, 3)).body).toBe(
      "3 activities will be kept, and will only show on the dashboard, labelled Deleted deal. This can't be undone.",
    );
    expect(dealDeleteText("Big order", deal(3, 1, 2)).body).toBe(
      "3 activities will be kept: 1 stay on their contacts, and 2 will only show on the dashboard, labelled Deleted deal. This can't be undone.",
    );
    expect(contactDeleteText("Ann", { deals: 1, activities: 2, activities_on_deals: 2, activities_dashboard_only: 0 }).body).toBe(
      "1 deal will be kept with no main contact. 2 activities will be kept on their deals. This can't be undone.",
    );
    expect(organizationDeleteText("Alpha", { contacts: 2, deals: 1 }).body).toBe("Its 2 contacts and 1 deal will be kept, without an organization. This can't be undone.");
    expect(organizationDeleteText("Alpha", { contacts: 1, deals: 0 }).body).toBe("Its 1 contact will be kept, without an organization. This can't be undone.");
    expect(organizationDeleteText("Alpha", { contacts: 0, deals: 0 }).body).toBe("This can't be undone.");
  });

  it("read in Turkish with nothing left untranslated", () => {
    applyLanguage("tr");
    const texts = [
      dealDeleteText("Big order", deal(1, 1, 0)),
      dealDeleteText("Big order", deal(3, 0, 3)),
      dealDeleteText("Big order", deal(3, 1, 2)),
      contactDeleteText("Ann", { deals: 3, activities: 1, activities_on_deals: 1, activities_dashboard_only: 0 }),
      organizationDeleteText("Alpha", { contacts: 2, deals: 1 }),
    ];
    for (const { title, body } of texts) {
      expect(`${title} ${body}`).not.toMatch(/\{\{|activit|will be|undone|Delete /);
    }
    expect(texts[0]).toEqual({ title: "Big order silinsin mi?", body: "1 etkinlik kişilerinde kalacak. Bu işlem geri alınamaz." });
    expect(texts[3].body).toBe("3 fırsat ana kişisiz kalacak. 1 etkinlik fırsatlarında kalacak. Bu işlem geri alınamaz.");
    expect(texts[4].body).toBe("Bağlı 2 kişi ve 1 fırsat kuruluşsuz kalacak. Bu işlem geri alınamaz.");
  });
});
