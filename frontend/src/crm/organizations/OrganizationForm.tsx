import { t } from "../../i18n";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect } from "react";
import { Controller, useForm } from "react-hook-form";
import { Combobox, Field, Input } from "../../ui/fields";
import { FormDialog } from "../../ui/FormDialog";
import {
  emptyOrganization,
  organizationSchema,
  organizationToForm,
  useIndustries,
  useSaveOrganization,
  type Organization,
  type OrganizationForm as Values,
} from "./api";

export function OrganizationForm({
  open,
  onClose,
  organization,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  organization?: Organization;
  onSaved?: (saved: Organization) => void;
}) {
  const form = useForm<Values>({
    resolver: zodResolver(organizationSchema),
    mode: "onTouched",
    defaultValues: emptyOrganization,
  });
  const save = useSaveOrganization(organization?.id);
  const industries = useIndustries();
  const { errors } = form.formState;

  useEffect(() => {
    if (open) form.reset(organization ? organizationToForm(organization) : emptyOrganization);
  }, [open, organization, form]);

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={organization ? t("Edit organization") : t("New organization")}
      form={form}
      savedMessage={t("Organization saved")}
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
      <Field
        label={t("Website")}
        error={errors.website?.message}
        hint={t("For example harborpoint.com")}
      >
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            aria-describedby={describedBy}
            invalid={invalid}
            inputMode="url"
            {...form.register("website")}
          />
        )}
      </Field>
      <Field label={t("Industry")} error={errors.industry?.message}>
        {({ id, describedBy, invalid }) => (
          <Controller
            control={form.control}
            name="industry"
            render={({ field }) => (
              <Combobox
                ref={field.ref}
                id={id}
                describedBy={describedBy}
                invalid={invalid}
                allowFree
                options={(industries.data ?? []).map((i) => ({ value: i, label: i }))}
                value={field.value}
                onChange={(v) => field.onChange(v ?? "")}
                onBlur={field.onBlur}
              />
            )}
          />
        )}
      </Field>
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
