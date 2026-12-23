import { useQuery, useQueryClient, type QueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";
import { Outlet } from "react-router";
import { api, onNoCompany, type Health } from "../api";
import { onAccountChange, startAuth, useAccount } from "../auth";
import { COMPANY_KEY, useCompany } from "../company/api";
import { CompanySetupPage } from "../company/CompanySetupPage";
import { setToday } from "../format";
import { focusHeadingWhenShown } from "./focusHeading";
import { SignInPage } from "./SignInPage";
import { LoadError, Loading, Unreachable } from "./states";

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
function forgetLoaded(qc: QueryClient, keep: (key: readonly unknown[]) => boolean = () => false) {
  qc.removeQueries({ predicate: (q) => q.queryKey[0] !== "health" && !keep(q.queryKey) });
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
  return <CompanyGate />;
}

/** Someone signed in who belongs to no company sets one up first, at the same address. */
function CompanyGate() {
  const company = useCompany();
  const qc = useQueryClient();

  // Removed from the company while signed in: a 403 says so, or the company check does, whichever
  // answers first. The setup screen shows, and the effect below drops the rest.
  useEffect(
    () =>
      onNoCompany(() => {
        if (qc.getQueryData(COMPANY_KEY) !== null) qc.setQueryData(COMPANY_KEY, null);
      }),
    [qc],
  );

  // Nothing of a company the person has left stays loaded: not when they set up their own, and
  // not when a teammate adds them to another (the check then names a different company).
  const loaded = useRef(company.data);
  useEffect(() => {
    const before = loaded.current;
    loaded.current = company.data;
    if (!before || before.id === company.data?.id) return;
    const others = (key: readonly unknown[]) => !(key.length === 1 && key[0] === COMPANY_KEY[0]);
    if (company.data === null) forgetLoaded(qc, (key) => !others(key));
    // Still in the app: its screens load again from the start, with nothing of the old company.
    else qc.resetQueries({ predicate: (q) => q.queryKey[0] !== "health" && others(q.queryKey) });
  }, [company.data, qc]);

  // Setting up opens the app, and focus goes to the page's heading as after signing in.
  const before = useRef(company.data);
  useEffect(() => {
    const setUp = before.current === null && !!company.data;
    before.current = company.data;
    return setUp ? focusHeadingWhenShown() : undefined;
  }, [company.data]);

  if (company.data === undefined)
    return company.error ? (
      <div className="mx-auto max-w-3xl px-8 py-16">
        <LoadError error={company.error} />
      </div>
    ) : (
      <Loading />
    );
  if (company.data === null) return <CompanySetupPage />;
  return <Outlet />;
}
