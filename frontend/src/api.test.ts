import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, UNREACHABLE } from "./api";
import { currentAccount, keepLocalSession, signOut, startAuth, stopAuth } from "./auth";

function reply(status: number, body: unknown) {
  return vi
    .fn()
    .mockResolvedValue(
      new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
    );
}

afterEach(() => {
  stopAuth();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function failure(p: Promise<unknown>): Promise<ApiError> {
  return p.then(
    () => {
      throw new Error("expected the request to fail");
    },
    (e: ApiError) => e,
  );
}

describe("api", () => {
  it("returns the JSON body on success", async () => {
    vi.stubGlobal("fetch", reply(200, { ok: true, today: "2026-11-18" }));
    await expect(api.get("/health")).resolves.toEqual({ ok: true, today: "2026-11-18" });
  });

  it("turns the error shape into an ApiError with field messages", async () => {
    const body = {
      error: {
        code: "conflict",
        message: "Another contact already uses this email",
        fields: { email: "Another contact already uses this email" },
      },
    };
    vi.stubGlobal("fetch", reply(409, body));
    const err = await failure(api.post("/contacts", {}));
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(409);
    expect(err.code).toBe("conflict");
    expect(err.fields).toEqual({ email: "Another contact already uses this email" });
  });

  it("treats a failed fetch and a bare proxy 5xx as unreachable", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("Failed to fetch")));
    let err = await failure(api.get("/deals"));
    expect(err.unreachable).toBe(true);
    expect(err.message).toBe(UNREACHABLE);

    vi.stubGlobal("fetch", reply(502, ""));
    err = await failure(api.get("/deals"));
    expect(err.unreachable).toBe(true);
  });

  it("keeps a real server error as a server error", async () => {
    vi.stubGlobal(
      "fetch",
      reply(500, {
        error: { code: "server_error", message: "Something went wrong on the server.", fields: {} },
      }),
    );
    const err = await failure(api.get("/deals"));
    expect(err.unreachable).toBe(false);
    expect(err.code).toBe("server_error");
  });

  it("never logs expected 4xx responses", async () => {
    const log = vi.spyOn(console, "error");
    for (const status of [404, 409, 422]) {
      vi.stubGlobal("fetch", reply(status, { error: { code: "x", message: "m", fields: {} } }));
      await api.get("/x").catch(() => undefined);
    }
    expect(log).not.toHaveBeenCalled();
  });
});

describe("the session", () => {
  const AYSE = { id: "local-ayse", email: "ayse@ordo.local", name: "Ayşe Demir" };
  const signedIn = () => {
    keepLocalSession({ access_token: "token-ayse", user: AYSE });
    startAuth({ mode: "local" });
  };

  it("sends the token on every request", async () => {
    signedIn();
    const fetch = vi.fn<(url: string, init: RequestInit) => Promise<Response>>(
      async () => new Response("{}"),
    );
    vi.stubGlobal("fetch", fetch);
    await api.get("/deals");
    await api.post("/deals", { name: "Order" });
    for (const [, init] of fetch.mock.calls)
      expect(new Headers(init.headers).get("Authorization")).toBe("Bearer token-ayse");
    expect(new Headers(fetch.mock.calls[1][1].headers).get("Content-Type")).toBe(
      "application/json",
    );
  });

  it("sends no token when nobody is signed in", async () => {
    startAuth({ mode: "local" });
    const fetch = reply(200, {});
    vi.stubGlobal("fetch", fetch);
    await api.get("/health");
    expect(new Headers(fetch.mock.calls[0][1].headers).has("Authorization")).toBe(false);
  });

  it("ends the session on a 401 unauthorized, and not on a wrong password", async () => {
    signedIn();
    const wrong = { error: { code: "wrong_password", message: "Wrong email or password." } };
    vi.stubGlobal("fetch", reply(401, wrong));
    expect((await failure(api.post("/local/sign-in", {}))).code).toBe("wrong_password");
    expect(currentAccount()).toEqual(AYSE);

    const ended = { error: { code: "unauthorized", message: "Sign in to continue." } };
    vi.stubGlobal("fetch", reply(401, ended));
    const err = await failure(api.get("/deals"));
    expect(err.status).toBe(401);
    expect(err.message).toBe("Sign in to continue.");
    expect(currentAccount()).toBeNull();
  });

  it("leaves the next person signed in when a 401 for the one before arrives late", async () => {
    signedIn();
    let answer: ((r: Response) => void) | undefined;
    vi.stubGlobal("fetch", () => new Promise<Response>((resolve) => (answer = resolve)));
    const late = failure(api.get("/deals"));
    await vi.waitFor(() => expect(answer).toBeDefined());
    await signOut();
    const SAM = { id: "local-sam", email: "sam@ordo.local", name: null };
    keepLocalSession({ access_token: "token-sam", user: SAM });

    const ended = { error: { code: "unauthorized", message: "Sign in to continue." } };
    answer!(new Response(JSON.stringify(ended), { status: 401 }));
    expect((await late).status).toBe(401);
    expect(currentAccount()).toEqual(SAM);
  });
});
