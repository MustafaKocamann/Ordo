import "@testing-library/jest-dom/vitest";
import { cleanup, configure } from "@testing-library/react";
import { afterEach } from "vitest";

// Whole-app tests render the layout and a screen; with coverage on, the first paint can take over a second.
configure({ asyncUtilTimeout: 3000 });

afterEach(() => cleanup());
