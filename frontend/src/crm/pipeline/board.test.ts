import { describe, expect, it } from "vitest";
import { setToday } from "../../format";
import type { Deal } from "../deals/api";
import { STAGES } from "../testing";
import { applyMoveResult, boardTotals, columnTotals, moveCard, toColumns, toDeals } from "./board";

setToday("2026-11-18");

let nextId = 1;
function deal(
  stage: string,
  position: number,
  value_cents: number,
  probability: number,
  close_date = "2026-12-01",
): Deal {
  return {
    id: nextId++,
    name: `D${nextId}`,
    organization_id: 1,
    organization_name: "Org",
    contact_id: null,
    contact_name: null,
    stage,
    value_cents,
    probability,
    close_date,
    position,
    is_late: false,
    expected_cents: Math.floor((value_cents * probability + 50) / 100),
    next_follow_up: null,
    last_activity_on: "2026-11-18",
    created_at: "2026-11-18T09:00:00",
    created_by_name: null,
  };
}

function board() {
  nextId = 1;
  const deals = [
    deal("new", 0, 100000, 10), // 1
    deal("new", 1, 12345, 10), // 2: expected 1,234.5 → 1,235
    deal("new", 2, 50000, 10), // 3
    deal("proposal", 0, 200000, 60), // 4
    deal("proposal", 1, 10005, 60), // 5
    deal("won", 0, 900000, 100), // 6
  ];
  return { deals, columns: toColumns(deals, STAGES) };
}

const ids = (c: Deal[]) => c.map((d) => d.id);

describe("board", () => {
  it("groups deals into the six columns in position order", () => {
    const { columns } = board();
    expect(Object.keys(columns)).toEqual([
      "new",
      "qualified",
      "proposal",
      "negotiation",
      "won",
      "lost",
    ]);
    expect(ids(columns.new)).toEqual([1, 2, 3]);
    expect(columns.lost).toEqual([]);
  });

  it("moves a card higher and lower within a column", () => {
    const { columns } = board();
    expect(ids(moveCard(columns, 3, "new", 0, STAGES).new)).toEqual([3, 1, 2]);
    expect(ids(moveCard(columns, 1, "new", 2, STAGES).new)).toEqual([2, 3, 1]);
    expect(moveCard(columns, 1, "new", 2, STAGES).new[2].probability).toBe(10);
  });

  it("moves a card across columns at the exact place, at the new stage's default probability", () => {
    const { columns } = board();
    const next = moveCard(columns, 2, "proposal", 1, STAGES);
    expect(ids(next.new)).toEqual([1, 3]);
    expect(ids(next.proposal)).toEqual([4, 2, 5]);
    const moved = next.proposal[1];
    expect(moved.stage).toBe("proposal");
    expect(moved.probability).toBe(60);
    expect(moved.expected_cents).toBe(7407); // 12,345 × 60 % = 7,407 cents
  });

  it("sets today's close date when a card is moved to Won or Lost", () => {
    const { columns } = board();
    const next = moveCard(columns, 1, "lost", 0, STAGES);
    expect(next.lost[0].close_date).toBe("2026-11-18");
    expect(next.lost[0].probability).toBe(0);
    expect(next.lost[0].is_late).toBe(false);
  });

  it("renumbers positions when flattened", () => {
    const { columns } = board();
    const flat = toDeals(moveCard(columns, 3, "new", 0, STAGES));
    expect(flat.filter((d) => d.stage === "new").map((d) => [d.id, d.position])).toEqual([
      [3, 0],
      [1, 1],
      [2, 2],
    ]);
  });

  it("totals count open deals only, and add up already-rounded cents", () => {
    const { columns } = board();
    expect(columnTotals(columns.new)).toEqual({
      count: 3,
      valueCents: 162345,
      expectedCents: 10000 + 1235 + 5000,
    });
    const totals = boardTotals(columns, STAGES);
    expect(totals.count).toBe(5);
    expect(totals.valueCents).toBe(100000 + 12345 + 50000 + 200000 + 10005);
    const sumOfColumns = STAGES.filter((s) => s.open).reduce(
      (n, s) => n + columnTotals(columns[s.key]).expectedCents,
      0,
    );
    expect(totals.expectedCents).toBe(sumOfColumns);
  });

  it("updates totals as soon as a card moves", () => {
    const { columns } = board();
    const next = moveCard(columns, 1, "won", 0, STAGES);
    expect(boardTotals(next, STAGES).count).toBe(4);
    expect(columnTotals(next.won).valueCents).toBe(1000000);
  });

  it("rolling back restores the exact previous order", () => {
    const { deals, columns } = board();
    const before = toDeals(columns);
    const moved = toDeals(moveCard(columns, 2, "proposal", 0, STAGES));
    expect(moved).not.toEqual(before);
    // Rollback is putting the snapshot back.
    expect(toColumns(before, STAGES)).toEqual(toColumns(deals, STAGES));
  });

  it("takes the server's column order after a move", () => {
    const { deals } = board();
    const saved = { ...deals[1], stage: "proposal", probability: 60, expected_cents: 7407 };
    const result = applyMoveResult(deals, {
      deal: saved,
      columns: { proposal: [4, 2, 5], new: [1, 3] },
    });
    const cols = toColumns(result, STAGES);
    expect(ids(cols.proposal)).toEqual([4, 2, 5]);
    expect(ids(cols.new)).toEqual([1, 3]);
  });
});
