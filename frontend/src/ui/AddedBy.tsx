import { dateLabel } from "../format";
import { t } from "../i18n";

/** The line under a record's title: who added it and when, or that the sample data did. */
export function AddedBy({ name, at }: { name: string | null; at: string }) {
  const date = dateLabel(at);
  return (
    <p className="mt-0.5 text-[13px] text-ink-muted">
      {name === null
        ? t("Added with the sample data on {{date}}", { date })
        : t("Added by {{name}} on {{date}}", { name, date })}
    </p>
  );
}
