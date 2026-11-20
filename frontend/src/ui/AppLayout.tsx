import { useQuery } from "@tanstack/react-query";
import { Building2, BriefcaseBusiness, Kanban, LayoutDashboard, Users } from "lucide-react";
import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { Toaster } from "sonner";
import { api, type Health } from "../api";
import { setToday } from "../format";
import { lang, setLanguage, t, type Lang } from "../i18n";
import { setTheme, useTheme } from "../theme";
import { Segmented } from "./fields";
import { ErrorBoundary, Loading, Unreachable } from "./states";
import type { Mode } from "./tokens";

const SECTIONS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/pipeline", label: "Pipeline", icon: Kanban },
  { to: "/deals", label: "Deals", icon: BriefcaseBusiness },
  { to: "/contacts", label: "Contacts", icon: Users },
  { to: "/organizations", label: "Organizations", icon: Building2 },
];

export function useHealth() {
  return useQuery({
    queryKey: ["health"],
    queryFn: async () => {
      const h = await api.get<Health>("/health");
      setToday(h.today);
      return h;
    },
    retry: false,
    refetchInterval: (q) => (q.state.status === "error" ? 4000 : false),
    staleTime: 60_000,
  });
}

/** After a route change, focus moves to the new page's heading. */
function useFocusHeading() {
  const { pathname } = useLocation();
  // Compared with the previous path, not a "first render" flag: StrictMode runs effects twice.
  const previous = useRef(pathname);
  useEffect(() => {
    if (previous.current === pathname) return;
    previous.current = pathname;
    let tries = 0;
    const timer = window.setInterval(() => {
      const h1 = document.querySelector<HTMLElement>("main h1");
      if (h1 || ++tries > 40) {
        window.clearInterval(timer);
        h1?.focus();
      }
    }, 25);
    return () => window.clearInterval(timer);
  }, [pathname]);
}

export function AppLayout() {
  const health = useHealth();
  const { pathname } = useLocation();
  useFocusHeading();
  const wide = pathname === "/pipeline";
  const theme = useTheme();

  return (
    <div className="grid grid-cols-[232px_minmax(0,1fr)] min-h-screen">
      <a
        href="#main"
        className="sr-only-focusable absolute left-4 top-2 z-50 panel !py-2 !px-3 text-sm font-medium"
      >
        {t("Skip to content")}
      </a>
      <aside className="sticky top-0 h-screen flex flex-col gap-7 px-4 py-6">
        <div className="flex items-center gap-2.5 px-2.5 text-[22px] font-bold tracking-tight">
          <span className="inline-flex items-end gap-[3px] h-[22px]" aria-hidden="true">
            <i className="block w-1.5 h-3 rounded-sm bg-sea-green" />
            <i className="block w-1.5 h-[18px] rounded-sm bg-marigold" />
            <i className="block w-1.5 h-[22px] rounded-sm bg-coral" />
          </span>
          Ordo
        </div>
        <nav aria-label={t("Sections")} className="flex flex-col gap-0.5">
          {SECTIONS.map(({ to, label, icon: Icon }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              className={({ isActive }) =>
                `flex items-center gap-3 px-3 py-2.5 rounded-[10px] text-[15px] font-medium ${
                  isActive
                    ? "bg-panel text-ink shadow-[var(--shadow-panel)] [&_svg]:text-sea-green-text"
                    : "text-ink-muted hover:bg-veil/70 hover:text-ink"
                }`
              }
            >
              <Icon size={18} aria-hidden="true" />
              {t(label)}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto flex flex-col gap-3">
          <div className="px-1">
            <p className="mb-1.5 text-xs font-medium text-ink-muted">{t("Theme")}</p>
            <Segmented<Mode>
              label={t("Theme")}
              options={[
                { value: "light", label: t("Light") },
                { value: "dark", label: t("Dark") },
              ]}
              value={theme}
              onChange={setTheme}
            />
          </div>
          <div className="px-1">
            <p className="mb-1.5 text-xs font-medium text-ink-muted">{t("Language")}</p>
            <Segmented<Lang>
              label={t("Language")}
              options={[
                { value: "en", label: "English", lang: "en" },
                { value: "tr", label: "Türkçe", lang: "tr" },
              ]}
              value={lang}
              onChange={(next) => next !== lang && setLanguage(next)}
            />
          </div>
          <SampleNote />
        </div>
      </aside>
      <main
        id="main"
        tabIndex={-1}
        className={`min-w-0 pt-7 pr-8 pb-10 pl-2 focus:outline-none ${wide ? "h-screen flex flex-col" : ""}`}
      >
        {health.isError ? (
          <Unreachable />
        ) : health.data ? (
          <ErrorBoundary key={pathname}>
            <Suspense fallback={<Loading />}>
              <Outlet />
            </Suspense>
          </ErrorBoundary>
        ) : (
          <Loading />
        )}
      </main>
      <Toaster theme={theme} position="bottom-right" toastOptions={{ className: "!font-sans" }} />
    </div>
  );
}

const SEED_COMMAND = "npm run seed";

/** The sample-data note, with the command kept in the code font in either language. */
function SampleNote() {
  const [before, after] = t("Sample data. Reset it any time with {{command}}.", {
    command: SEED_COMMAND,
  }).split(SEED_COMMAND);
  return (
    <p className="rounded-xl bg-veil/60 p-3 text-xs text-ink-muted">
      {before}
      <span className="num">{SEED_COMMAND}</span>
      {after}
    </p>
  );
}

export function PageHeader({
  title,
  sub,
  actions,
}: {
  title: ReactNode;
  sub?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="flex items-end justify-between gap-4 mb-5 flex-wrap">
      <div className="min-w-0">
        <h1 tabIndex={-1}>{title}</h1>
        {sub && <div className="mt-0.5 text-ink-muted text-[15px]">{sub}</div>}
      </div>
      {actions && <div className="flex items-center gap-3">{actions}</div>}
    </header>
  );
}

/** A label and value on a record page. */
export function Detail({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-[13px] font-medium text-ink-muted">{label}</dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

export function Muted({ children }: { children: ReactNode }) {
  return <span className="text-ink-muted">{children}</span>;
}
