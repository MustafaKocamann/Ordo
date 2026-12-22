import { BookOpen } from "lucide-react";
import { useId } from "react";
import { t } from "../i18n";
import { EmptyState, LoadError, Loading } from "../ui/states";
import { useSourceEntries, type Entry, type Source } from "./api";
import { EntryTable } from "./EntryTable";

/** A payment and its reversals; every other entry is the document's own (its issue, or its adding). */
const isPayment = (entry: Entry) => /^(invoice|bill)_paid(_reversed)?$/.test(entry.event);

function Group({ title, entries }: { title: string; entries: Entry[] }) {
  const id = useId();
  if (entries.length === 0) return null;
  return (
    <section aria-labelledby={id} className="flex flex-col gap-5">
      <h3 id={id} className="text-[13px] font-semibold uppercase tracking-wide text-ink-muted">
        {title}
      </h3>
      {entries.map((entry) => (
        <EntryTable key={entry.id} entry={entry} />
      ))}
    </section>
  );
}

/** The entries an invoice or a bill made: its own, then its payment's, newest first in each. */
export function AccountingPanel({ kind, id }: { kind: Source["kind"]; id: number }) {
  const entries = useSourceEntries(kind, id);
  const heading = useId();
  return (
    <section className="panel mt-5" aria-labelledby={heading}>
      <h2 id={heading} className="mb-4">
        {t("Accounting")}
      </h2>
      {entries.isPending ? (
        <Loading />
      ) : entries.data === undefined ? (
        <LoadError error={entries.error} />
      ) : entries.data.entries.length === 0 ? (
        <EmptyState icon={BookOpen} message={t("No entries yet.")} compact />
      ) : (
        <div className="flex flex-col gap-8">
          <Group
            title={kind === "invoice" ? t("Invoice") : t("Bill")}
            entries={entries.data.entries.filter((e) => !isPayment(e))}
          />
          <Group title={t("Payment")} entries={entries.data.entries.filter(isPayment)} />
        </div>
      )}
    </section>
  );
}
