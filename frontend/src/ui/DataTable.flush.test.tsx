// The search box and the rows stay in step because DataTable applies address changes at once
// (flushSync). Without it, React Router applies them as a transition, and under load the rows fell
// a step behind the box. Only the end-to-end suite saw that, under load, so these guard it here.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fireEvent, render, screen } from "@testing-library/react";
import { Users } from "lucide-react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

const calls: unknown[] = [];
vi.mock("react-router", async (original) => {
  const actual = await original<typeof import("react-router")>();
  return {
    ...actual,
    useSearchParams: () => {
      const [params, set] = actual.useSearchParams();
      return [
        params,
        (next: URLSearchParams, options?: object) => (calls.push(options), set(next, options)),
      ] as const;
    },
  };
});

const { DataTable } = await import("./DataTable");

describe("DataTable address changes", () => {
  it("are applied at once, not as a transition", () => {
    render(
      <MemoryRouter>
        <DataTable
          rows={[{ id: 1, name: "Northgate Supply" }]}
          columns={[{ id: "name", accessorKey: "name", header: "Name" }]}
          noun="organizations"
          icon={Users}
          hrefFor={(r) => `/o/${r.id}`}
          defaultSort={{ id: "name" }}
          onEdit={vi.fn()}
          onDelete={vi.fn()}
          newAction={null}
        />
      </MemoryRouter>,
    );
    fireEvent.change(screen.getByRole("searchbox"), { target: { value: "north" } });
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.every((o) => (o as { flushSync?: boolean } | undefined)?.flushSync === true)).toBe(
      true,
    );
  });

  it("need the app's router from react-router/dom, without which flushSync does nothing", () => {
    const main = readFileSync(join(__dirname, "..", "main.tsx"), "utf8");
    expect(main).toMatch(/import \{[^}]*\bRouterProvider\b[^}]*\} from "react-router\/dom"/);
  });
});
