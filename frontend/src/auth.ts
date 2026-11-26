// Who is signed in. With Supabase, supabase-js keeps the session and refreshes the token
// before it expires, across tabs. In local mode the backend signs the token itself, and the
// session is kept in this browser's storage, or in memory when storage is blocked.
import {
  createClient,
  isAuthRetryableFetchError,
  type Session,
  type SupabaseClient,
} from "@supabase/supabase-js";
import { useSyncExternalStore } from "react";
import { api, ApiError } from "./api";
import { lang } from "./i18n";

export type Account = { id: string; email: string; name: string | null };
export type AuthConfig = { mode: "local" } | { mode: "supabase"; url: string; key: string };
export type LocalSession = { access_token: string; user: Account };

export const WRONG_PASSWORD = "Wrong email or password.";
export const SIGN_IN_UNREACHABLE =
  "Ordo can't reach the sign-in service. Check your connection and try again.";
export const TOO_MANY_TRIES = "Too many sign-in tries. Wait a minute, then try again.";

const SESSION_KEY = "ordo.session";

/** `undefined` until the session is known, `null` when nobody is signed in. */
let account: Account | null | undefined = undefined;
let started: string | null = null;
let supabase: SupabaseClient | null = null;
let stopListening: (() => void) | null = null;
let inMemory: LocalSession | null = null;

type AccountListener = (
  next: Account | null | undefined,
  previous: Account | null | undefined,
) => void;
const listeners = new Set<AccountListener>();

/** Changes each time someone signs in or out, so a late answer can tell it belongs to an earlier session. */
let session = 0;

function setAccount(next: Account | null | undefined) {
  const previous = account;
  if (sameAccount(previous, next)) return;
  if (previous?.id !== next?.id) session++;
  account = next;
  for (const listener of [...listeners]) listener(next, previous);
}

/** Which session is current: compare it before and after an await to know if it changed. */
export function currentSession(): number {
  return session;
}

const sameAccount = (a: Account | null | undefined, b: Account | null | undefined) =>
  a === b || (!!a && !!b && a.id === b.id && a.email === b.email && a.name === b.name);

/** Calls `listener` with the new and the previous account each time the person changes. */
export function onAccountChange(listener: AccountListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The person signed in: `undefined` while loading, `null` when signed out. */
export function useAccount(): Account | null | undefined {
  return useSyncExternalStore(subscribe, currentAccount);
}

const subscribe = (redraw: () => void) => onAccountChange(redraw);

export function currentAccount(): Account | null | undefined {
  return account;
}

/** Starts the session the way /api/health says. Calling it again with the same settings does nothing. */
export function startAuth(config: AuthConfig) {
  const key = JSON.stringify(config);
  if (started === key) return;
  stopAuth();
  started = key;
  if (config.mode === "local") {
    setAccount(readLocalSession()?.user ?? null);
    return;
  }
  supabase = createClient(config.url, config.key, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false },
  });
  const { data } = supabase.auth.onAuthStateChange((_event, session) =>
    setAccount(session ? fromSupabase(session) : null),
  );
  stopListening = () => data.subscription.unsubscribe();
}

/** Forgets everything held in memory, as a page reload does. The tests call it between tests. */
export function stopAuth() {
  stopListening?.();
  stopListening = null;
  supabase = null;
  started = null;
  inMemory = null;
  account = undefined;
}

function fromSupabase(session: Session): Account {
  const raw: unknown = session.user.user_metadata?.display_name;
  const name = typeof raw === "string" && raw.trim() ? raw.trim() : null;
  return { id: session.user.id, email: session.user.email ?? "", name };
}

function readLocalSession(): LocalSession | null {
  try {
    const stored = localStorage.getItem(SESSION_KEY);
    if (stored) return JSON.parse(stored) as LocalSession;
  } catch {
    // storage blocked: the session is in memory, if anywhere
  }
  return inMemory;
}

/** Keeps a local session in storage, or in memory when storage is blocked. */
export function keepLocalSession(session: LocalSession) {
  inMemory = session;
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // storage blocked: memory only, so it ends with the page
  }
  if (started) setAccount(session.user);
}

function forgetLocalSession() {
  inMemory = null;
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch {
    // storage blocked: nothing was stored
  }
}

/** Signs in, or throws an ApiError whose message says what went wrong. */
export async function signIn(email: string, password: string) {
  if (supabase) return signInWithSupabase(supabase, email, password);
  try {
    keepLocalSession(await api.post<LocalSession>("/local/sign-in", { email, password }));
  } catch (err) {
    if (!(err instanceof ApiError) || err.code === "wrong_password") throw err;
    throw new ApiError(0, "unreachable", SIGN_IN_UNREACHABLE);
  }
}

async function signInWithSupabase(client: SupabaseClient, email: string, password: string) {
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (isAuthRetryableFetchError(error) || (error?.status ?? 0) >= 500)
    throw new ApiError(0, "unreachable", SIGN_IN_UNREACHABLE);
  if (error?.status === 429) throw new ApiError(429, "too_many_tries", TOO_MANY_TRIES);
  if (error || !data.session) throw new ApiError(401, "wrong_password", WRONG_PASSWORD);
  setAccount(fromSupabase(data.session));
}

/** Ends the session on this device. */
export async function signOut() {
  forgetLocalSession();
  setAccount(null);
  await supabase?.auth.signOut({ scope: "local" });
}

/** The server said the session is over: sign out here, without waiting. */
export function expireSession() {
  void signOut();
}

/** The token for the Authorization header, refreshed first if it was about to expire. */
export async function getToken(): Promise<string | null> {
  if (supabase) return (await supabase.auth.getSession()).data.session?.access_token ?? null;
  if (!account) return null;
  return readLocalSession()?.access_token ?? null;
}

/** The person's name, or their email when they have none. */
export function displayName(person: Account): string {
  return person.name ?? person.email;
}

/** "Ayşe Demir" gives "AD", "Cem" gives "C", and an email alone its first letter. */
export function initials(person: Account): string {
  const first = (word: string) => [...word][0] ?? "";
  const words = person.name?.split(/\s+/).filter(Boolean) ?? [];
  const letters =
    words.length === 0
      ? first(person.email)
      : first(words[0]) + (words.length > 1 ? first(words[words.length - 1]) : "");
  return letters.toLocaleUpperCase(lang);
}
