import { zodResolver } from "@hookform/resolvers/zod";
import { useQueryClient } from "@tanstack/react-query";
import { Copy, Download, Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Controller, useForm, useWatch, type Path, type UseFormReturn } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { api, ApiError, errorMessage, useLeaveDeleted, useRefreshAll } from "../../api";
import { useContacts } from "../../crm/contacts/api";
import { useOrganizations } from "../../crm/organizations/api";
import { t } from "../../i18n";
import { AddedBy } from "../../ui/AddedBy";
import { focusHeadingWhenShown } from "../../ui/focusHeading";
import { PageHeader } from "../../ui/AppLayout";
import { ConfirmDelete } from "../../ui/ConfirmDelete";
import { Combobox, Field, Input } from "../../ui/fields";
import { isNotFound, LoadError, Loading, RecordNotFound } from "../../ui/states";
import { AccountingPanel } from "../../accounting/AccountingPanel";
import { downloadPdf, PdfPreview } from "../pdf/PdfPreview";
import { StatusBadge } from "../StatusBadge";
import {
  documentToForm,
  emptyDocument,
  numberLabel,
  pdfData,
  type DocumentForm,
  type SalesDocumentWithLines,
} from "./api";
import {
  postAction,
  useDocument,
  useSaveDocument,
  type DocumentKind,
  type StatusAction,
} from "./kind";
import { LeaveGuard } from "./LeaveGuard";
import { LineItems } from "./LineItems";

/** A quote's or an invoice's page: `/quotes/new` or `/quotes/:id`, and the same for invoices. */
export function DocumentPage({ kind }: { kind: DocumentKind }) {
  const param = useParams().id;
  const id = param === undefined ? null : Number(param);
  const doc = useDocument(kind, id);
  const words = kind.words();
  const deleted = useLeaveDeleted();

  if (deleted.leaving) return <Loading />;
  if (id !== null) {
    if (doc.isPending) return <Loading />;
    if (doc.data === undefined || isNotFound(doc.error))
      return (
        <LoadError
          error={doc.error}
          notFound={
            <RecordNotFound
              what={kind.what}
              backTo={`/${kind.plural}`}
              backLabel={words.backToList}
            />
          }
        />
      );
  }
  return <Editor key={id ?? "new"} kind={kind} doc={doc.data ?? null} leave={deleted.leave} />;
}

