import { BookOpen } from "lucide-react";
import { Link, useParams } from "react-router";
import {
  Area,
  CartesianGrid,
  ComposedChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { dateLabel, monthLabel, monthYear, moneyShort, price } from "../format";
import { t } from "../i18n";
import { PageHeader } from "../ui/AppLayout";
import { axis, axisTicks, ChartArea, MoneyTooltip, TextAlternative } from "../ui/chartParts";
import { EmptyState, LoadError, Loading, NotFoundPage } from "../ui/states";
import { FIXED, useColors } from "../ui/tokens";
import { useLedger, type Ledger, type LedgerLine } from "./api";
import { ShowMore } from "./ShowMore";
import { ACCOUNTS, accountName, describe } from "./words";

const SEA = FIXED.seaGreen;

/** The account's balance at the end of each of the last 12 months, the dashboard's look. */
function BalanceChart({ name, months }: { name: string; months: Ledger["months"] }) {
  const c = useColors();
  const AXIS = axis(c);
  const ticks = axisTicks(months.map((m) => m.balance_cents));
  return (
    <div className="relative">
      <ChartArea className="h-[260px]">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart
            data={months}
            margin={{ top: 16, right: 12, bottom: 4, left: 4 }}
            accessibilityLayer={false}
          >
            <defs>
              <linearGradient id="ledgerFill" x1="0" x2="0" y1="0" y2="1">
                <stop offset="0" stopColor={SEA} stopOpacity={0.22} />
                <stop offset="1" stopColor={SEA} stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid stroke={c.grid} strokeDasharray="3 4" vertical={false} />
            <XAxis
              dataKey="month"
              tickFormatter={(v: string) => monthLabel(v)}
              tick={{ ...AXIS, fontFamily: "Instrument Sans, sans-serif", fontSize: 12 }}
              axisLine={{ stroke: c.grid }}
              tickLine={false}
              tickMargin={14}
              height={44}
            />
            <YAxis
              ticks={ticks}
              domain={[ticks[0], ticks.at(-1)!]}
              interval={0}
              tickFormatter={(v: number) => moneyShort(v)}
              tick={AXIS}
              axisLine={false}
              tickLine={false}
              width={64}
            />
            <Tooltip content={<MoneyTooltip />} cursor={{ stroke: c.grid }} />
            <Area
              type="monotone"
              dataKey="balance_cents"
              name={t("Balance")}
              stroke={SEA}
              strokeWidth={3}
              fill="url(#ledgerFill)"
              dot={{ r: 3.5, fill: c.panel, stroke: SEA, strokeWidth: 2 }}
              activeDot={{ r: 5 }}
              isAnimationActive={false}
            />
          </ComposedChart>
        </ResponsiveContainer>
      </ChartArea>
      <TextAlternative
        caption={t("Last 12 months")}
        summary={t("{{account}} at the end of each month from {{from}} to {{to}}.", {
          account: name,
          from: monthYear(months[0].month),
          to: monthYear(months[months.length - 1].month),
        })}
        head={[t("Month"), t("Balance")]}
        rows={months.map((m) => [monthYear(m.month), price(m.balance_cents)])}
      />
    </div>
  );
}

/** The entry's sentence, linked to its invoice or bill while that still exists. */
function LineEntry({ line }: { line: LedgerLine }) {
  const sentence = describe(line);
  if (!line.source.exists) return <span className="text-ink-muted">{sentence}</span>;
  const path = line.source.kind === "invoice" ? "/invoices" : "/bills";
  return (
    <Link to={`${path}/${line.source.id}`} className="link">
      {sentence}
    </Link>
  );
}

const HEAD = "h-10 bg-mist-tint/60 px-4 text-[13px] font-medium text-ink-muted";
const amount = (cents: number) => (cents ? price(cents) : "");

function LedgerLines({ lines }: { lines: LedgerLine[] }) {
  return (
    <table className="w-full border-collapse text-sm" aria-label={t("Ledger")}>
      <thead>
        <tr>
          <th scope="col" className={`${HEAD} w-36 pl-5 text-left`}>
            {t("Date")}
          </th>
          <th scope="col" className={`${HEAD} text-left`}>
            {t("Entry")}
          </th>
          <th scope="col" className={`${HEAD} w-36 text-right`}>
            {t("Debit")}
          </th>
          <th scope="col" className={`${HEAD} w-36 text-right`}>
            {t("Credit")}
          </th>
          <th scope="col" className={`${HEAD} w-44 pr-5 text-right`}>
            {t("Running balance")}
          </th>
        </tr>
      </thead>
      <tbody>
        {lines.map((line) => (
          <tr key={line.line_id} tabIndex={-1} data-line className="h-11 border-t border-grid/70">
            <th scope="row" className="num pl-5 pr-4 text-left font-normal text-ink-muted">
              {dateLabel(line.entry_date)}
            </th>
            <td className="px-4 py-1.5">
              <LineEntry line={line} />
            </td>
            <td className="num px-4 text-right">{amount(line.debit_cents)}</td>
            <td className="num px-4 text-right">{amount(line.credit_cents)}</td>
            <td className="num pl-4 pr-5 text-right font-medium">{price(line.balance_cents)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function LedgerView({ account }: { account: string }) {
  const ledger = useLedger(account);
  const name = accountName(account);
  if (ledger.isPending) return <Loading />;
  // A ledger already on screen stays when loading it again fails; only one that never loaded errs.
  if (ledger.data === undefined)
    return <LoadError error={ledger.error} notFound={<NotFoundPage />} />;
  const [first] = ledger.data.pages;
  const lines = ledger.data.pages.flatMap((page) => page.lines);
  return (
    <>
      <section className="panel mb-4" aria-label={t("Balance")}>
        <div className="mb-2 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[13px] font-medium text-ink-muted">{t("Balance today")}</p>
            <p className="num text-[28px] font-semibold leading-tight">
              {price(first.balance_cents)}
            </p>
          </div>
          <h2 className="text-ink-muted">{t("Last 12 months")}</h2>
        </div>
        <BalanceChart name={name} months={first.months} />
      </section>
      <section className="panel !p-0 overflow-hidden" aria-label={t("Ledger")}>
        {first.total === 0 ? (
          <EmptyState icon={BookOpen} message={t("No entries yet.")} />
        ) : (
          <>
            <LedgerLines lines={lines} />
            <div className="px-5 pb-4">
              <ShowMore
                shown={lines.length}
                total={ledger.data.pages.at(-1)?.total ?? first.total}
                more={ledger.hasNextPage}
                loading={ledger.isFetchingNextPage}
                onMore={ledger.fetchNextPage}
                items="main tr[data-line]"
              />
            </div>
          </>
        )}
      </section>
    </>
  );
}

/** An account's ledger: its balance today, its last 12 months, and every line with a running balance. */
export function LedgerPage() {
  const account = useParams().account ?? "";
  if (!ACCOUNTS.includes(account)) return <NotFoundPage />;
  return (
    <>
      <PageHeader
        title={accountName(account)}
        sub={
          <Link to="/accounting/journal" className="link">
            {t("Back to the journal")}
          </Link>
        }
      />
      <LedgerView key={account} account={account} />
    </>
  );
}
