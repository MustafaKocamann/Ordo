import {
  closestCenter,
  DndContext,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
  getFirstCollision,
  pointerWithin,
  rectIntersection,
  type Announcements,
  type CollisionDetection,
  type DragEndEvent,
  type DragOverEvent,
  type DragStartEvent,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  arrayMove,
  SortableContext,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { useRefreshAll } from "../../api";
import { currentSession } from "../../auth";
import { dateLabel, daysBetween, lateLabel, money, percent, today } from "../../format";
import { t } from "../../i18n";
import { PageHeader } from "../../ui/AppLayout";
import { NextStep, QuietBadge, STAGE_STYLE } from "../../ui/badges";
import { LoadError, Loading } from "../../ui/states";
import { moveDeal, useDeals, useStages, type Deal, type Stage } from "../deals/api";
import { DealForm } from "../deals/DealForm";
import { quietDays } from "../deals/api";
import {
  applyMoveResult,
  boardTotals,
  columnTotals,
  moveCard,
  toColumns,
  toDeals,
  type Columns,
} from "./board";

const COLUMN = "column:";
const MOVE_FAILED = "Couldn't move the deal. It's back where it was.";

export function PipelinePage() {
  const stages = useStages();
  const list = useDeals();
  const qc = useQueryClient();
  const refresh = useRefreshAll();
  const [adding, setAdding] = useState<string | null>(null);
  const [dragging, setDragging] = useState<Columns | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const start = useRef<{ stage: string; index: number } | null>(null);
  // A drop also fires a click on the card; this swallows it for a moment.
  const justDropped = useRef(false);

  const saved = useMemo(() => toColumns(list.data ?? [], stages), [list.data, stages]);
  const columns = dragging ?? saved;
  const latest = useRef(columns);
  useLayoutEffect(() => {
    latest.current = columns;
  });

  // dnd-kit's multi-column pattern: right after a card changes column, keep the last target,
  // so the card doesn't bounce between two columns while the layout settles.
  const lastOverId = useRef<UniqueIdentifier | null>(null);
  const recentlyMoved = useRef(false);
  useEffect(() => {
    requestAnimationFrame(() => {
      recentlyMoved.current = false;
    });
  }, [dragging]);
  const collisionDetection: CollisionDetection = useCallback(
    (args) => {
      const pointer = pointerWithin(args);
      let overId = getFirstCollision(pointer.length ? pointer : rectIntersection(args), "id");
      if (overId != null) {
        if (typeof overId === "string" && overId.startsWith(COLUMN)) {
          const ids = new Set((latest.current[overId.slice(COLUMN.length)] ?? []).map((d) => d.id));
          if (ids.size) {
            overId =
              closestCenter({
                ...args,
                droppableContainers: args.droppableContainers.filter((c) => ids.has(Number(c.id))),
              })[0]?.id ?? overId;
          }
        }
        lastOverId.current = overId;
        return [{ id: overId }];
      }
      if (recentlyMoved.current) lastOverId.current = activeId;
      return lastOverId.current != null ? [{ id: lastOverId.current }] : [];
    },
    [activeId],
  );

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space"] },
    }),
  );

  const stageOf = (id: UniqueIdentifier, cols: Columns = latest.current): string | undefined => {
    if (typeof id === "string" && id.startsWith(COLUMN)) return id.slice(COLUMN.length);
    return Object.keys(cols).find((k) => cols[k].some((d) => d.id === id));
  };
  const name = (key: string) => stages.find((s) => s.key === key)?.name ?? key;
  const dealName = (id: UniqueIdentifier) =>
    (list.data ?? []).find((d) => d.id === id)?.name ?? t("The deal");
  const where = (id: UniqueIdentifier) => {
    const stage = stageOf(id);
    if (!stage) return "";
    const col = latest.current[stage];
    return t("{{stage}}, position {{position}} of {{total}}", {
      stage: t(name(stage)),
      position: col.findIndex((d) => d.id === id) + 1,
      total: col.length,
    });
  };

  // Announce only real changes of place, so "Picked up" isn't replaced by the card's own spot.
  const announced = useRef("");
  const announcements: Announcements = {
    onDragStart: ({ active }) => {
      announced.current = where(active.id);
      return t(
        "Picked up {{deal}}. Use the arrow keys to move it, Space to drop it, Escape to cancel.",
        { deal: dealName(active.id) },
      );
    },
    onDragOver: ({ active, over }) => {
      const place = where(active.id);
      if (!over || place === announced.current) return undefined;
      announced.current = place;
      return t("Moved to {{place}}.", { place });
    },
    onDragEnd: ({ active, over }) =>
      over
        ? t("Dropped in {{place}}.", { place: where(active.id) })
        : t("Dropped {{deal}}.", { deal: dealName(active.id) }),
    onDragCancel: ({ active }) =>
      t("Cancelled. {{deal}} is back where it was.", { deal: dealName(active.id) }),
  };

  const onDragStart = ({ active }: DragStartEvent) => {
    const stage = stageOf(active.id, saved)!;
    start.current = { stage, index: saved[stage].findIndex((d) => d.id === active.id) };
    setActiveId(Number(active.id));
    setDragging(saved);
  };

  // Moving into another column happens while dragging, so the card shows where it will land.
  const onDragOver = ({ active, over }: DragOverEvent) => {
    if (!over) return;
    const from = stageOf(active.id);
    const to = stageOf(over.id);
    if (!from || !to || from === to) return;
    // At most one column change per frame: moving re-measures the layout, which would
    // otherwise report a new target at once and loop.
    if (recentlyMoved.current) return;
    recentlyMoved.current = true;
    setDragging((cols) => {
      if (!cols) return cols;
      const overIndex = cols[to].findIndex((d) => d.id === over.id);
      return moveCard(
        cols,
        Number(active.id),
        to,
        overIndex < 0 ? cols[to].length : overIndex,
        stages,
      );
    });
  };

  const onDragEnd = async ({ active, over }: DragEndEvent) => {
    justDropped.current = true;
    window.setTimeout(() => {
      justDropped.current = false;
    }, 250);
    const cols = latest.current;
    setActiveId(null);
    const stage = stageOf(active.id, cols);
    if (!over || !stage) {
      setDragging(null);
      return;
    }
    let column = cols[stage];
    const from = column.findIndex((d) => d.id === active.id);
    const overIndex = column.findIndex((d) => d.id === over.id);
    if (overIndex >= 0 && overIndex !== from) column = arrayMove(column, from, overIndex);
    const index = column.findIndex((d) => d.id === active.id);
    setDragging(null);
    if (start.current && start.current.stage === stage && start.current.index === index) return;
    await commit(Number(active.id), stage, index, { ...cols, [stage]: column });
  };

  const commit = async (dealId: number, stage: string, index: number, next: Columns) => {
    const before = qc.getQueryData<Deal[]>(["deals"]);
    const session = currentSession();
    // The move shows at once: cards, column totals and board totals.
    qc.setQueryData<Deal[]>(["deals"], toDeals(next));
    try {
      const result = await moveDeal(dealId, stage, index);
      // Someone else signed in while the move was on its way: their board is already fresh.
      if (session !== currentSession()) return;
      qc.setQueryData<Deal[]>(["deals"], (deals) => applyMoveResult(deals ?? [], result));
      void refresh();
    } catch {
      if (session !== currentSession()) return;
      qc.setQueryData(["deals"], before);
      toast.error(t(MOVE_FAILED));
    }
  };

  if (list.isPending) return <Loading />;
  // A reload that fails for a moment keeps what's on screen; only a first load that fails shows the error.
  if (list.data === undefined) return <LoadError error={list.error} />;

  const totals = boardTotals(columns, stages);
  const active = activeId === null ? null : (list.data ?? []).find((d) => d.id === activeId);

  return (
    <>
      <PageHeader
        title={t("Pipeline")}
        sub={
          <span className="flex flex-wrap gap-x-6" data-testid="board-totals">
            <span>
              {t("Open deals")} <b className="num font-semibold text-ink">{totals.count}</b>
            </span>
            <span>
              {t("Open value")}{" "}
              <b className="num font-semibold text-ink">{money(totals.valueCents)}</b>
            </span>
            <span>
              {t("Expected revenue")}{" "}
              <b className="num font-semibold text-sea-green-text" data-testid="board-expected">
                {money(totals.expectedCents)}
              </b>
            </span>
          </span>
        }
        actions={
          <button type="button" className="btn btn-primary" onClick={() => setAdding("new")}>
            <Plus size={18} aria-hidden="true" />
            {t("New deal")}
          </button>
        }
      />
      <DndContext
        sensors={sensors}
        collisionDetection={collisionDetection}
        accessibility={{
          announcements,
          screenReaderInstructions: {
            draggable: t(
              "Press Enter to open the deal. Press Space to pick it up, the arrow keys to move it, Space to drop it, and Escape to cancel.",
            ),
          },
        }}
        onDragStart={onDragStart}
        onDragOver={onDragOver}
        onDragEnd={onDragEnd}
        onDragCancel={() => {
          setActiveId(null);
          setDragging(null);
        }}
      >
        <div className="grid min-h-0 flex-1 auto-cols-[minmax(150px,1fr)] grid-flow-col gap-2.5 overflow-x-auto pb-1">
          {stages.map((s) => (
            <Column
              key={s.key}
              stage={s}
              deals={columns[s.key] ?? []}
              onAdd={() => setAdding(s.key)}
              justDragged={() => justDropped.current}
            />
          ))}
        </div>
        <DragOverlay dropAnimation={null}>
          {active ? <CardBody deal={active} lifted /> : null}
        </DragOverlay>
      </DndContext>
      <DealForm
        open={adding !== null}
        onClose={() => setAdding(null)}
        stage={adding ?? undefined}
      />
    </>
  );
}