function Editor({
  kind,
  doc,
  leave,
}: {
  kind: DocumentKind;
  doc: SalesDocumentWithLines | null;
  /** Leaves the page after a delete; the page shows Loading meanwhile. */
  leave: ReturnType<typeof useLeaveDeleted>["leave"];
}) {
  const words = kind.words();
  const navigate = useNavigate();
  const refresh = useRefreshAll();
  const qc = useQueryClient();
  const save = useSaveDocument(kind, doc?.id ?? null);
  const [deleting, setDeleting] = useState(false);
  const [busy, setBusy] = useState(false);
  const leaving = useRef(false);

  const form = useForm<DocumentForm>({
    resolver: zodResolver(kind.schema),
    mode: "onTouched",
    defaultValues: doc ? documentToForm(doc) : emptyDocument(),
  });
  const editable = doc === null || doc.status === "draft";
  const isDirty = form.formState.isDirty;
  const dirty = useCallback(
    () => !leaving.current && editable && form.formState.isDirty,
    [editable, form],
  );

  // A change saved elsewhere (a teammate, another tab) shows when nothing here is unsaved.
  const seen = useRef(doc?.updated_at);
  useEffect(() => {
    if (!doc || doc.updated_at === seen.current) return;
    seen.current = doc.updated_at;
    if (!form.formState.isDirty) form.reset(documentToForm(doc));
  }, [doc, form]);

  const number = doc ? numberLabel(kind.prefix, doc.number) : null;
  const preview = usePreview(kind, form, number);

  const open = (path: string) => {
    leaving.current = true;
    navigate(path);
  };

  const showSaved = (saved: SalesDocumentWithLines) => {
    seen.current = saved.updated_at;
    qc.setQueryData([kind.plural, saved.id], saved);
    form.reset(documentToForm(saved));
  };

  /** Saves the form, or shows what's wrong. Answers with the saved document, or null. */
  const saveForm = async (): Promise<SalesDocumentWithLines | null> => {
    let saved: SalesDocumentWithLines | null = null;
    await form.handleSubmit(async (v) => {
      try {
        saved = await save.mutateAsync(v);
      } catch (err) {
        showSaveError(form, kind, err);
      }
    })();
    return saved;
  };

  const run = async (work: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await work();
    } finally {
      setBusy(false);
    }
  };

  const onSave = () =>
    run(async () => {
      const saved = await saveForm();
      if (!saved) return;
      toast.success(words.saved);
      if (doc === null) open(`/${kind.plural}/${saved.id}`);
      else showSaved(saved);
    });

  /** A status change, a copy or a new invoice; unsaved changes on a draft are saved first. */
  const onAction = (action: StatusAction) =>
    run(async () => {
      if (action.href) {
        open(action.href);
        return;
      }
      let current = doc;
      if (current === null || (editable && form.formState.isDirty)) current = await saveForm();
      if (current === null) return;
      try {
        const result = await postAction(kind, current.id, action.key);
        toast.success(action.done);
        if (action.opens) open(`${action.opens}/${result.id}`);
        else {
          showSaved(result);
          // The pressed button may be gone with the old status: focus goes to the heading, which
          // reads the new one.
          focusHeadingWhenShown();
        }
        await refresh();
      } catch (err) {
        toast.error(errorMessage(err));
      }
    });

  const fileName = `${number ?? words.fileName}.pdf`;
  const copy: StatusAction = {
    key: "copy",
    label: t("Copy to new draft"),
    done: t("Copied to a new draft"),
    opens: `/${kind.plural}`,
  };
  const errorCount = Object.keys(form.formState.errors).length;

  return (
    <>
      <PageHeader
        title={
          <span className="inline-flex items-center gap-3">
            {number ?? words.newTitle}
            {doc && <StatusBadge status={doc.status} />}
          </span>
        }
        sub={<Sub kind={kind} doc={doc} />}
        actions={
          <Actions
            hasDoc={doc !== null}
            editable={editable}
            busy={busy}
            save={words.save}
            statusActions={doc ? [copy, ...openActions(kind, doc)] : []}
            onDelete={() => setDeleting(true)}
            onDownload={() =>
              downloadPdf(preview, fileName).catch(() =>
                toast.error(t("Couldn't make the PDF. Try again.")),
              )
            }
            onAction={onAction}
            onSave={onSave}
          />
        }
      />

      <div className="grid grid-cols-[minmax(0,1fr)_minmax(320px,440px)] items-start gap-5">
        <section className="panel" aria-label={t("Details")}>
          {!editable && (
            <p className="mb-4 rounded-[10px] bg-mist-tint px-3 py-2 text-sm">
              {t("Only drafts can be changed. Copy to a new draft to make changes.")}
            </p>
          )}
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (editable) onSave();
            }}
          >
            {/* A quote or invoice that can't be edited is off from the start: no field in it
                is pressed to turn it off. */}
            {/* eslint-disable-next-line no-restricted-syntax -- off before use, see above */}
            <fieldset disabled={!editable} className="flex min-w-0 flex-col gap-5">
              <Fields kind={kind} form={form} />
              <LineItems form={form} />
              <Field label={t("Notes")}>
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
            </fieldset>
            <FormStatus unsaved={isDirty && editable} errorCount={errorCount} />
          </form>
        </section>
        <aside className="panel sticky top-4 !p-3" aria-label={t("PDF preview")}>
          <PdfPreview data={preview} />
        </aside>
      </div>
      <InvoiceAccounting kind={kind} doc={doc} />

      <LeaveGuard dirty={dirty} />
      {doc && deleting && (
        <ConfirmDelete
          open
          onOpenChange={(o) => !o && setDeleting(false)}
          title={t("Delete {{name}}?", { name: number })}
          description={t("This can't be undone.")}
          deletedMessage={words.deleted}
          focusAfterDelete="new page"
          onConfirm={async () => {
            await api.del(`/${kind.plural}/${doc.id}`);
            await leave(
              () => open(`/${kind.plural}`),
              [
                [kind.plural, doc.id],
                ["accounting", "source", "invoice", doc.id],
              ],
            );
          }}
        />
      )}
    </>
  );
}

