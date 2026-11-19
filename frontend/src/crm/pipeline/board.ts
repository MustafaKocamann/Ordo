// The pipeline board as plain functions over the cached deal list, so unit tests can call them.
import { today } from "../../format";
import { expectedCents, type Deal, type MoveResult, type Stage } from "../deals/api";

export type Columns = Record<string, Deal[]>;

/** Deals grouped by stage, each column in position order. */
export function toColumns(deals: Deal[], stages: Stage[]): Columns {
  const columns: Columns = Object.fromEntries(stages.map((s) => [s.key, [] as Deal[]]));
  for (const d of deals) (columns[d.stage] ??= []).push(d);
  for (const key of Object.keys(columns))
    columns[key].sort((a, b) => a.position - b.position || a.id - b.id);
  return columns;
}

/** Back to a flat list, with positions 0…n−1 in every column. */
export function toDeals(columns: Columns): Deal[] {
  return Object.values(columns).flatMap((col) =>
    col.map((d, position) => (d.position === position ? d : { ...d, position })),
  );
}

/**
 * Move a card to a place in a column, applying the stage-change rules the server applies:
 * the new stage's default probability, and today's close date for Won or Lost.
 */
export function moveCard(
  columns: Columns,
  dealId: number,
  toStage: string,
  toIndex: number,
  stages: Stage[],
): Columns {
  const from = Object.keys(columns).find((k) => columns[k].some((d) => d.id === dealId));
  if (!from) return columns;
  const deal = columns[from].find((d) => d.id === dealId)!;
  const next: Columns = { ...columns, [from]: columns[from].filter((d) => d.id !== dealId) };
  let moved = deal;
  if (from !== toStage) {
    const stage = stages.find((s) => s.key === toStage)!;
    const closes = toStage === "won" || toStage === "lost";
    const probability = stage.probability;
    const close_date = closes ? today() : deal.close_date;
    moved = {
      ...deal,
      stage: toStage,
      probability,
      close_date,
      expected_cents: expectedCents(deal.value_cents, probability),
      is_late: stage.open && close_date < today(),
    };
  }
  const target = [...(next[toStage] ?? [])];
  target.splice(Math.max(0, Math.min(toIndex, target.length)), 0, moved);
  next[toStage] = target;
  return next;
}

export type Totals = { count: number; valueCents: number; expectedCents: number };

/** A column's count, value and expected revenue: the sum of each deal's already-rounded cents. */
export function columnTotals(deals: Deal[]): Totals {
  return deals.reduce(
    (t, d) => ({
      count: t.count + 1,
      valueCents: t.valueCents + d.value_cents,
      expectedCents: t.expectedCents + d.expected_cents,
    }),
    { count: 0, valueCents: 0, expectedCents: 0 },
  );
}

/** The summary bar: open deals only. */
export function boardTotals(columns: Columns, stages: Stage[]): Totals {
  const open = stages.filter((s) => s.open).flatMap((s) => columns[s.key] ?? []);
  return columnTotals(open);
}

/** Take the server's answer: the saved deal and the order of both columns it touched. */
export function applyMoveResult(deals: Deal[], result: MoveResult): Deal[] {
  const byId = new Map(deals.map((d) => [d.id, d]));
  byId.set(result.deal.id, result.deal);
  for (const ids of Object.values(result.columns)) {
    ids.forEach((id, position) => {
      const d = byId.get(id);
      if (d) byId.set(id, { ...d, position });
    });
  }
  return [...byId.values()];
}