function Column({
  stage,
  deals,
  onAdd,
  justDragged,
}: {
  stage: Stage;
  deals: Deal[];
  onAdd: () => void;
  justDragged: () => boolean;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: `${COLUMN}${stage.key}` });
  const sum = columnTotals(deals);
  const style = STAGE_STYLE[stage.key];
  return (
    <section
      aria-labelledby={`col-${stage.key}`}
      className={`flex min-h-0 flex-col rounded-[16px] bg-column ${isOver ? "ring-2 ring-cerulean-strong/40" : ""}`}
      data-stage={stage.key}
    >
      <header className="px-3 pt-3 pb-2">
        <div className="flex items-center justify-between gap-2">
          <h2 id={`col-${stage.key}`} className="flex min-w-0 items-center gap-2 text-[15px]">
            <i
              className={`inline-block h-2.5 w-2.5 shrink-0 rounded-full ${style.dot}`}
              aria-hidden="true"
            />
            <span className="truncate">{t(stage.name)}</span>
          </h2>
          <button
            type="button"
            className="icon-btn !h-7 !w-7"
            aria-label={t("Add deal in {{stage}}", { stage: t(stage.name) })}
            onClick={onAdd}
          >
            <Plus size={16} />
          </button>
        </div>
        <p className="mt-1 flex items-baseline gap-2 text-[13px]">
          <span
            className="num rounded-full bg-veil/70 px-1.5 text-xs font-medium text-ink-muted"
            data-testid="column-count"
            aria-label={t("{{count}} deals", { count: sum.count })}
          >
            {sum.count}
          </span>
          <span className="num font-semibold" data-testid="column-value">
            {money(sum.valueCents)}
          </span>
        </p>
        {stage.open && (
          <p className="text-xs text-ink-muted">
            {t("Expected")}{" "}
            <span className="num" data-testid="column-expected">
              {money(sum.expectedCents)}
            </span>
          </p>
        )}
      </header>
      <SortableContext items={deals.map((d) => d.id)} strategy={verticalListSortingStrategy}>
        <ol
          ref={setNodeRef}
          className="flex min-h-16 flex-1 flex-col gap-2 overflow-y-auto px-2 pt-1 pb-3"
          aria-label={t("{{stage}} deals", { stage: t(stage.name) })}
        >
          {deals.length === 0 && (
            <li className="flex flex-col items-center gap-2 px-2 py-6 text-center text-[13px] text-ink-muted">
              {t("No deals in {{stage}}.", { stage: t(stage.name) })}
              <button type="button" className="btn btn-quiet !text-[13px]" onClick={onAdd}>
                <Plus size={14} aria-hidden="true" />
                {t("Add deal")}
              </button>
            </li>
          )}
          {deals.map((d) => (
            <Card key={d.id} deal={d} justDragged={justDragged} />
          ))}
        </ol>
      </SortableContext>
    </section>
  );
}

