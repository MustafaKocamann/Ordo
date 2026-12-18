import { Receipt } from "lucide-react";
import { DocumentPage } from "../documents/DocumentPage";
import { DocumentsPage } from "../documents/DocumentsPage";
import { INVOICES } from "./kind";

export const InvoicesPage = () => <DocumentsPage kind={INVOICES} icon={Receipt} />;
export const InvoicePage = () => <DocumentPage kind={INVOICES} />;
