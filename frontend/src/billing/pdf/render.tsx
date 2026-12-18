// Turns a document into a PDF file. Loaded only when a quote or invoice page needs it, so the
// PDF library stays out of the rest of the app.
import { pdf } from "@react-pdf/renderer";
import type { PdfData } from "../documents/api";
import { DocumentPdf } from "./DocumentPdf";

export function pdfBlob(data: PdfData): Promise<Blob> {
  return pdf(<DocumentPdf data={data} />).toBlob();
}
