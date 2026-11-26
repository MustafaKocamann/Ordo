import { AuthApiError, AuthRetryableFetchError } from "@supabase/supabase-js";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  currentAccount,
  displayName,
  expireSession,
  getToken,
  initials,
  onAccountChange,
  signIn,
  signOut,
  startAuth,
  stopAuth,
  SIGN_IN_UNREACHABLE,
  TOO_MANY_TRIES,
} from "./auth";
import { applyLanguage } from "./i18n";

// A stand-in for supabase-js's auth client: the unit tests never reach Supabase.
const supabase = vi.hoisted(() => {
  let listener: ((event: string, session: unknown) => void) | undefined;
  return {
    emit: (event: string, session: unknown) => listener?.(event, session),
    signInWithPassword: vi.fn(),
    signOut: vi.fn(async () => {
      listener?.("SIGNED_OUT", null);
      return { error: null };
    }),
    getSession: vi.fn(),
    onAuthStateChange: vi.fn((callback: (event: string, session: unknown) => void) => {
      listener = callback;
      return { data: { subscription: { unsubscribe: () => (listener = undefined) } } };
    }),
  };
});
vi.mock("@supabase/supabase-js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@supabase/supabase-js")>()),
  createClient: () => ({ auth: supabase }),
}));

const AYSE = { id: "local-ayse", email: "ayse@ordo.local", name: "Ayşe Demir" };

/** The backend's local sign-in: the right pair gets a token, anything else 401 wrong_password. */
function localBackend() {
  const fetch = vi.fn(async (_url: string, init: RequestInit = {}) => {
    const { email, password } = JSON.parse(String(init.body));
    if (email === AYSE.email && password === "ordo-local")
      return new Response(JSON.stringify({ access_token: "token-ayse", user: AYSE }));
    const error = { code: "wrong_password", message: "Wrong email or password.", fields: {} };
    return new Response(JSON.stringify({ error }), { status: 401 });
  });
  vi.stubGlobal("fetch", fetch);
  return fetch;
}

const failure = (p: Promise<unknown>) =>
  p.then(
    () => {
      throw new Error("expected it to fail");
    },
    (e: Error) => e,
  );

afterEach(() => {
  stopAuth();
  localStorage.clear();
  applyLanguage("en");
  vi.restoreAllMocks();
  vi.clearAllMocks();
  vi.unstubAllGlobals();
});

describe("names", () => {
  it("makes initials from the name, else the email, in the interface language", () => {
    expect(initials(AYSE)).toBe("AD");
    expect(initials({ id: "c", email: "cem@team.test", name: "Cem" })).toBe("C");
    expect(initials({ id: "s", email: "sam@ordo.local", name: null })).toBe("S");
    applyLanguage("tr");
    expect(initials({ id: "i", email: "x@team.test", name: "ilker" })).toBe("İ");
  });

  it("shows the email when there's no name", () => {
    expect(displayName(AYSE)).toBe("Ayşe Demir");
    expect(displayName({ id: "s", email: "sam@ordo.local", name: null })).toBe("sam@ordo.local");
  });
});

describe("local sign-in", () => {
  it("starts signed out, and keeps the session across a restart", async () => {
    localBackend();
    startAuth({ mode: "local" });
    expect(currentAccount()).toBeNull();
    expect(await getToken()).toBeNull();

    await signIn("ayse@ordo.local", "ordo-local");
    expect(currentAccount()).toEqual(AYSE);

    stopAuth();
    expect(currentAccount()).toBeUndefined();
    startAuth({ mode: "local" });
    expect(currentAccount()).toEqual(AYSE);
    expect(await getToken()).toBe("token-ayse");
  });

  it("keeps the session in memory when storage is blocked", async () => {
    localBackend();
    const blocked = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(blocked);
    startAuth({ mode: "local" });
    await signIn("ayse@ordo.local", "ordo-local");
    expect(currentAccount()).toEqual(AYSE);
    expect(await getToken()).toBe("token-ayse");

    await signOut();
    expect(currentAccount()).toBeNull();
  });

  it("says so when the password is wrong, and stays signed out", async () => {
    localBackend();
    startAuth({ mode: "local" });
    const err = await failure(signIn("ayse@ordo.local", "nope"));
    expect(err.message).toBe("Wrong email or password.");
    expect(currentAccount()).toBeNull();
  });

  it("says the sign-in service can't be reached when the server is down", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    startAuth({ mode: "local" });
    const err = await failure(signIn("ayse@ordo.local", "ordo-local"));
    expect(err.message).toBe(SIGN_IN_UNREACHABLE);
  });

  it("ends the session when it expires or on signing out, and tells the listeners", async () => {
    localBackend();
    startAuth({ mode: "local" });
    const changes: unknown[] = [];
    const stop = onAccountChange((next, previous) => changes.push([previous, next]));
    await signIn("ayse@ordo.local", "ordo-local");
    expireSession();
    expect(currentAccount()).toBeNull();
    expect(await getToken()).toBeNull();
    stop();
    await signIn("ayse@ordo.local", "ordo-local");
    expect(changes).toEqual([
      [null, AYSE],
      [AYSE, null],
    ]);
    startAuth({ mode: "local" });
    expect(currentAccount()).toEqual(AYSE);
  });
});

