import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { t } from "../i18n";
import { Field, Input } from "../ui/fields";
import { FormDialog, useFillOnOpen } from "../ui/FormDialog";
import {
  companySchema,
  companyToForm,
  emptyCompany,
  memberSchema,
  useAddMember,
  useSaveCompany,
  type Company,
  type CompanyForm as Values,
  type MemberForm,
} from "./api";

const TEXT_FIELDS = [
  { name: "tax_office", label: "Tax office" },
  { name: "tax_number", label: "Tax number", inputMode: "numeric" },
  { name: "phone", label: "Phone", inputMode: "tel" },
  { name: "email", label: "Email", inputMode: "email" },
  { name: "website", label: "Website", inputMode: "url" },
] as const;

/** The company's profile, edited in a dialog. */
export function CompanyForm({
  open,
  onClose,
  company,
}: {
  open: boolean;
  onClose: () => void;
  company: Company;
}) {
  const form = useForm<Values>({
    resolver: zodResolver(companySchema),
    mode: "onTouched",
    defaultValues: emptyCompany,
  });
  const save = useSaveCompany();
  const { errors } = form.formState;
  useFillOnOpen(open, () => form.reset(companyToForm(company)));

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t("Edit company")}
      form={form}
      savedMessage={t("Company settings saved")}
      onSave={(values) => save.mutateAsync(values)}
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
      <Field label={t("Address")} error={errors.address?.message}>
        {({ id, describedBy }) => (
          <textarea
            id={id}
            aria-describedby={describedBy}
            rows={3}
            className="input"
            {...form.register("address")}
          />
        )}
      </Field>
      {TEXT_FIELDS.map((f) => (
        <Field key={f.name} label={t(f.label)} error={errors[f.name]?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              aria-describedby={describedBy}
              invalid={invalid}
              inputMode={"inputMode" in f ? f.inputMode : undefined}
              {...form.register(f.name)}
            />
          )}
        </Field>
      ))}
    </FormDialog>
  );
}

/** Adds someone to the company by their email. */
export function MemberForm({ open, onClose }: { open: boolean; onClose: () => void }) {
  const form = useForm<MemberForm>({
    resolver: zodResolver(memberSchema),
    mode: "onTouched",
    defaultValues: { email: "" },
  });
  const add = useAddMember();
  const { errors } = form.formState;
  useFillOnOpen(open, () => form.reset({ email: "" }));

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={t("Add member")}
      form={form}
      savedMessage={t("Member added")}
      onSave={(values) => add.mutateAsync(values)}
    >
      <Field label={t("Email")} required error={errors.email?.message}>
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
    </FormDialog>
  );
}
