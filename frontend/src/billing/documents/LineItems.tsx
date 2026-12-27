import { Plus, Trash2 } from "lucide-react";
import { Controller, useFieldArray, useWatch, type UseFormReturn } from "react-hook-form";
import { useProducts } from "../../crm/products/api";
import { centsToInput, price } from "../../format";
import { t } from "../../i18n";
import { Combobox, Field, Input } from "../../ui/fields";
import { emptyLine, lineAmount, linesTotal, type DocumentForm } from "./api";

/** The document's lines: each from a product or typed in, with its amount, and the total under them. */
export function LineItems({ form }: { form: UseFormReturn<DocumentForm> }) {
  const { fields, append, remove } = useFieldArray({ control: form.control, name: "lines" });
  const lines = useWatch({ control: form.control, name: "lines" });
  const products = useProducts();
  const errors = form.formState.errors.lines;

  const productOptions = (chosen: number | null) =>
    (products.data ?? [])
      .filter((p) => !p.archived || p.id === chosen)
      .map((p) => ({ value: p.id, label: p.name, hint: price(p.unit_price_cents) }));

  const pick = (index: number, productId: number | null) => {
    form.setValue(`lines.${index}.product_id`, productId, { shouldDirty: true });
    const product = products.data?.find((p) => p.id === productId);
    if (!product) return;
    const options = { shouldDirty: true, shouldValidate: true };
    form.setValue(`lines.${index}.description`, product.name, options);
    form.setValue(`lines.${index}.unit_price`, centsToInput(product.unit_price_cents), options);
  };

  return (
    <fieldset className="flex flex-col gap-3">
      <legend className="mb-2 text-sm font-medium">{t("Lines")}</legend>
      {fields.map((field, index) => {
        const lineErrors = errors?.[index];
        const amount = lines?.[index] ? lineAmount(lines[index]) : null;
        return (
          <div
            key={field.id}
            role="group"
            aria-label={t("Line {{n}}", { n: index + 1 })}
            className="flex flex-col gap-3 rounded-[10px] bg-page/70 p-3"
          >
            <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] gap-3">
              <Field label={t("Product")}>
                {({ id, describedBy }) => (
                  <Controller
                    control={form.control}
                    name={`lines.${index}.product_id`}
                    render={({ field: f }) => (
                      <Combobox
                        ref={f.ref}
                        id={id}
                        describedBy={describedBy}
                        placeholder={t("Choose a product")}
                        noneLabel={t("No product")}
                        options={productOptions(f.value)}
                        value={f.value}
                        onChange={(v) => pick(index, v as number | null)}
                        onBlur={f.onBlur}
                      />
                    )}
                  />
                )}
              </Field>
              <Field label={t("Description")} required error={lineErrors?.description?.message}>
                {({ id, describedBy, invalid }) => (
                  <Input
                    id={id}
                    aria-describedby={describedBy}
                    invalid={invalid}
                    {...form.register(`lines.${index}.description`)}
                  />
                )}
              </Field>
            </div>
            <div className="grid grid-cols-[96px_150px_minmax(0,1fr)_auto] items-start gap-3">
              <Field label={t("Qty")} required error={lineErrors?.quantity?.message}>
                {({ id, describedBy, invalid }) => (
                  <Input
                    id={id}
                    inputMode="numeric"
                    aria-describedby={describedBy}
                    invalid={invalid}
                    {...form.register(`lines.${index}.quantity`)}
                  />
                )}
              </Field>
              <Field label={t("Unit price")} required error={lineErrors?.unit_price?.message}>
                {({ id, describedBy, invalid }) => (
                  <Input
                    id={id}
                    inputMode="decimal"
                    prefix="$"
                    aria-describedby={describedBy}
                    invalid={invalid}
                    {...form.register(`lines.${index}.unit_price`)}
                  />
                )}
              </Field>
              <div className="flex flex-col gap-1.5 text-right">
                <span className="text-sm font-medium">{t("Amount")}</span>
                <span className="num py-[9px]">{amount === null ? "–" : price(amount)}</span>
              </div>
              <button
                type="button"
                className="icon-btn mt-7"
                aria-label={t("Remove line {{n}}", { n: index + 1 })}
                // The only line's Remove is off from the start; removing a line moves focus to
                // the description of the one in its place.
                // eslint-disable-next-line no-restricted-syntax -- off from the start
                disabled={fields.length === 1}
                onClick={() => {
                  remove(index);
                  // The button is gone with its line: focus moves to the line now in its place.
                  const next = Math.min(index, fields.length - 2);
                  window.setTimeout(() => form.setFocus(`lines.${next}.description`));
                }}
              >
                <Trash2 size={16} aria-hidden="true" />
              </button>
            </div>
          </div>
        );
      })}
      {errors?.root?.message || errors?.message ? (
        <p className="text-[13px] font-medium text-raspberry-strong">
          {t(errors.root?.message ?? errors.message ?? "")}
        </p>
      ) : null}
      <div className="flex items-center justify-between gap-3">
        <button type="button" className="btn btn-quiet" onClick={() => append(emptyLine())}>
          <Plus size={16} aria-hidden="true" />
          {t("Add line")}
        </button>
        <p className="text-[15px]">
          <span className="mr-4 text-ink-muted">{t("Total")}</span>
          <span className="num text-lg font-semibold">{price(linesTotal(lines ?? []))}</span>
        </p>
      </div>
    </fieldset>
  );
}
