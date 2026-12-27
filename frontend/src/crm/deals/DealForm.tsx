import { t } from "../../i18n";
import { zodResolver } from "@hookform/resolvers/zod";
import { useMemo, useRef } from "react";
import { Controller, useForm } from "react-hook-form";
import { today } from "../../format";
import { Combobox, Field, Input } from "../../ui/fields";
import { FormDialog, useFillOnOpen } from "../../ui/FormDialog";
import { useContacts } from "../contacts/api";
import { useOrganizations } from "../organizations/api";
import {
  dealSchema,
  dealToForm,
  repeatOrder,
  useSaveDeal,
  useStages,
  type Deal,
  type DealForm as Values,
} from "./api";

export function DealForm({
  open,
  onClose,
  deal,
  stage,
  organizationId,
  copyOf,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  deal?: Deal;
  /** Preset stage, when adding from a pipeline column. */
  stage?: string;
  organizationId?: number;
  /** A deal to repeat: the new deal starts with its customer and value. */
  copyOf?: Deal;
  onSaved?: (saved: Deal) => void;
}) {
  const stages = useStages();
  const blank = (): Values => {
    if (copyOf) return repeatOrder(copyOf, stages);
    const s = stages.find((x) => x.key === (stage ?? "new")) ?? stages[0];
    return {
      name: "",
      organization_id: organizationId ?? null,
      contact_id: null,
      stage: s.key,
      value: "",
      probability: String(s.probability),
      close_date: "",
    };
  };
  const form = useForm<Values>({
    resolver: zodResolver(dealSchema),
    mode: "onTouched",
    defaultValues: blank(),
  });
  const save = useSaveDeal(deal?.id);
  const orgs = useOrganizations();
  const contacts = useContacts();
  const { errors } = form.formState;
  const typed = useRef({ probability: false, close_date: false });

  useFillOnOpen(open, () => {
    typed.current = { probability: false, close_date: false };
    form.reset(deal ? dealToForm(deal) : blank());
  });

  const orgId = form.watch("organization_id");
  const contactOptions = useMemo(
    () =>
      (contacts.data ?? [])
        .filter((c) => orgId !== null && c.organization_id === orgId)
        .map((c) => ({ value: c.id, label: c.name, hint: c.job_title ?? undefined })),
    [contacts.data, orgId],
  );

  const set = (name: "probability" | "close_date", value: string) =>
    form.setValue(name, value, {
      shouldDirty: true,
      shouldValidate: form.getFieldState(name).isTouched,
    });

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={deal ? t("Edit deal") : t("New deal")}
      form={form}
      savedMessage={t("Deal saved")}
      fieldNames={{ value_cents: "value" }}
      onSave={async (values) => {
        const saved = await save.mutateAsync(values);
        onSaved?.(saved);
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
      <Field label={t("Organization")} required error={errors.organization_id?.message}>
        {({ id, describedBy, invalid }) => (
          <Controller
            control={form.control}
            name="organization_id"
            render={({ field }) => (
              <Combobox
                ref={field.ref}
                id={id}
                describedBy={describedBy}
                invalid={invalid}
                placeholder={t("Choose an organization")}
                options={(orgs.data ?? []).map((o) => ({ value: o.id, label: o.name }))}
                value={field.value}
                onChange={(v) => {
                  const next = v === null ? null : Number(v);
                  field.onChange(next);
                  // Clear the main contact if they aren't at the new organization.
                  const contact = (contacts.data ?? []).find(
                    (c) => c.id === form.getValues("contact_id"),
                  );
                  if (contact && contact.organization_id !== next)
                    form.setValue("contact_id", null, { shouldDirty: true });
                }}
                onBlur={field.onBlur}
              />
            )}
          />
        )}
      </Field>
      <Field
        label={t("Main contact")}
        error={errors.contact_id?.message}
        hint={
          orgId === null
            ? t("Choose an organization first")
            : contactOptions.length === 0
              ? t("No contacts at this organization yet")
              : undefined
        }
      >
        {({ id, describedBy, invalid }) => (
          <Controller
            control={form.control}
            name="contact_id"
            render={({ field }) => (
              <Combobox
                ref={field.ref}
                id={id}
                describedBy={describedBy}
                invalid={invalid}
                // eslint-disable-next-line no-restricted-syntax -- off until an organization is chosen, in another field
                disabled={orgId === null}
                noneLabel={t("No main contact")}
                placeholder={t("No main contact")}
                options={contactOptions}
                value={field.value}
                onChange={(v) => field.onChange(v === null ? null : Number(v))}
                onBlur={field.onBlur}
              />
            )}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("Stage")} required error={errors.stage?.message}>
          {({ id, describedBy, invalid }) => (
            <Controller
              control={form.control}
              name="stage"
              render={({ field }) => (
                <select
                  ref={field.ref}
                  id={id}
                  aria-describedby={describedBy}
                  aria-invalid={invalid || undefined}
                  className="input"
                  value={field.value}
                  onBlur={field.onBlur}
                  onChange={(e) => {
                    field.onChange(e.target.value);
                    const s = stages.find((x) => x.key === e.target.value);
                    if (!s) return;
                    if (!typed.current.probability) set("probability", String(s.probability));
                    if ((s.key === "won" || s.key === "lost") && !typed.current.close_date)
                      set("close_date", today());
                  }}
                >
                  {stages.map((s) => (
                    <option key={s.key} value={s.key}>
                      {t(s.name)}
                    </option>
                  ))}
                </select>
              )}
            />
          )}
        </Field>
        <Field label={t("Close date")} required error={errors.close_date?.message}>
          {({ id, describedBy, invalid }) => {
            const closeDate = form.register("close_date");
            return (
              <Input
                id={id}
                type="date"
                aria-describedby={describedBy}
                invalid={invalid}
                {...closeDate}
                onChange={(e) => {
                  typed.current.close_date = true;
                  return closeDate.onChange(e);
                }}
              />
            );
          }}
        </Field>
        <Field label={t("Value")} required error={errors.value?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              inputMode="decimal"
              prefix="$"
              aria-describedby={describedBy}
              invalid={invalid}
              {...form.register("value")}
            />
          )}
        </Field>
        <Field label={t("Probability")} required error={errors.probability?.message}>
          {({ id, describedBy, invalid }) => {
            const probability = form.register("probability");
            return (
              <Input
                id={id}
                inputMode="numeric"
                suffix="%"
                aria-describedby={describedBy}
                invalid={invalid}
                {...probability}
                onChange={(e) => {
                  typed.current.probability = true;
                  return probability.onChange(e);
                }}
              />
            );
          }}
        </Field>
      </div>
    </FormDialog>
  );
}
