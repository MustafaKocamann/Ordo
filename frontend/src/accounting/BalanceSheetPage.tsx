import { CircleCheck, Landmark } from "lucide-react";
import type { CSSProperties, KeyboardEvent } from "react";
import { Link } from "react-router";
import { money, monthLabel, price } from "../format";
import { t } from "../i18n";
import { useAddressParams } from "../ui/address";
import { EmptyState, LoadError, Loading } from "../ui/states";
import { useBalanceSheet } from "./api";
import { BalanceSheetChart, OWES_TITLE, OWNS_TITLE, partName } from "./BalanceSheetChart";
import {
  atFor,
  columns,
  dayName,
  difference,
  isEmpty,
  stopFor,
  type Day,
  type Figure,
} from "./balanceSheet";
import { REVENUE_AND_EXPENSES } from "./words";
import { AccountingShell } from "./pages";

/** The keys the slider moves with, each from the stop last asked for. */
const MOVES: Record<string, (stop: number, last: number) => number> = {
  ArrowLeft: (i) => i - 1,
  ArrowDown: (i) => i - 1,
  ArrowRight: (i) => i + 1,
  ArrowUp: (i) => i + 1,
  PageDown: (i) => i - 3,
  PageUp: (i) => i + 3,
  Home: () => 0,
  End: (_, last) => last,
};

/** The 12 stops, the end of each of the 11 months before this one and today, and the day's name. */
function DaySlider({
  days,
  stop,
  onMove,
}: {
  days: Day[];
  stop: number;
  /** Moves the stop: `to` gets the address's latest stop, which may not be drawn yet. */
  onMove: (to: (stop: number) => number) => void;
}) {
  const last = days.length - 1;
  // A native range input: the browser draws and voices it. Its keys are handled here, so a second
  // press before the page redraws (a busy machine) moves from the stop last asked for.
  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    const move = MOVES[e.key];
    if (!move) return;
    e.preventDefault();
    onMove((i) => move(i, last));
  };
  return (
    <div className="panel mb-4">
      <p id="balance-sheet-day" className="mb-2 font-semibold" aria-live="polite">
        {dayName(days, stop)}
      </p>
      <input
        type="range"
        min={0}
        max={last}
        step={1}
        value={stop}
        aria-label={t("Day")}
        aria-valuetext={dayName(days, stop)}
        onKeyDown={onKeyDown}
        onChange={(e) => onMove(() => Number(e.target.value))}
        className="range"
        // How far along the stop is, for the track's Sea Green part (`.range` in styles.css).
        style={{ "--p": stop / last } as CSSProperties}
      />
      <div className="relative mt-1 h-4 text-xs text-ink-muted" aria-hidden="true">
        {days.map((d, i) => (
          <span
            key={d.day}
            className="absolute -translate-x-1/2 whitespace-nowrap"
            // Under its stop: the thumb's centre runs from 8px in to 8px from the end.
            style={{ left: `calc(8px + (100% - 16px) * ${i / last})` }}
          >
            {i === last ? t("Today") : monthLabel(d.day.slice(0, 7))}
          </span>
        ))}
      </div>
    </div>
  );
}

const CELL = "px-3 py-2 num text-right";

/** One side's figures, each a link to its entries up to the day, and its total. */
function Column({
  title,
  figures,
  total,
  day,
}: {
  title: string;
  figures: Figure[];
  total: number;
  day: string;
}) {
  const journal = (key: string) =>
    `/accounting/journal?account=${key === "profit" ? REVENUE_AND_EXPENSES : key}&to=${day}`;
  return (
    <section className="panel">
      <table className="w-full border-collapse text-sm">
        <caption className="mb-2 text-left text-base font-semibold">{title}</caption>
        <tbody>
          {figures.map((f) => (
            <tr key={f.key} className="border-t border-grid/70">
              <th scope="row" className="px-3 py-2 text-left font-normal">
                {partName(f.key)}
              </th>
              <td className={CELL}>
                <Link to={journal(f.key)} className="link">
                  {money(f.cents)}
                </Link>
              </td>
            </tr>
          ))}
        </tbody>
        <tbody className="border-t-2 border-sea-mist">
          <tr className="font-semibold">
            <th scope="row" className="px-3 py-2 text-left font-semibold">
              {t("Total")}
            </th>
            <td className={CELL}>{money(total)}</td>
          </tr>
        </tbody>
      </table>
    </section>
  );
}

/** Says the two sides are equal, or by how much they differ, hiding nothing. */
function Balance({ day }: { day: Day }) {
  const off = difference(day);
  if (off === 0)
    return (
      <p className="mt-4 flex items-center gap-2">
        <CircleCheck size={18} className="text-sea-green-text" aria-hidden="true" />
        {t("Both sides are equal.")}
      </p>
    );
  // The amount to the cent, so a few cents don't read as $0, and in the figures' face.
  const [before, after] = t("The two sides differ by {{amount}}. The books don't balance.", {
    amount: "\u0000",
  }).split("\u0000");
  return (
    <p className="mt-4 font-semibold text-raspberry-strong">
      {before}
      <span className="num">{price(Math.abs(off))}</span>
      {after}
    </p>
  );
}

/** Balance sheet: the day in the address, its two stacked bars and its two columns. */
export function BalanceSheetPage() {
  const q = useBalanceSheet();
  const [params, edit] = useAddressParams();
  return (
    <AccountingShell
      page="balance-sheet"
      sub={t("What the business owns and owes at the end of a day, from the books.")}
    >
      {q.data === undefined ? (
        q.isPending ? (
          <Loading />
        ) : (
          <LoadError error={q.error} />
        )
      ) : isEmpty(q.data.days) ? (
        <section className="panel">
          <EmptyState
            icon={Landmark}
            message={t(
              "What the business owns and owes will appear here once you send an invoice or add a bill.",
            )}
          />
        </section>
      ) : (
        <Sheet
          days={q.data.days}
          stop={stopFor(q.data.days, params.get("at"))}
          onMove={(to) => {
            const days = q.data.days;
            edit((address) => {
              const asked = to(stopFor(days, address.get("at")));
              const at = atFor(days, Math.min(Math.max(asked, 0), days.length - 1));
              if (at === null) address.delete("at");
              else address.set("at", at);
            });
          }}
        />
      )}
    </AccountingShell>
  );
}

function Sheet({
  days,
  stop,
  onMove,
}: {
  days: Day[];
  stop: number;
  onMove: (to: (stop: number) => number) => void;
}) {
  const day = days[stop];
  const c = columns(day);
  return (
    <>
      <DaySlider days={days} stop={stop} onMove={onMove} />
      <section className="panel mb-4" aria-labelledby="balance-sheet-day">
        <BalanceSheetChart day={day} name={dayName(days, stop)} />
      </section>
      <div className="grid gap-4 md:grid-cols-2">
        <Column title={OWNS_TITLE()} figures={c.owns} total={c.ownsTotal} day={day.day} />
        <Column title={OWES_TITLE()} figures={c.owes} total={c.owesTotal} day={day.day} />
      </div>
      <Balance day={day} />
    </>
  );
}
