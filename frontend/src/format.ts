// Money and date formatting, and "today" as the server sees it.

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

/** Whole dollars from integer cents, halves rounded up: (cents + 50) // 100. */
export function money(cents: number): string {
  return dollars.format(Math.floor((cents + 50) / 100));
}

/** Short money for chart axes: $250k, $1.2M. */
export function moneyShort(cents: number): string {
  const d = cents / 100;
  if (Math.abs(d) >= 1_000_000) return `$${trim(d / 1_000_000)}M`;
  if (Math.abs(d) >= 1_000) return `$${trim(d / 1_000)}k`;
  return `$${Math.round(d)}`;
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
const FULL_MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

function parts(iso: string) {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return { y, m, d, day: new Date(Date.UTC(y, m - 1, d)).getUTCDay() };
}

/** "18 Nov 2026" */
export function dateLabel(iso: string): string {
  const { y, m, d } = parts(iso);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** "Fri 20 Nov" */
export function shortDay(iso: string): string {
  const { m, d, day } = parts(iso);
  return `${DAYS[day]} ${d} ${MONTHS[m - 1]}`;
}

/** "Wednesday 18 November 2026" */
export function longDate(iso: string): string {
  const { y, m, d, day } = parts(iso);
  return `${FULL_DAYS[day]} ${d} ${FULL_MONTHS[m - 1]} ${y}`;
}

export function monthLabel(ym: string): string {
  return MONTHS[Number(ym.slice(5, 7)) - 1];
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
export function lateLabel(closeDate: string, now = today()): string {
  const n = daysBetween(closeDate, now);
  return `${n} ${n === 1 ? "day" : "days"} late`;
}

/** "3 days ago" for a local ISO datetime, against the browser clock on the server's day. */
export function ago(iso: string, now: Date = new Date()): string {
  const t = new Date(iso.length <= 10 ? `${iso}T00:00:00` : iso).getTime();
  const mins = Math.floor((now.getTime() - t) / 60_000);
  if (mins < 1) return "Just now";
  if (mins < 60) return `${mins} min ago`;
  const days = daysBetween(iso, today());
  if (days <= 0) return `${Math.floor(mins / 60)} h ago`;
  if (days === 1) return "Yesterday";
  if (days < 30) return `${days} days ago`;
  return dateLabel(iso);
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
