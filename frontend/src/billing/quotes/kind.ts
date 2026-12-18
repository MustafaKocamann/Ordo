import { t } from "../../i18n";
import { documentSchema } from "../documents/api";
import type { DocumentKind, StatusAction } from "../documents/kind";

const decline = (): StatusAction => ({
  key: "decline",
  label: t("Decline"),
  done: t("Quote declined"),
});

export const QUOTES: DocumentKind = {
  what: "quote",
  plural: "quotes",
  prefix: "Q",
  closingField: "expiry_date",
  schema: documentSchema({
    missing: "Choose a date",
    before: "Choose a date on or after the quote's date",
  }),
  words: () => ({
    title: t("Quote"),
    newTitle: t("New quote"),
    list: t("Quotes"),
    backToList: t("Back to quotes"),
    closingLabel: t("Valid until"),
    recipientLabel: t("For"),
    save: t("Save quote"),
    saved: t("Quote saved"),
    deleted: t("Quote deleted"),
    newButton: t("New quote"),
    fileName: "quote",
  }),
  actions: (status) => {
    if (status === "draft")
      return [
        decline(),
        { key: "send", label: t("Mark as sent"), done: t("Quote marked as sent") },
      ];
    if (status === "sent" || status === "expired")
      return [
        decline(),
        { key: "accept", label: t("Mark as accepted"), done: t("Quote marked as accepted") },
      ];
    if (status === "accepted")
      return [
        {
          key: "invoice",
          label: t("Create invoice"),
          done: t("Invoice created"),
          opens: "/invoices",
        },
      ];
    return [];
  },
  filters: () => [
    { value: "all", label: t("All"), statuses: null },
    { value: "draft", label: t("Draft"), statuses: ["draft"] },
    { value: "sent", label: t("Sent"), statuses: ["sent"] },
    { value: "expired", label: t("Expired"), statuses: ["expired"] },
    { value: "accepted", label: t("Accepted"), statuses: ["accepted"] },
    { value: "declined", label: t("Declined"), statuses: ["declined"] },
  ],
};
