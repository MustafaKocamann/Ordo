import "@testing-library/jest-dom/vitest";
import { act, cleanup, configure, getConfig, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createElement } from "react";
import { afterEach, beforeEach } from "vitest";

// A test that waits for the screen (findBy, waitFor, userEvent) leaves React outside act(), and
// there React holds back every reveal of a suspended screen for 300 ms after the last loading
// state. A whole-app test suspends several times in a row, so each wait cost a third of a second.
// While a wait is running, this flushes React in act() every few milliseconds, which skips that
// hold-back. Every assertion is the same; only the idle time goes. userEvent goes through the same
// wrapper, but it sends its events one after another and needs React to draw between them, so its
// calls keep the plain wrapper.
//
// A test that times out leaves its wait running. The flushing stops when the test ends (the run
// number changes), so it never overlaps the next test's act() calls, which would leave that test
// with an empty screen. userEvent's plain wrapper can't be stopped, and it switches React's
// act environment off while it runs, so each test starts with it back on.
let run = 0;
const { asyncWrapper } = getConfig();
const fromUserEvent = () => new Error().stack?.includes("user-event") ?? false;
configure({
  asyncWrapper: (callback) =>
    fromUserEvent()
      ? asyncWrapper(callback)
      : asyncWrapper(async () => {
          const mine = run;
          let finished = false;
          const outcome = callback().then(
            (value: unknown) => ({ failed: false as const, value }),
            (error: unknown) => ({ failed: true as const, error }),
          );
          void outcome.then(() => (finished = true));
          while (!finished && mine === run) {
            await act(() => new Promise((resolve) => setTimeout(resolve, 2)));
          }
          if (!finished) throw new Error("The test ended while this was still waiting.");
          const settled = await outcome;
          if (settled.failed) throw settled.error;
          return settled.value;
        }),
  // A wait that outlasts the test's own 1 s limit only turns a clear "not found" into "timed out".
  asyncUtilTimeout: 900,
});

beforeEach(() => {
  Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
});
afterEach(() => {
  run += 1;
  cleanup();
});

// The first render, click and wait in a process are the slowest, since nothing is compiled yet. Doing
// one here, before the tests start, keeps that start-up out of whichever test happens to run first.
// A test file in Node's environment (the PDF's) has no page to render in.
if (typeof document !== "undefined") {
  render(createElement("button", { type: "button" }, "warm up"));
  await userEvent.setup({ delay: null }).click(await screen.findByRole("button"));
  cleanup();
}
