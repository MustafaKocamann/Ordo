import { describe, expect, it, vi } from "vitest";
import { withColumn, withValue, type Mapping } from "./api";
import { decode, readText } from "./readText";

describe("reading a chosen file", () => {
  it("reads UTF-8 and drops a byte-order mark", async () => {
    const bytes = new Uint8Array([0xef, 0xbb, 0xbf, ...new TextEncoder().encode("Ad;Kuruluş\n")]);
    expect(await readText(new Blob([bytes]))).toBe("Ad;Kuruluş\n");
  });

  it("reads Windows-1254 when the bytes aren't UTF-8, as Excel saves a Turkish CSV", () => {
    // "Kuruluş;Aşama" with ş as 0xFE, the Windows-1254 byte, which is never valid alone in UTF-8.
    const bytes = new Uint8Array([
      ...new TextEncoder().encode("Kurulu"),
      0xfe,
      0x3b,
      ...new TextEncoder().encode("A"),
      0xfe,
      ...new TextEncoder().encode("ama"),
    ]);
    expect(decode(bytes)).toBe("Kuruluş;Aşama");
  });

  it("fails when the browser can't read the file", async () => {
    class Broken {
      error = new DOMException("Not readable", "NotReadableError");
      onerror: (() => void) | null = null;
      readAsArrayBuffer() {
        queueMicrotask(() => this.onerror?.());
      }
    }
    vi.stubGlobal("FileReader", Broken);
    await expect(readText(new Blob(["x"]))).rejects.toThrow("Not readable");
    vi.unstubAllGlobals();
  });
});

describe("changing a mapping", () => {
  const mapping: Mapping = {
    kind: "contacts",
    columns: ["name", "email", null],
    amounts: "dot",
    dates: "iso",
    values: { status: { Hot: "lead" } },
  };

  it("gives a field to one column only", () => {
    expect(withColumn(mapping, 2, "email").columns).toEqual(["name", null, "email"]);
    expect(withColumn(mapping, 0, null).columns).toEqual([null, "email", null]);
  });

  it("adds, changes and clears a value's match", () => {
    expect(withValue(mapping, "status", "Warm", "qualified").values.status).toEqual({
      Hot: "lead",
      Warm: "qualified",
    });
    expect(withValue(mapping, "status", "Hot", "").values.status).toEqual({});
    expect(mapping.values.status).toEqual({ Hot: "lead" });
  });
});
