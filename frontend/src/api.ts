import {
  useQueryClient,
  type Query,
  type QueryCache,
  type QueryClient,
  type QueryKey,
} from "@tanstack/react-query";

// The one way the frontend talks to the backend. Expected failures (404, 409, 422, server
// down) become an ApiError that the screens show; nothing here logs to the console.

import { useState } from "react";
import { currentSession, expireSession, getToken, type AuthConfig } from "./auth";
import { t } from "./i18n";
export const UNREACHABLE = "Ordo can't reach its server. Check that it's running, then try again.";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly fields: Record<string, string>;

  constructor(status: number, code: string, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.fields = fields;
  }

  get unreachable() {
    return this.code === "unreachable";
  }
}

type Method = "GET" | "POST" | "PUT" | "PATCH" | "DELETE";

const noCompanyListeners = new Set<() => void>();

/** Called when the server says the person signed in now belongs to no company (they were
 * removed from it). The sign-in gate then shows the setup screen. */
export function onNoCompany(listener: () => void): () => void {
  noCompanyListeners.add(listener);
  return () => noCompanyListeners.delete(listener);
}

/** JSON when there's a body, and the signed-in person's token. */
async function headersFor(body: unknown): Promise<Record<string, string>> {
  const headers: Record<string, string> = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const token = await getToken();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

/**
 * An answer that changes what the person signed in now can see. A late answer to a request from
 * an earlier session leaves the person signed in now alone, so the caller checks the session.
 */
function onSessionError(status: number, code: string | undefined) {
  // The session is over (expired, or the person was removed): back to the sign-in screen.
  if (status === 401 && code === "unauthorized") expireSession();
  // They were taken out of their company: the setup screen.
  if (status === 403 && code === "no_company")
    for (const listener of noCompanyListeners) listener();
}

export async function request<T>(method: Method, path: string, body?: unknown): Promise<T> {
  const headers = await headersFor(body);
  // Read after the token, so the number names the session the token belongs to.
  const session = currentSession();
  let res: Response;
  try {
    res = await fetch(`/api${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "unreachable", UNREACHABLE);
  }
  const text = await res.text();
  let data: unknown = undefined;
  try {
    data = text ? JSON.parse(text) : undefined;
  } catch {
    data = undefined;
  }
  if (res.ok) return data as T;

  const err = (
    data as { error?: { code?: string; message?: string; fields?: Record<string, string> } }
  )?.error;
  if (!err) {
    // A 5xx without Ordo's error shape comes from the dev proxy: the backend isn't running.
    if (res.status >= 500) throw new ApiError(0, "unreachable", UNREACHABLE);
    throw new ApiError(res.status, "http_error", "Something went wrong. Try again.");
  }
  if (session === currentSession()) onSessionError(res.status, err.code);
  throw new ApiError(
    res.status,
    err.code ?? "error",
    err.message ?? "Something went wrong.",
    err.fields ?? {},
  );
}

export const api = {
  get: <T>(path: string) => request<T>("GET", path),
  post: <T>(path: string, body?: unknown) => request<T>("POST", path, body ?? {}),
  put: <T>(path: string, body: unknown) => request<T>("PUT", path, body),
  patch: <T>(path: string, body: unknown) => request<T>("PATCH", path, body),
  del: (path: string) => request<void>("DELETE", path),
};

export type Health = { ok: boolean; today: string; auth: AuthConfig };

/** What went wrong, in the chosen language. The server's English message is the key. */
export function errorMessage(err: unknown): string {
  return err instanceof ApiError ? t(err.message) : t("Something went wrong. Try again.");
}

/** Every save or delete can change counts on other screens, so everything is refreshed. */
export function refreshAll(qc: QueryClient, except: ReadonlySet<Query> = new Set()) {
  return qc.invalidateQueries({
    predicate: (q) => q.queryKey[0] !== "stages" && q.queryKey[0] !== "health" && !except.has(q),
  });
}

/**
 * Leaves the page of a record just deleted from it: goes to its list (`go`), reloads everything
 * but what was loaded for the record (`gone`, such as its own key and its timeline's), and drops
 * that once nothing watches it. Reloading everything, or dropping a query the page still watched
 * (the page leaves the screen only after the navigation is drawn), made the page ask for the
 * deleted record and its timeline again, a 404 in the console (27 Dec 2026, U2).
 */
async function leaveDeleted(qc: QueryClient, go: () => void, gone: QueryKey[]) {
  const cache = qc.getQueryCache();
  const loaded = new Set(gone.flatMap((queryKey) => cache.findAll({ queryKey })));
  await Promise.all(gone.map((queryKey) => qc.cancelQueries({ queryKey })));
  go();
  dropWhenUnwatched(cache, loaded);
  await refreshAll(qc, loaded);
}

/**
 * For a record page: `leave` runs `leaveDeleted`, and `leaving` turns true as it navigates, so the
 * page shows Loading instead of the deleted record until it leaves the screen, as it did when the
 * record's query was dropped first (and fetched again). A page can stay up for seconds after
 * the navigation (the end-to-end bill test saw its Accounting panel for over 7 s).
 */
export function useLeaveDeleted() {
  const qc = useQueryClient();
  const [leaving, setLeaving] = useState(false);
  const leave = (go: () => void, gone: QueryKey[]) =>
    leaveDeleted(
      qc,
      () => {
        setLeaving(true);
        go();
      },
      gone,
    );
  return { leaving, leave };
}

function dropWhenUnwatched(cache: QueryCache, queries: ReadonlySet<Query>) {
  const left = new Set(queries);
  const drop = () => {
    for (const query of left) {
      if (query.getObserversCount() > 0) continue;
      cache.remove(query);
      left.delete(query);
    }
    if (left.size === 0) stop();
  };
  const stop = cache.subscribe((event) => {
    if (event.type === "observerRemoved") drop();
  });
  drop();
}

export function useRefreshAll() {
  const qc = useQueryClient();
  return () => refreshAll(qc);
}