function Card({ deal, justDragged }: { deal: Deal; justDragged: () => boolean }) {
  const navigate = useNavigate();
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: deal.id,
  });
  const open = () => navigate(`/deals/${deal.id}`);
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={isDragging ? "opacity-40" : ""}
    >
      <div
        {...attributes}
        {...listeners}
        role="button"
        tabIndex={0}
        className="rounded-xl outline-offset-2"
        aria-label={[
          deal.name,
          deal.organization_name ?? t("no organization"),
          money(deal.value_cents),
        ].join(", ")}
        onClick={() => !justDragged() && open()}
        onKeyDown={(e) => {
          if (e.key === "Enter") {
            e.preventDefault();
            open();
            return;
          }
          listeners?.onKeyDown?.(e);
        }}
        data-testid="deal-card"
        data-deal-id={deal.id}
      >
        <CardBody deal={deal} />
      </div>
    </li>
  );
}

function CardBody({ deal, lifted = false }: { deal: Deal; lifted?: boolean }) {
  const open = deal.stage !== "won" && deal.stage !== "lost";
  const quiet = open ? quietDays(deal.last_activity_on) : null;
  return (
    <div
      className={`cursor-grab rounded-xl bg-panel p-3 text-left shadow-[var(--shadow-card)] ${lifted ? "shadow-[var(--shadow-panel)] ring-2 ring-cerulean-strong/50" : ""}`}
    >
      <p className="text-[14px] leading-snug font-medium">{deal.name}</p>
      <p className="truncate text-[12.5px] text-ink-muted">
        {deal.organization_name ?? t("No organization")}
      </p>
      <div className="mt-2 flex items-baseline justify-between gap-2">
        <span className="num text-[13.5px] font-semibold">{money(deal.value_cents)}</span>
        <span className="num text-xs text-ink-muted">{percent(deal.probability)}</span>
      </div>
      {deal.stage !== "won" && deal.stage !== "lost" && (
        <p className="num text-xs text-ink-muted">
          {t("Exp.")} <span data-testid="card-expected">{money(deal.expected_cents)}</span>
        </p>
      )}
      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
        <span
          className={`num ${deal.is_late ? "font-semibold text-raspberry-strong" : "text-ink-muted"}`}
        >
          {dateLabel(deal.close_date)}
        </span>
        {deal.is_late && (
          <span
            className="chip !px-1.5 !py-0 bg-raspberry-tint text-raspberry-strong"
            title={lateLabel(deal.close_date)}
          >
            {t("Late")} · {t("{{count}} days", { count: daysBetween(deal.close_date, today()) })}
          </span>
        )}
      </div>
      {open && (
        <div
          className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs"
          data-testid="card-next-step"
        >
          <NextStep date={deal.next_follow_up} compact />
          {quiet !== null && <QuietBadge days={quiet} compact />}
        </div>
      )}
    </div>
  );
}