describe("Supabase sign-in", () => {
  const SUPABASE = { mode: "supabase", url: "https://example.test", key: "pk" } as const;
  const session = (name: unknown) => ({
    access_token: "sb-token",
    user: { id: "u-cem", email: "cem@team.test", user_metadata: { display_name: name } },
  });

  it("waits for the stored session, then takes the person from it", async () => {
    startAuth(SUPABASE);
    expect(currentAccount()).toBeUndefined();
    supabase.emit("INITIAL_SESSION", session("  Cem Kaya "));
    expect(currentAccount()).toEqual({ id: "u-cem", email: "cem@team.test", name: "Cem Kaya" });

    supabase.getSession.mockResolvedValue({ data: { session: session("Cem Kaya") } });
    expect(await getToken()).toBe("sb-token");

    supabase.emit("USER_UPDATED", session("   "));
    expect(currentAccount()?.name).toBeNull();
  });

  it("signs in with the password, and maps each failure to its message", async () => {
    startAuth(SUPABASE);
    supabase.emit("INITIAL_SESSION", null);
    expect(currentAccount()).toBeNull();

    supabase.signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: new AuthApiError("Invalid login credentials", 400, "invalid_credentials"),
    });
    expect((await failure(signIn("cem@team.test", "nope"))).message).toBe(
      "Wrong email or password.",
    );

    supabase.signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: new AuthRetryableFetchError("Failed to fetch", 0),
    });
    expect((await failure(signIn("cem@team.test", "right"))).message).toBe(SIGN_IN_UNREACHABLE);

    // Too many tries isn't a wrong password: saying it is sends the person to retype a right one.
    supabase.signInWithPassword.mockResolvedValueOnce({
      data: { session: null },
      error: new AuthApiError("Request rate limit reached", 429, "over_request_rate_limit"),
    });
    expect((await failure(signIn("cem@team.test", "right"))).message).toBe(TOO_MANY_TRIES);

    supabase.signInWithPassword.mockImplementationOnce(async () => {
      supabase.emit("SIGNED_IN", session("Cem"));
      return { data: { session: session("Cem") }, error: null };
    });
    await signIn("cem@team.test", "right");
    expect(supabase.signInWithPassword).toHaveBeenLastCalledWith({
      email: "cem@team.test",
      password: "right",
    });
    expect(currentAccount()?.name).toBe("Cem");
  });

  it("signs out on this device only, also when the session ends", async () => {
    startAuth(SUPABASE);
    supabase.emit("INITIAL_SESSION", session("Cem"));
    await signOut();
    expect(supabase.signOut).toHaveBeenLastCalledWith({ scope: "local" });
    expect(currentAccount()).toBeNull();

    supabase.emit("SIGNED_IN", session("Cem"));
    expireSession();
    expect(currentAccount()).toBeNull();
    expect(supabase.signOut).toHaveBeenCalledTimes(2);
  });

  it("starts once for the same settings", () => {
    startAuth(SUPABASE);
    startAuth(SUPABASE);
    expect(supabase.onAuthStateChange).toHaveBeenCalledTimes(1);
  });
});