/** A saved invoice's entries in the books; a quote and a new invoice have none. */
function InvoiceAccounting({
  kind,
  doc,
}: {
  kind: DocumentKind;
  doc: SalesDocumentWithLines | null;
}) {
  if (doc === null || kind.what !== "invoice") return null;
  return <AccountingPanel kind="invoice" id={doc.id} />;
}

/** An accepted quote keeps an action for its invoice after it has been created. */
function openActions(kind: DocumentKind, doc: SalesDocumentWithLines) {
  return kind.actions(doc.status).map((action) =>
    action.key === "invoice" && doc.invoice_id != null
      ? {
          ...action,
          key: "open-invoice",
          label: t("Open invoice"),
          href: `/invoices/${doc.invoice_id}`,
        }
      : action,
  );
}

/** The PDF's content, from what's in the form now. */
function usePreview(kind: DocumentKind, form: UseFormReturn<DocumentForm>, number: string | null) {
  const orgs = useOrganizations();
  const contacts = useContacts();
  const values = useWatch({ control: form.control }) as DocumentForm;
  const organization = orgs.data?.find((o) => o.id === values.organization_id);
  const contact = contacts.data?.find((c) => c.id === values.contact_id);
  return pdfData(values, kind.words(), {
    number,
    organization: organization?.name ?? null,
    contact: contact?.name ?? null,
  });
}

/** The page's buttons: Delete, Download PDF, Copy and the status changes, then Save for a draft. */
function Actions({
  hasDoc,
  editable,
  busy,
  save,
  statusActions,
  onDelete,
  onDownload,
  onAction,
  onSave,
}: {
  hasDoc: boolean;
  editable: boolean;
  busy: boolean;
  save: string;
  /** Copy to new draft first, then the status changes, the main one last. */
  statusActions: StatusAction[];
  onDelete: () => void;
  onDownload: () => void;
  onAction: (action: StatusAction) => void;
  onSave: () => void;
}) {
  const last = statusActions.length - 1;
  return (
    <>
      {hasDoc && (
        <button
          type="button"
          className="btn btn-secondary !text-raspberry-strong"
          onClick={onDelete}
        >
          <Trash2 size={16} aria-hidden="true" />
          {t("Delete")}
        </button>
      )}
      <button type="button" className="btn btn-secondary" onClick={onDownload}>
        <Download size={16} aria-hidden="true" />
        {t("Download PDF")}
      </button>
      {statusActions.map((action, i) => (
        <button
          key={action.key}
          type="button"
          className={`btn ${i === last && i > 0 && !editable ? "btn-primary" : "btn-secondary"}`}
          aria-disabled={busy || undefined}
          onClick={() => onAction(action)}
        >
          {action.key === "copy" && <Copy size={16} aria-hidden="true" />}
          {action.label}
        </button>
      ))}
      {editable && (
        <button
          type="button"
          className="btn btn-primary"
          aria-disabled={busy || undefined}
          onClick={onSave}
        >
          {busy ? t("Saving…") : save}
        </button>
      )}
    </>
  );
}

