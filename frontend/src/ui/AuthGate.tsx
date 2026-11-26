import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect } from "react";
import { Outlet } from "react-router";
import { api, type Health } from "../api";
import { onAccountChange, startAuth, useAccount } from "../auth";
import { setToday } from "../format";
import { SignInPage } from "./SignInPage";
import { Loading, Unreachable } from "./states";

/** The server's health, which also says how to sign in. */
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

/** Drops everything loaded for the person before, so nothing of theirs stays on screen. */
function forgetLoaded(qc: QueryClient) {
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "health" });
  qc.getMutationCache().clear();
}

/** Focuses the page's heading once the page has drawn it. */
function focusHeadingSoon() {
  let tries = 0;
  const timer = window.setInterval(() => {
    const h1 = document.querySelector<HTMLElement>("main h1");
    if (h1 || ++tries > 40) {
      window.clearInterval(timer);
      h1?.focus();
    }
  }, 25);
  return () => window.clearInterval(timer);
}

/** Every screen needs a signed-in person: until then, the sign-in screen at the same address. */
export function AuthGate() {
  const health = useHealth();
  const account = useAccount();
  const qc = useQueryClient();
  const auth = health.data?.auth;

  useEffect(() => {
    if (auth) startAuth(auth);
  }, [auth]);

  useEffect(() => {
    let stopFocusing = () => {};
    const stop = onAccountChange((next, previous) => {
      if (previous && next?.id !== previous.id) forgetLoaded(qc);
      if (previous === null && next) {
        stopFocusing();
        stopFocusing = focusHeadingSoon();
      }
    });
    return () => {
      stop();
      stopFocusing();
    };
  }, [qc]);

  // Only before the first answer: once Ordo has loaded, a failed check on the way back to the tab
  // keeps the page and what's typed in it, and the check runs again quietly.
  if (health.isError && !health.data)
    return (
      <div className="mx-auto max-w-3xl px-8 py-16">
        <Unreachable />
      </div>
    );
  if (!auth || account === undefined) return <Loading />;
  if (account === null) return <SignInPage />;
  return <Outlet />;
}
