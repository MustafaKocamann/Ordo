import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { t } from "../../i18n";
import { Field, Input } from "../../ui/fields";
import { FormDialog, useFillOnOpen } from "../../ui/FormDialog";
import {
  billSchema,
  billToForm,
  CATEGORIES,
  categoryLabel,
  emptyBill,
  useSaveBill,
  type Bill,
  type BillForm as Values,
} from "./api";

export function BillForm({
  open,
  onClose,
  bill,
}: {
  open: boolean;
  onClose: () => void;
  bill?: Bill;
}) {
  const form = useForm<Values>({
    resolver: zodResolver(billSchema),
    mode: "onTouched",
    defaultValues: emptyBill(),
  });
  const save = useSaveBill(bill?.id);
  const { errors } = form.formState;

  useFillOnOpen(open, () => form.reset(bill ? billToForm(bill) : emptyBill()));

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={bill ? t("Edit bill") : t("New bill")}
      form={form}
      savedMessage={t("Bill saved")}
      fieldNames={{ amount_cents: "amount" }}
      onSave={async (values) => {
        await save.mutateAsync(values);
      }}
    >
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("Bill number")} required error={errors.number?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              {...form.register("number")}
            />
          )}
        </Field>
        <Field label={t("Category")} required error={errors.category?.message}>
          {({ id, describedBy, invalid }) => (
            <select
              id={id}
              aria-describedby={describedBy}
              aria-invalid={invalid || undefined}
              className="input"
              {...form.register("category")}
            >
              <option value="" disabled>
                {t("Choose a category")}
              </option>
              {CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {categoryLabel(c)}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>
      <Field label={t("Supplier")} required error={errors.supplier?.message}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            {...form.register("supplier")}
          />
        )}
      </Field>
      <Field label={t("Amount")} required error={errors.amount?.message}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            inputMode="decimal"
            prefix="$"
            aria-describedby={describedBy}
            invalid={invalid}
            {...form.register("amount")}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("Bill date")} required error={errors.bill_date?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="date"
              aria-describedby={describedBy}
              invalid={invalid}
              {...form.register("bill_date")}
            />
          )}
        </Field>
        <Field label={t("Due date")} required error={errors.due_date?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="date"
              aria-describedby={describedBy}
              invalid={invalid}
              {...form.register("due_date")}
            />
          )}
        </Field>
      </div>
      <Field label={t("Notes")} error={errors.notes?.message}>
        {({ id, describedBy }) => (
          <textarea
            id={id}
            aria-describedby={describedBy}
            rows={3}
            className="input"
            {...form.register("notes")}
          />
        )}
      </Field>
    </FormDialog>
  );
}