function FormStatus({ unsaved, errorCount }: { unsaved: boolean; errorCount: number }) {
  return (
    <div aria-live="polite" role="status" className="mt-3 text-sm">
      {unsaved && errorCount === 0 && <p className="text-ink-muted">{t("Unsaved changes")}</p>}
      {errorCount > 0 && (
        <p className="font-medium text-raspberry-strong">
          {t("{{count}} fields need fixing.", { count: errorCount })}
        </p>
      )}
    </div>
  );
}

/** Server field errors land on their fields; anything else is a toast. Nothing typed is lost. */
function showSaveError(form: UseFormReturn<DocumentForm>, kind: DocumentKind, err: unknown) {
  if (!(err instanceof ApiError) || Object.keys(err.fields).length === 0) {
    toast.error(errorMessage(err));
    return;
  }
  let first = true;
  for (const [apiName, message] of Object.entries(err.fields)) {
    const name = (apiName === kind.closingField ? "closing_date" : apiName) as Path<DocumentForm>;
    form.setError(name, { type: "server", message }, { shouldFocus: first });
    first = false;
  }
}

function Sub({ kind, doc }: { kind: DocumentKind; doc: SalesDocumentWithLines | null }) {
  const words = kind.words();
  return (
    <>
      <Link to={`/${kind.plural}`} className="link">
        {words.list}
      </Link>
      {doc && <AddedBy name={doc.created_by_name} at={doc.created_at} />}
      {doc?.quote_id && doc.quote_number && (
        <p className="mt-1">
          <Link to={`/quotes/${doc.quote_id}`} className="link">
            {t("From {{number}}", { number: numberLabel("Q", doc.quote_number) })}
          </Link>
        </p>
      )}
      {doc?.invoice_id && doc.invoice_number && (
        <p className="mt-1">
          <Link to={`/invoices/${doc.invoice_id}`} className="link">
            {t("Invoiced as {{number}}", { number: numberLabel("INV", doc.invoice_number) })}
          </Link>
        </p>
      )}
    </>
  );
}

/** The customer and the two dates. */
function Fields({ kind, form }: { kind: DocumentKind; form: UseFormReturn<DocumentForm> }) {
  const words = kind.words();
  const orgs = useOrganizations();
  const contacts = useContacts();
  const { errors } = form.formState;
  const orgId = useWatch({ control: form.control, name: "organization_id" });
  const contactOptions = (contacts.data ?? [])
    .filter((c) => orgId !== null && c.organization_id === orgId)
    .map((c) => ({ value: c.id, label: c.name, hint: c.job_title ?? undefined }));

  const chooseOrganization = (next: number | null) => {
    const contact = contacts.data?.find((c) => c.id === form.getValues("contact_id"));
    if (contact && contact.organization_id !== next)
      form.setValue("contact_id", null, { shouldDirty: true });
  };

  return (
    <>
      <div className="grid grid-cols-2 gap-4">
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
                    field.onChange(v);
                    chooseOrganization(v as number | null);
                  }}
                  onBlur={field.onBlur}
                />
              )}
            />
          )}
        </Field>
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
                  placeholder={
                    orgId === null ? t("Choose an organization first") : t("Choose a contact")
                  }
                  noneLabel={t("No contact")}
                  emptyText={t("No contacts at this organization")}
                  options={contactOptions}
                  value={field.value}
                  onChange={field.onChange}
                  onBlur={field.onBlur}
                  // eslint-disable-next-line no-restricted-syntax -- off until an organization is chosen, in another field
                  disabled={orgId === null}
                />
              )}
            />
          )}
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t("Date")} required error={errors.issue_date?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="date"
              aria-describedby={describedBy}
              invalid={invalid}
              {...form.register("issue_date")}
            />
          )}
        </Field>
        <Field label={words.closingLabel} required error={errors.closing_date?.message}>
          {({ id, describedBy, invalid }) => (
            <Input
              id={id}
              type="date"
              aria-describedby={describedBy}
              invalid={invalid}
              {...form.register("closing_date")}
            />
          )}
        </Field>
      </div>
    </>
  );
}
