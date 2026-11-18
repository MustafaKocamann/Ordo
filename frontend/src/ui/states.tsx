import { useQueryClient } from "@tanstack/react-query";
import { CircleAlert, CloudOff, SearchX, type LucideIcon } from "lucide-react";
import { Component, useEffect, type ReactNode } from "react";
import { Link } from "react-router";
import { ApiError, UNREACHABLE } from "../api";

export function EmptyState({
  icon: Icon,
  message,
  action,
  compact = false,
}: {
  icon: LucideIcon;
  message: ReactNode;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={`flex flex-col items-center text-center gap-3 ${compact ? "py-6" : "py-14"}`}>
      <span className="grid place-items-center w-11 h-11 rounded-xl bg-mist-tint text-ink-muted" aria-hidden="true">
        <Icon size={20} />
      </span>
      <p className="text-ink-muted text-[15px]">{message}</p>
      {action}
    </div>
  );
}

export function Unreachable({ onRetry }: { onRetry?: () => void }) {
  const qc = useQueryClient();
  const retry = () => {
    onRetry?.();
    qc.invalidateQueries();
  };
  // Retries also run quietly every few seconds.
  useEffect(() => {
    const timer = window.setInterval(() => qc.invalidateQueries(), 4000);
    return () => window.clearInterval(timer);
  }, [qc]);
  return (
    <section className="panel flex flex-col items-center text-center gap-4 py-16" role="alert">
      <span className="grid place-items-center w-12 h-12 rounded-xl bg-raspberry-tint text-raspberry-strong" aria-hidden="true">
        <CloudOff size={22} />
      </span>
      <p className="text-[17px] max-w-md">{UNREACHABLE}</p>
      <button type="button" className="btn btn-primary" onClick={retry}>
        Try again
      </button>
    </section>
  );
}

export function RecordNotFound({ what, backTo, backLabel }: { what: string; backTo: string; backLabel: string }) {
  return (
    <section className="panel flex flex-col items-center text-center gap-4 py-16">
      <span className="grid place-items-center w-12 h-12 rounded-xl bg-mist-tint text-ink-muted" aria-hidden="true">
        <SearchX size={22} />
      </span>
      <h1 tabIndex={-1}>This {what} doesn't exist.</h1>
      <p className="text-ink-muted">It may have been deleted.</p>
      <Link className="btn btn-secondary" to={backTo}>
        {backLabel}
      </Link>
    </section>
  );
}

export function NotFoundPage() {
  return (
    <section className="panel flex flex-col items-center text-center gap-4 py-16">
      <span className="grid place-items-center w-12 h-12 rounded-xl bg-mist-tint text-ink-muted" aria-hidden="true">
        <SearchX size={22} />
      </span>
      <h1 tabIndex={-1}>Page not found</h1>
      <p className="text-ink-muted">There's nothing at this address.</p>
      <Link className="btn btn-primary" to="/">
        Go to the dashboard
      </Link>
    </section>
  );
}

/** What a page shows when its query failed. */
export function LoadError({ error, notFound }: { error: unknown; notFound?: ReactNode }) {
  if (error instanceof ApiError && error.unreachable) return <Unreachable />;
  if (error instanceof ApiError && error.status === 404 && notFound) return <>{notFound}</>;
  return <CrashPanel />;
}

function CrashPanel() {
  return (
    <section className="panel flex flex-col items-center text-center gap-4 py-16" role="alert">
      <span className="grid place-items-center w-12 h-12 rounded-xl bg-raspberry-tint text-raspberry-strong" aria-hidden="true">
        <CircleAlert size={22} />
      </span>
      <p className="text-[17px]">Something went wrong on this page.</p>
      <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
        Reload
      </button>
    </section>
  );
}

/** Catches a crash in one screen so the sidebar keeps working. */
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    return this.state.failed ? <CrashPanel /> : this.props.children;
  }
}

export function RouteError() {
  return (
    <div className="p-8">
      <CrashPanel />
    </div>
  );
}

export function Loading() {
  return (
    <div className="py-16 text-center text-ink-muted" role="status">
      Loading…
    </div>
  );
}
