import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { focusWhenReady, TRIES, WAIT_MS } from "./focusAfterDelete";

function page() {
  document.body.innerHTML = `
    <main><h1 tabindex="-1">Deals</h1><button id="next">Next</button><input id="elsewhere" /></main>`;
  return {
    heading: document.querySelector("h1") as HTMLElement,
    next: document.getElementById("next") as HTMLElement,
    elsewhere: document.getElementById("elsewhere") as HTMLElement,
  };
}

describe("focusWhenReady", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    document.body.innerHTML = "";
  });

  it("focuses the element it's given", () => {
    const { next } = page();
    focusWhenReady(() => next);
    vi.advanceTimersByTime(WAIT_MS);
    expect(next).toHaveFocus();
  });

  it("waits while the target isn't ready", () => {
    const { next } = page();
    let ready = false;
    focusWhenReady(() => (ready ? next : null));
    vi.advanceTimersByTime(WAIT_MS * 5);
    expect(document.body).toHaveFocus();
    ready = true;
    vi.advanceTimersByTime(WAIT_MS);
    expect(next).toHaveFocus();
  });

  it("doesn't focus an element that has left the page", () => {
    const { heading, next } = page();
    next.remove();
    focusWhenReady(() => next);
    vi.advanceTimersByTime(WAIT_MS * TRIES);
    expect(heading).toHaveFocus();
  });

  it("focuses the page's heading when the target never comes", () => {
    const { heading } = page();
    focusWhenReady(() => null);
    vi.advanceTimersByTime(WAIT_MS * (TRIES - 1));
    expect(document.body).toHaveFocus();
    vi.advanceTimersByTime(WAIT_MS);
    expect(heading).toHaveFocus();
  });

  it("leaves focus where the person put it while it waited", () => {
    const { next, elsewhere } = page();
    const target = vi.fn(() => null);
    focusWhenReady(target);
    elsewhere.focus();
    vi.advanceTimersByTime(WAIT_MS * TRIES);
    expect(elsewhere).toHaveFocus();
    expect(next).not.toHaveFocus();
    expect(target).not.toHaveBeenCalled();
  });

  it("stops asking once it has focused something", () => {
    const { next } = page();
    const target = vi.fn(() => next);
    focusWhenReady(target);
    vi.advanceTimersByTime(WAIT_MS * TRIES);
    expect(target).toHaveBeenCalledTimes(1);
  });
});
