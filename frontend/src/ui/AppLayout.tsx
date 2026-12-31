import {
  Building2,
  BriefcaseBusiness,
  FileText,
  Kanban,
  Landmark,
  LayoutDashboard,
  Package,
  Receipt,
  Users,
  Wallet,
} from "lucide-react";
import { Suspense, useEffect, useRef, type ReactNode } from "react";
import { NavLink, Outlet, useLocation } from "react-router";
import { Toaster } from "sonner";
import { useCompany } from "../company/api";
import { CopilotButton, CopilotPanel } from "../copilot/CopilotPanel";
import { CopilotProvider, useCopilot } from "../copilot/CopilotContext";
import { SearchBox } from "../crm/search/SearchBox";
import { lang, setLanguage, t, type Lang } from "../i18n";
import { useTheme } from "../theme";
import { Segmented } from "./fields";
import { focusHeadingWhenShown } from "./focusHeading";
import { ErrorBoundary, Loading } from "./states";
import { UserMenu } from "./UserMenu";

const SECTIONS = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/pipeline", label: "Pipeline", icon: Kanban },
  { to: "/deals", label: "Deals", icon: BriefcaseBusiness },
  { to: "/contacts", label: "Contacts", icon: Users },
  { to: "/organizations", label: "Organizations", icon: Building2 },
  { to: "/products", label: "Products", icon: Package },
  { to: "/quotes", label: "Quotes", icon: FileText },
  { to: "/bills", label: "Bills", icon: Wallet },
  { to: "/invoices", label: "Invoices", icon: Receipt },
  { to: "/accounting", label: "Accounting", icon: Landmark },
];

/**
 * After a route change, focus moves to the new page's heading. When only the query changes, it
 * moves there too if the control that held it has gone (focus has fallen to the page), as with a
 * link like "Show every entry": no page has to remember. A control that is still there keeps it.
 * That case doesn't scroll: where a click doesn't focus a button (Safari), a click that changes
 * only the query, such as a sort, would otherwise throw the page back to its heading.
 */
function useFocusHeading() {
  const { pathname, search } = useLocation();
  // Compared with the previous place, not a "first render" flag: StrictMode runs effects twice.
  const previous = useRef({ pathname, search });
  useEffect(() => {
    const { pathname: before, search: beforeSearch } = previous.current;
    previous.current = { pathname, search };
    if (before !== pathname) return focusHeadingWhenShown();
    if (beforeSearch === search || !focusHasFallen()) return;
    return focusHeadingWhenShown({ preventScroll: true });
  }, [pathname, search]);
}

/** Nothing holds the focus: the control that had it was taken off the page. */
function focusHasFallen(): boolean {
  return document.activeElement === document.body;
}

export function AppLayout() {
  return (
    <CopilotProvider>
      <Layout />
    </CopilotProvider>
  );
}

function Layout() {
  const { pathname } = useLocation();
  useFocusHeading();
  const wide = pathname === "/pipeline";
  const theme = useTheme();
  const { open } = useCopilot();

  return (
    <div
      className={`grid min-h-screen ${open ? "grid-cols-[232px_minmax(0,1fr)_400px]" : "grid-cols-[232px_minmax(0,1fr)]"}`}
    >
      <a
        href="#main"
        // Focus moves without changing the address: a #main entry in the history would be a
        // navigation the router didn't make, which a page with a leave guard warns about.
        onClick={(e) => {
          e.preventDefault();
          document.getElementById("main")?.focus();
        }}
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
        </div>
      </aside>
      <main
        id="main"
        tabIndex={-1}
        className={`min-w-0 pr-8 pb-10 pl-2 focus:outline-none ${wide ? "h-screen flex flex-col" : ""}`}
      >
        <div
          data-testid="top-bar"
          className="flex h-16 shrink-0 items-center justify-between gap-4"
        >
          <div data-testid="top-bar-left" className="min-w-0 flex-1">
            <SearchBox />
          </div>
          <div data-testid="top-bar-right" className="flex shrink-0 items-center">
            <CompanyName />
            <CopilotButton />
            <UserMenu />
          </div>
        </div>
        <ErrorBoundary key={pathname}>
          <Suspense fallback={<Loading />}>
            <Outlet />
          </Suspense>
        </ErrorBoundary>
      </main>
      {open && (
        // From under the top bar to the bottom of the window, with the page's own gap at the edge.
        <div className="sticky top-0 h-screen pt-16 pr-8 pb-6">
          <Suspense fallback={null}>
            <CopilotPanel />
          </Suspense>
        </div>
      )}
      <Toaster
        theme={theme}
        position="bottom-right"
        containerAriaLabel={t("Notifications")}
        toastOptions={{ className: "!font-sans" }}
      />
    </div>
  );
}

/** The company's name in the top bar. The gate has loaded it before any screen shows. */
function CompanyName() {
  const name = useCompany().data?.name;
  if (!name) return null;
  return (
    <span
      data-testid="company-name"
      title={name}
      className="mr-4 max-w-[240px] truncate text-sm text-ink-muted"
    >
      {name}
    </span>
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
