import { useEffect, useState } from "react";
import { t } from "../../i18n";
import type { PdfData } from "../documents/api";

/** A moment after the last change, the preview is drawn again. */
export const REDRAW_AFTER_MS = 400;

const makePdf = async (data: PdfData) => (await import("./render")).pdfBlob(data);

/** The PDF itself, as the customer will see it, in the browser's own viewer. */
export function PdfPreview({ data }: { data: PdfData }) {
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const key = JSON.stringify(data);

  useEffect(() => {
    let current: string | null = null;
    let stale = false;
    const timer = window.setTimeout(() => {
      makePdf(JSON.parse(key) as PdfData).then(
        (blob) => {
          if (stale) return;
          current = URL.createObjectURL(blob);
          setUrl(current);
          setFailed(false);
        },
        () => !stale && setFailed(true),
      );
    }, REDRAW_AFTER_MS);
    return () => {
      stale = true;
      window.clearTimeout(timer);
      // The old file is let go once the next one is showing.
      if (current) {
        const old = current;
        window.setTimeout(() => URL.revokeObjectURL(old), REDRAW_AFTER_MS * 4);
      }
    };
  }, [key]);

  return (
    <div className="aspect-[210/297] w-full overflow-hidden rounded-[10px] bg-mist-tint">
      {failed ? (
        <p className="p-6 text-sm text-ink-muted">{t("The preview couldn't be drawn.")}</p>
      ) : url ? (
        <iframe
          title={t("PDF preview")}
          src={`${url}#toolbar=0&navpanes=0&view=FitH`}
          className="h-full w-full"
        />
      ) : (
        <p className="p-6 text-sm text-ink-muted">{t("Drawing the preview…")}</p>
      )}
    </div>
  );
}

/** Saves the document as a PDF file with this name. */
export async function downloadPdf(data: PdfData, fileName: string) {
  const url = URL.createObjectURL(await makePdf(data));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
