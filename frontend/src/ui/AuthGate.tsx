import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Outlet } from "react-router";
import { api, type Health } from "../api";
import { onAccountChange, startAuth, useAccount } from "../auth";
import { setToday } from "../format";
import { focusHeadingWhenShown } from "./focusHeading";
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

/** Every screen needs a signed-in person: until then, the sign-in screen at the same address. */
export function AuthGate() {
  const health = useHealth();
  const account = useAccount();
  const qc = useQueryClient();
  const auth = health.data?.auth;

  useEffect(() => {
    if (auth) startAuth(auth);
  }, [auth]);

  useEffect(
    () =>
      onAccountChange((next, previous) => {
        if (previous && next?.id !== previous.id) forgetLoaded(qc);
      }),
    [qc],
  );

  // Signing in shows the page at the same address, and focus goes to its heading as after a route
  // change. An effect, so it runs once the sign-in screen and its own heading are gone.
  const before = useRef(account);
  useEffect(() => {
    const signedIn = before.current === null && !!account;
    before.current = account;
    return signedIn ? focusHeadingWhenShown() : undefined;
  }, [account]);

  // Only before the first answer: once Ordo has loaded, a failed check on the way back to the tab
  // keeps the page and what's typed in it, and the check runs again quietly.
  // eslint-disable-next-line no-restricted-syntax -- with !health.data: only before the first answer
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
