import { t } from "../../i18n";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { nowInput } from "../../format";
import { Combobox, Field, Input, Segmented } from "../../ui/fields";
import { FormDialog } from "../../ui/FormDialog";
import { useContacts } from "../contacts/api";
import { useDeals } from "../deals/api";
import {
  activitySchema,
  activityToForm,
  KIND_LABEL,
  KINDS,
  useSaveActivity,
  type Activity,
  type ActivityForm as Values,
} from "./api";

export function ActivityForm({
  open,
  onClose,
  activity,
  dealId,
  contactId,
}: {
  open: boolean;
  onClose: () => void;
  activity?: Activity;
  /** Logged from a deal: the deal is set and its main contact preselected. */
  dealId?: number;
  /** Logged from a contact: the contact is set, no deal preselected. */
  contactId?: number;
}) {
  const form = useForm<Values>({
    resolver: zodResolver(activitySchema),
    mode: "onTouched",
    defaultValues: {
      kind: "note",
      description: "",
      happened_at: "",
      contact_id: null,
      deal_id: null,
      follow_up_date: "",
      follow_up_done: false,
    },
  });
  const save = useSaveActivity(activity?.id);
  const contacts = useContacts();
  const deals = useDeals();
  const { errors } = form.formState;

  useEffect(() => {
    if (!open) return;
    if (activity) {
      form.reset(activityToForm(activity));
      return;
    }
    const deal = deals.data?.find((d) => d.id === dealId);
    form.reset({
      kind: "note",
      description: "",
      happened_at: nowInput(),
      contact_id: contactId ?? deal?.contact_id ?? null,
      deal_id: dealId ?? null,
      follow_up_date: "",
      follow_up_done: false,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, activity, dealId, contactId]);

  const contactIdValue = form.watch("contact_id");
  const dealIdValue = form.watch("deal_id");
  const followUp = form.watch("follow_up_date");

  const orgOfContact = (id: number | null) =>
    (contacts.data ?? []).find((c) => c.id === id)?.organization_id ?? null;
  const orgOfDeal = (id: number | null) =>
    (deals.data ?? []).find((d) => d.id === id)?.organization_id ?? null;

  const contactOptions = useMemo(() => {
    const org = dealIdValue === null ? null : orgOfDeal(dealIdValue);
    return (contacts.data ?? [])
      .filter((c) => dealIdValue === null || (org !== null && c.organization_id === org))
      .map((c) => ({ value: c.id, label: c.name, hint: c.organization_name ?? undefined }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [contacts.data, deals.data, dealIdValue]);

  const contactOrg = contactIdValue === null ? null : orgOfContact(contactIdValue);
  const contactWithoutOrg = contactIdValue !== null && contactOrg === null;
  const dealOptions = useMemo(
    () =>
      (deals.data ?? [])
        .filter(
          (d) =>
            contactIdValue === null || (contactOrg !== null && d.organization_id === contactOrg),
        )
        .map((d) => ({ value: d.id, label: d.name, hint: d.organization_name ?? undefined })),
    [deals.data, contactIdValue, contactOrg],
  );

  useEffect(() => {
    if (!followUp && form.getValues("follow_up_done")) form.setValue("follow_up_done", false);
  }, [followUp, form]);

  return (
    <FormDialog
      open={open}
      onClose={onClose}
      title={activity ? t("Edit activity") : t("Log activity")}
      form={form}
      savedMessage={t("Activity saved")}
      onSave={(values) => save.mutateAsync(values)}
    >
      <Field label={t("Type")} required error={errors.kind?.message}>
        {({ id, describedBy }) => (
          <Controller
            control={form.control}
            name="kind"
            render={({ field }) => (
              <Segmented
                id={id}
                describedBy={describedBy}
                label={t("Type")}
                onPanel
                options={KINDS.map((k) => ({ value: k, label: t(KIND_LABEL[k]) }))}
                value={field.value}
                onChange={field.onChange}
              />
            )}
          />
        )}
      </Field>
      <Field label={t("Description")} required error={errors.description?.message}>
        {({ id, describedBy, invalid }) => (
          <textarea
            id={id}
            rows={3}
            aria-describedby={describedBy}
            aria-invalid={invalid || undefined}
            className="input"
            {...form.register("description")}
          />
        )}
      </Field>
      <Field label={t("When it happened")} required error={errors.happened_at?.message}>
        {({ id, describedBy, invalid }) => (
          <Input
            id={id}
            type="datetime-local"
            aria-describedby={describedBy}
            invalid={invalid}
            {...form.register("happened_at")}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("Contact")} error={errors.contact_id?.message}>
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
                  noneLabel={t("No contact")}
                  placeholder={t("No contact")}
                  options={contactOptions}
                  value={field.value}
                  onChange={(v) => {
                    const next = v === null ? null : Number(v);
                    field.onChange(next);
                    const deal = form.getValues("deal_id");
                    if (next !== null && deal !== null && orgOfDeal(deal) !== orgOfContact(next))
                      form.setValue("deal_id", null, { shouldDirty: true });
                  }}
                  onBlur={field.onBlur}
                />
              )}
            />
          )}
        </Field>
        <Field
          label={t("Deal")}
          error={errors.deal_id?.message}
          hint={
            contactWithoutOrg
              ? t("This contact has no organization, so it can't be linked to a deal.")
              : undefined
          }
        >
          {({ id, describedBy, invalid }) => (
            <Controller
              control={form.control}
              name="deal_id"
              render={({ field }) => (
                <Combobox
                  ref={field.ref}
                  id={id}
                  describedBy={describedBy}
                  invalid={invalid}
                  // Off for a contact with no organization, chosen in another field.
                  // eslint-disable-next-line no-restricted-syntax -- off before use
                  disabled={contactWithoutOrg}
                  noneLabel={t("No deal")}
                  placeholder={t("No deal")}
                  options={dealOptions}
                  value={field.value}
                  onChange={(v) => {
                    const next = v === null ? null : Number(v);
                    field.onChange(next);
                    const contact = form.getValues("contact_id");
                    if (
                      next !== null &&
                      contact !== null &&
                      orgOfContact(contact) !== orgOfDeal(next)
                    )
                      form.setValue("contact_id", null, { shouldDirty: true });
                  }}
                  onBlur={field.onBlur}
                />
              )}
            />
          )}
        </Field>
        <Field label={t("Follow-up date")} error={errors.follow_up_date?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="date"
              aria-describedby={describedBy}
              invalid={invalid}
              {...form.register("follow_up_date")}
            />
          )}
        </Field>
        {followUp && (
          <div className="flex flex-col justify-end pb-2">
            <label className="inline-flex items-center gap-2 text-[15px]">
              <input
                type="checkbox"
                className="h-5 w-5 accent-sea-green-text"
                {...form.register("follow_up_done")}
              />
              {t("Done")}
            </label>
            {errors.follow_up_done && (
              <p className="mt-1 text-[13px] font-medium text-raspberry-strong">
                {t(errors.follow_up_done.message ?? "")}
              </p>
            )}
          </div>
        )}
      </div>
    </FormDialog>
  );
}
