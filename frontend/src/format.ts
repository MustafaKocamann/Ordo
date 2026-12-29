// Money and date formatting in the chosen language, and "today" as the server sees it.
// English keeps its hand-written forms; Turkish uses Intl with "tr-TR".
import { lang, t, type Lang } from "./i18n";

let serverToday: string | null = null;

/** Called once /api/health answers, so the browser uses the server's "today". */
export function setToday(iso: string) {
  serverToday = iso;
}

export function today(): string {
  if (serverToday) return serverToday;
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const dollars = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
  roundingMode: "halfExpand",
} as Intl.NumberFormatOptions);

const dollarsTr = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
  minimumFractionDigits: 0,
});
const dollarsShortTr = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "USD",
  notation: "compact",
  maximumFractionDigits: 1,
});

/** Whole dollars from integer cents, halves rounded up: (cents + 50) // 100. */
export function money(cents: number, l: Lang = lang): string {
  return (l === "tr" ? dollarsTr : dollars).format(Math.floor((cents + 50) / 100));
}

const prices = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
});
const pricesTr = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
});

/** A unit price with its cents: $4.99, $1,250.00; in Turkish $4,99, $1.250,00. Exact, not rounded. */
export function price(cents: number, l: Lang = lang): string {
  return (l === "tr" ? pricesTr : prices).format(cents / 100);
}

/** Short money for chart axes: $250k, $1.2M; in Turkish $250 B, $1,2 Mn. */
export function moneyShort(cents: number, l: Lang = lang): string {
  const d = cents / 100;
  if (l === "tr") return dollarsShortTr.format(d);
  const sign = d < 0 ? "-" : "";
  const size = Math.abs(d);
  if (size >= 1_000_000) return `${sign}$${trim(size / 1_000_000)}M`;
  if (size >= 1_000) return `${sign}$${trim(size / 1_000)}k`;
  return `${sign}$${Math.round(size)}`;
}

function trim(n: number) {
  return (Math.round(n * 10) / 10).toString();
}

/** Dollars typed in a form ("1,250.50") to integer cents, without floating-point drift. */
export function toCents(text: string): number {
  const clean = text.replace(/[$,\s]/g, "");
  const [whole, frac = ""] = clean.split(".");
  return Number(whole || "0") * 100 + Number((frac + "00").slice(0, 2));
}

