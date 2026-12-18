import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { t } from "../../i18n";
import { Field, Input } from "../../ui/fields";
import { FormDialog, useFillOnOpen } from "../../ui/FormDialog";
import {
  emptyProduct,
  productSchema,
  productToForm,
  useSaveProduct,
  type Product,
  type ProductForm as Values,
} from "./api";

export function ProductForm({
  open,
  onClose,
  product,
}: {
  open: boolean;
  onClose: () => void;
  product?: Product;
}) {
  const form = useForm<Values>({
    resolver: zodResolver(productSchema),
    mode: "onTouched",
    defaultValues: emptyProduct,
  });
  const save = useSaveProduct(product?.id);
  const { errors } = form.formState;

  useFillOnOpen(open, () => form.reset(product ? productToForm(product) : emptyProduct));

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={product ? t("Edit product") : t("New product")}
      form={form}
      savedMessage={t("Product saved")}
      onSave={async (values) => {
        await save.mutateAsync(values);
      }}
    >
      <Field label={t("Name")} required error={errors.name?.message}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            {...form.register("name")}
          />
        )}
      </Field>
      <Field label={t("Unit price")} required error={errors.unit_price?.message}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            inputMode="decimal"
            prefix="$"
            aria-describedby={describedBy}
            invalid={invalid}
            {...form.register("unit_price")}
          />
        )}
      </Field>
      <Field label={t("Description")} error={errors.description?.message}>
        {({ id, describedBy }) => (
          <textarea
            id={id}
            aria-describedby={describedBy}
            rows={3}
            className="input"
            {...form.register("description")}
          />
        )}
      </Field>
      <div>
        <label className="inline-flex items-center gap-2 text-[15px]">
          <input
            type="checkbox"
            className="h-5 w-5 accent-sea-green-text"
            aria-describedby="product-archived-hint"
            {...form.register("archived")}
          />
          {t("Archived")}
        </label>
        <p id="product-archived-hint" className="mt-1 text-[13px] text-ink-muted">
          {t("Archived products stay out of the active list.")}
        </p>
      </div>
    </FormDialog>
  );
}

export function ArchivedChip() {
  return <span className="chip bg-mist-tint text-ink">{t("Archived")}</span>;
}
