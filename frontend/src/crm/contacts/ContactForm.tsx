import { t } from "../../i18n";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { STATUS_LABEL } from "../../ui/badges";
import { Combobox, Field, Input, Segmented } from "../../ui/fields";
import { FormDialog } from "../../ui/FormDialog";
import { useOrganizations } from "../organizations/api";
import {
  contactSchema,
  contactToForm,
  emptyContact,
  STATUSES,
  useSaveContact,
  type Contact,
  type ContactForm as Values,
  type ContactRow,
} from "./api";

export function ContactForm({
  open,
  onClose,
  contact,
  organizationId,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  contact?: ContactRow;
  /** Preselects the organization when adding from an organization's page. */
  organizationId?: number;
  onSaved?: (saved: Contact) => void;
}) {
  const form = useForm<Values>({
    resolver: zodResolver(contactSchema),
    mode: "onTouched",
    defaultValues: emptyContact,
  });
  const save = useSaveContact(contact?.id);
  const orgs = useOrganizations();
  const { errors } = form.formState;

  useEffect(() => {
    if (open)
      form.reset(
        contact
          ? contactToForm(contact)
          : { ...emptyContact, organization_id: organizationId ?? null },
      );
  }, [open, contact, organizationId, form]);

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={contact ? t("Edit contact") : t("New contact")}
      form={form}
      savedMessage={t("Contact saved")}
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
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("Email")} error={errors.email?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="email"
              aria-describedby={describedBy}
              invalid={invalid}
              {...form.register("email")}
            />
          )}
        </Field>
        <Field label={t("Phone")} error={errors.phone?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="tel"
              aria-describedby={describedBy}
              invalid={invalid}
              {...form.register("phone")}
            />
          )}
        </Field>
      </div>
      <Field label={t("Job title")} error={errors.job_title?.message}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            {...form.register("job_title")}
          />
        )}
      </Field>
      <Field label={t("Organization")} error={errors.organization_id?.message}>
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
                noneLabel={t("No organization")}
                placeholder={t("No organization")}
                options={(orgs.data ?? []).map((o) => ({ value: o.id, label: o.name }))}
                value={field.value}
                onChange={(v) => field.onChange(v === null ? null : Number(v))}
                onBlur={field.onBlur}
              />
            )}
          />
        )}
      </Field>
      <Field label={t("Status")} required error={errors.status?.message}>
        {({ id, describedBy }) => (
          <Controller
            control={form.control}
            name="status"
            render={({ field }) => (
              <Segmented
                id={id}
                describedBy={describedBy}
                label={t("Status")}
                onPanel
                options={STATUSES.map((s) => ({ value: s, label: t(STATUS_LABEL[s]) }))}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
        )}
      </Field>
    </FormDialog>
  );
}
