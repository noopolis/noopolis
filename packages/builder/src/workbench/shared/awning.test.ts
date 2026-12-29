import { afterEach, expect, it, vi } from "vitest";
import { startShipShow } from "./awning.ts";

afterEach(() => { vi.unstubAllGlobals(); });

it("closes the open building before the show with ships starts", () => {
  const heard: string[] = [], close = { click: () => { heard.push("close"); } };
  const pane = Object.assign(new EventTarget(), { querySelector: (what: string) => what === "[data-close-interior]" ? close : null });
  pane.addEventListener("noopolis:ships", () => { heard.push("ships"); });
  vi.stubGlobal("document", { querySelector: () => pane });
  startShipShow();
  expect(heard).toEqual(["close", "ships"]);
});
