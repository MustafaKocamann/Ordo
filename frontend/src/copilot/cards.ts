// What a change card says, built by Ordo from the call's arguments and the record as it is now,
// whatever the model wrote around the call.
import { t } from "../i18n";

/** One line of a card: a field, its value now (for a change) and the value it will have. A stage
 *  row holds stage keys, shown as badges. */
export type CardRow = { label: string; before?: string; after: string; stage?: boolean };

export type Card = { heading: string; rows: CardRow[] };

/** How a card shows one field of a form: its label and its value as the screens show it. */
export type FieldShown<F> = { key: keyof F & string; label: string; show: (form: F) => string };

/** The fields a change asks for whose value would really change, from now to after. */
export function changedRows<F>(fields: FieldShown<F>[], before: F, after: F): CardRow[] {
  return fields
    .filter((f) => f.show(before) !== f.show(after))
    .map((f) => ({ label: t(f.label), before: f.show(before), after: f.show(after) }));
}

/** The fields a new record will be saved with, leaving out the empty ones. */
export function savedRows<F>(fields: FieldShown<F>[], form: F): CardRow[] {
  return fields
    .map((f) => ({ label: t(f.label), after: f.show(form) }))
    .filter((row) => row.after !== "");
}

/** "Move this deal?": the deal's name, and its stage now and after, as badges. */
export function moveCard(dealName: string, from: string, to: string): Card {
  return {
    heading: t("Move this deal?"),
    rows: [
      { label: t("Deal"), after: dealName },
      { label: t("Stage"), before: from, after: to, stage: true },
    ],
  };
}
