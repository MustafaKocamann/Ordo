import { t } from "../../i18n";
import { documentSchema } from "../documents/api";
import type { DocumentKind } from "../documents/kind";

export const INVOICES: DocumentKind = {
  what: "invoice",
  plural: "invoices",
  prefix: "INV",
  closingField: "due_date",
  schema: documentSchema({
    missing: "Choose a due date",
    before: "Choose a due date on or after the invoice's date",
  }),
  words: () => ({
    title: t("Invoice"),
    newTitle: t("New invoice"),
    list: t("Invoices"),
    backToList: t("Back to invoices"),
    closingLabel: t("Due date"),
    recipientLabel: t("Bill to"),
    save: t("Save invoice"),
    saved: t("Invoice saved"),
    deleted: t("Invoice deleted"),
    newButton: t("New invoice"),
    fileName: "invoice",
  }),
  actions: (status) => {
    if (status === "draft")
      return [{ key: "send", label: t("Mark as sent"), done: t("Invoice marked as sent") }];
    if (status === "sent" || status === "overdue")
      return [{ key: "pay", label: t("Mark as paid"), done: t("Invoice marked as paid") }];
    if (status === "paid")
      return [{ key: "unpay", label: t("Mark as unpaid"), done: t("Invoice marked as unpaid") }];
    return [];
  },
  filters: () => [
    { value: "all", label: t("All"), statuses: null },
    { value: "draft", label: t("Draft"), statuses: ["draft"] },
    { value: "unpaid", label: t("Unpaid"), statuses: ["sent", "overdue"] },
    { value: "overdue", label: t("Overdue"), statuses: ["overdue"] },
    { value: "paid", label: t("Paid"), statuses: ["paid"] },
  ],
};
