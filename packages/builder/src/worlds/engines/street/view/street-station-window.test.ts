import { expect, it, vi } from "vitest";
import type { AxisView } from "../../../shared/layout/index.ts";
import { stationWindow } from "./street-station-window.ts";

const view: AxisView = {
  right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale: 2, ox: 180, oy: 390, w: 360, h: 780,
};

it("keeps stations beside the screen and leaves desktop and street level alone", () => {
  try {
    vi.stubGlobal("innerWidth", 360);
    vi.stubGlobal("navigator", { maxTouchPoints: 0 });
    expect(stationWindow(view)).toBeUndefined();
    vi.stubGlobal("navigator", { maxTouchPoints: 5 });
    const near = stationWindow(view)!;
    expect(near(91, 112, 190, 210)).toBe(true);
    expect(near(-400, -300, -20, 20)).toBe(false);
    expect(near(-40, 35, 310, 400)).toBe(false);
    expect(stationWindow({ ...view, perspective: {} as NonNullable<AxisView["perspective"]> })).toBeUndefined();
    vi.stubGlobal("innerWidth", 1440);
    expect(stationWindow(view)).toBeUndefined();
  } finally { vi.unstubAllGlobals(); }
});
