import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, api, UNREACHABLE } from "./api";

function reply(status: number, body: unknown) {
  return vi
    .fn()
    .mockResolvedValue(
      new Response(typeof body === "string" ? body : JSON.stringify(body), { status }),
    );
}

afterEach(() => vi.restoreAllMocks());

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
