// A kind of document (quote or invoice): what differs between the two, and loading and saving.
import { useMutation, useQuery } from "@tanstack/react-query";
import { api, useRefreshAll } from "../../api";
import {
  documentToApi,
  type DocumentForm,
  type documentSchema,
  type SalesDocument,
  type SalesDocumentWithLines,
} from "./api";

/** A change of status from the document's page. */
export type StatusAction = {
  /** The endpoint after the document's path: send, accept, decline, pay, unpay, invoice. */
  key: string;
  label: string;
  /** The toast once it's done. */
  done: string;
  /** Answered with a new document (Create invoice), opened at this path. */
  opens?: string;
  /** An existing document to open without posting an action. */
  href?: string;
};

/** A choice in the list's filter: which shown statuses it holds. */
export type Filter = { value: string; label: string; statuses: string[] | null };

export type DocumentKind = {
  what: "quote" | "invoice";
  /** The query key and the API path: "quotes" or "invoices". */
  plural: string;
  prefix: string;
  closingField: "expiry_date" | "due_date";
  schema: ReturnType<typeof documentSchema>;
  /** Every word that differs, in the chosen language; a function so it reads the language now. */
  words: () => {
    title: string;
    newTitle: string;
    list: string;
    backToList: string;
    closingLabel: string;
    recipientLabel: string;
    save: string;
    saved: string;
    deleted: string;
    newButton: string;
    fileName: string;
  };
  /** The status changes a document in this shown status offers, the main one last. */
  actions: (status: string) => StatusAction[];
  filters: () => Filter[];
};

type Raw = SalesDocument & Record<string, unknown>;

/** The API's expiry_date or due_date, as the closing_date the screens use. */
function withClosing<T extends Raw>(kind: DocumentKind, raw: T): T {
  return { ...raw, closing_date: raw[kind.closingField] as string };
}

export const useDocuments = (kind: DocumentKind) =>
  useQuery({
    queryKey: [kind.plural],
    queryFn: async () => (await api.get<Raw[]>(`/${kind.plural}`)).map((r) => withClosing(kind, r)),
  });

export const fetchDocument = async (kind: DocumentKind, id: number) =>
  withClosing(kind, await api.get<SalesDocumentWithLines & Raw>(`/${kind.plural}/${id}`));

export const useDocument = (kind: DocumentKind, id: number | null) =>
  useQuery({
    queryKey: [kind.plural, id],
    queryFn: () => fetchDocument(kind, id ?? 0),
    enabled: id !== null,
  });

/** Saves the form: a new draft, or the draft with this id. Answers with the saved document. */
export function useSaveDocument(kind: DocumentKind, id: number | null) {
  const refresh = useRefreshAll();
  return useMutation({
    mutationFn: async (form: DocumentForm) => {
      const body = documentToApi(form, kind.closingField);
      const saved = id
        ? await api.put<SalesDocumentWithLines & Raw>(`/${kind.plural}/${id}`, body)
        : await api.post<SalesDocumentWithLines & Raw>(`/${kind.plural}`, body);
      return withClosing(kind, saved);
    },
    onSuccess: refresh,
  });
}

/** Posts a status change, a copy or a new invoice. Answers with the document it gives back. */
export async function postAction(kind: DocumentKind, id: number, action: string) {
  return withClosing(
    kind,
    await api.post<SalesDocumentWithLines & Raw>(`/${kind.plural}/${id}/${action}`),
  );
}