export function centsToInput(cents: number): string {
  const whole = Math.floor(cents / 100);
  const frac = cents % 100;
  return frac ? `${whole}.${String(frac).padStart(2, "0")}` : String(whole);
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const FULL_DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const FULL_MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function parts(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return { y, m, d, day: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

/** Each Turkish date format is built once and kept: Intl formatters are slow to make. */
const turkishFormats = new Map<string, Intl.DateTimeFormat>();

/** A Turkish date through Intl, read as a calendar day so the time zone can't shift it. */
function turkish(iso: string, options: Intl.DateTimeFormatOptions): string {
  const { y, m, d } = parts(iso.length === 7 ? `${iso}-01` : iso);
  const key = JSON.stringify(options);
  let format = turkishFormats.get(key);
  if (!format)
    turkishFormats.set(
      key,
      (format = new Intl.DateTimeFormat("tr-TR", { ...options, timeZone: "UTC" })),
    );
  return format.format(new Date(Date.UTC(y, m - 1, d)));
}

/** "18 Nov 2026"; "18 Kas 2026" */
export function dateLabel(iso: string, l: Lang = lang): string {
  if (l === "tr") return turkish(iso, { day: "numeric", month: "short", year: "numeric" });
  const { y, m, d } = parts(iso);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "Fri 20 Nov"; "20 Kas Cum" */
export function shortDay(iso: string, l: Lang = lang): string {
  if (l === "tr") return turkish(iso, { weekday: "short", day: "numeric", month: "short" });
  const { m, d, day } = parts(iso);
  return `${DAYS[day]} ${d} ${MONTHS[m - 1]}`;
}

/** "Wednesday 18 November 2026"; "18 Kasım 2026 Çarşamba" */
export function longDate(iso: string, l: Lang = lang): string {
  if (l === "tr")
    return turkish(iso, { weekday: "long", day: "numeric", month: "long", year: "numeric" });
  const { y, m, d, day } = parts(iso);
  return `${FULL_DAYS[day]} ${d} ${FULL_MONTHS[m - 1]} ${y}`;
}

/** "Nov"; "Kas" */
export function monthLabel(ym: string, l: Lang = lang): string {
  if (l === "tr") return turkish(ym, { month: "short" });
  return MONTHS[Number(ym.slice(5, 7)) - 1];
}

/** "November"; "Kasım" */
export function monthName(ym: string, l: Lang = lang): string {
  if (l === "tr") return turkish(ym, { month: "long" });
  return FULL_MONTHS[Number(ym.slice(5, 7)) - 1];
}

/** "November 2026"; "Kasım 2026" */
export function monthYear(ym: string, l: Lang = lang): string {
  if (l === "tr") return turkish(ym, { month: "long", year: "numeric" });
  return `${FULL_MONTHS[Number(ym.slice(5, 7)) - 1]} ${Number(ym.slice(0, 4))}`;
}

const percentTr = new Intl.NumberFormat("tr-TR", { style: "percent" });

/** "69%"; "%69" */
export function percent(n: number, l: Lang = lang): string {
  return l === "tr" ? percentTr.format(n / 100) : `${n}%`;
}

/** Whole days from a to b (b − a), both YYYY-MM-DD. */
export function daysBetween(a: string, b: string): number {
  const pa = parts(a);
  const pb = parts(b);
  return Math.round((Date.UTC(pb.y, pb.m - 1, pb.d) - Date.UTC(pa.y, pa.m - 1, pa.d)) / 86_400_000);
}

export function addDays(iso: string, n: number): string {
  const { y, m, d } = parts(iso);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}

/** "12 days late" for a close date before today. */
export function lateLabel(closeDate: string, now = today(), l: Lang = lang): string {
  return t("{{count}} days late", { count: daysBetween(closeDate, now), lng: l });
}

/** "3 days ago" for a local ISO datetime, against the browser clock on the server's day. */
export function ago(iso: string, now: Date = new Date(), l: Lang = lang): string {
  const at = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso).getTime();
  const mins = Math.floor((now.getTime() - at) / 60_000);
  if (mins < 1) return t("Just now", { lng: l });
  if (mins < 60) return t("{{count}} min ago", { count: mins, lng: l });
  const days = daysBetween(iso, today());
  if (days <= 0) return t("{{count}} h ago", { count: Math.floor(mins / 60), lng: l });
  if (days === 1) return t("Yesterday", { lng: l });
  if (days < 30) return t("{{count}} days ago", { count: days, lng: l });
  return dateLabel(iso, l);
}

export type FollowUpState = "done" | "overdue" | "today" | "upcoming" | "later";

export function followUpState(date: string, done: boolean, now = today()): FollowUpState {
  if (done) return "done";
  const n = daysBetween(now, date);
  if (n < 0) return "overdue";
  if (n === 0) return "today";
  return n <= 14 ? "upcoming" : "later";
}

/** Local datetime for an input: "2026-11-18T09:30" */
export function nowInput(): string {
  const d = new Date();
  const hm = `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  return `${today()}T${hm}`;
}

/** Text folded for search: lower case, without letter marks (ç → c, ş → s, ö → o), and with
 *  I, İ, ı and i all read as i, so plain typing finds Turkish names in either language. */
export function fold(s: string): string {
  return s.toLocaleLowerCase("tr").normalize("NFD").replace(/\p{M}/gu, "").replace(/ı/g, "i");
}

const collators: Partial<Record<Lang, Intl.Collator>> = {};

/** Text in the language's alphabet (Ç after C and Ş after S in Turkish), with numbers in text by size. */
export function compareText(a: string, b: string, l: Lang = lang): number {
  return (collators[l] ??= new Intl.Collator(l, { numeric: true, sensitivity: "base" })).compare(
    a,
    b,
  );
}
