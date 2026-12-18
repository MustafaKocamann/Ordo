import { DocumentPage } from "../documents/DocumentPage";
import { DocumentsPage } from "../documents/DocumentsPage";
import { QUOTES } from "./kind";

export const QuotesPage = () => <DocumentsPage kind={QUOTES} />;
export const QuotePage = () => <DocumentPage kind={QUOTES} />;
