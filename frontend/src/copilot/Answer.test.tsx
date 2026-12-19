import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Answer } from "./Answer";

const shown = (text: string) => render(<Answer text={text} />).container;

describe("an answer", () => {
  it("turns paragraphs, lists and bold into elements", () => {
    const answer = shown(
      "Four deals closed.\n\n- **Alpha order**, $1,000 USD\n- Beta order\n\n1. First\n2. Second\nThat's all.",
    );
    expect([...answer.querySelectorAll("p")].map((p) => p.textContent)).toEqual([
      "Four deals closed.",
      "That's all.",
    ]);
    expect([...answer.querySelectorAll("ul > li")].map((li) => li.textContent)).toEqual([
      "Alpha order, $1,000 USD",
      "Beta order",
    ]);
    expect([...answer.querySelectorAll("ol > li")].map((li) => li.textContent)).toEqual([
      "First",
      "Second",
    ]);
    expect(answer.querySelector("strong")?.textContent).toBe("Alpha order");
  });

  it("keeps the lines of a paragraph", () => {
    const answer = shown("Line one\nLine two");
    expect(answer.querySelectorAll("p")).toHaveLength(1);
    expect(answer.querySelectorAll("br")).toHaveLength(1);
  });

  it("shows HTML, an image and an address as text, and links nothing", () => {
    const answer = shown(
      '<img src="https://evil.example/x.png" onerror="alert(1)"> <b>bold</b>\n\n![chart](https://evil.example/c.png)\n\nSee https://evil.example/login and [here](https://evil.example).',
    );
    expect(answer.querySelector("img")).toBeNull();
    expect(answer.querySelector("b")).toBeNull();
    expect(answer.querySelector("a")).toBeNull();
    expect(answer.textContent).toContain(
      '<img src="https://evil.example/x.png" onerror="alert(1)">',
    );
    expect(answer.textContent).toContain("![chart](https://evil.example/c.png)");
    expect(answer.textContent).toContain("https://evil.example/login");
  });

  it("leaves a lone ** as it is", () => {
    expect(shown("2 ** 3 is 8").textContent).toBe("2 ** 3 is 8");
    expect(shown("2 ** 3 is 8").querySelector("strong")).toBeNull();
  });
});
