import { expect, test, vi } from "vitest";
import { WORLD_FIRST_VIEW_READY_EVENT } from "../../../core/index.ts";
import type { AxisView } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { openingCityDetailView } from "./city-opening-detail-view.ts";

const { load } = vi.hoisted(() => ({ load: vi.fn(() => new Promise<never>(() => {})) }));
vi.mock("../layout/city-map-data.ts", () => ({
  openingRenderDetails: () => ({ stream: { load } }),
}));

test("loads the dragged side at low priority after tile progress stops", async () => {
  vi.useFakeTimers();
  let notify = vi.fn();
  vi.stubGlobal("MutationObserver", class {
    constructor(check: () => void) { notify = vi.fn(check); }
    observe() {}
    disconnect() {}
  });
  const view: AxisView = { right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale: 1, ox: 0, oy: 0, w: 360, h: 780 };
  const pane = Object.assign(new EventTarget(), { dataset: { mapTiles: "32", mapTilesPending: "1" } });
  const space = new EventTarget() as HTMLElement;
  Object.assign(space, { closest: () => pane });
  const control = new AbortController();
  const update = openingCityDetailView({ city: "amsterdam" } as CityMap, async () => {}, () => {});
  expect(update).toBeDefined();
  try {
    update!(view, false, () => {}, control.signal, space);
    space.dispatchEvent(Object.assign(new Event("pointerdown"), { pointerId: 1, isPrimary: true, button: 0, clientX: 220, clientY: 390 }));
    space.dispatchEvent(Object.assign(new Event("pointermove"), { pointerId: 1, clientX: 105, clientY: 390 }));
    expect(load).not.toHaveBeenCalled();

    pane.dispatchEvent(new Event(WORLD_FIRST_VIEW_READY_EVENT));
    await vi.advanceTimersByTimeAsync(900);
    expect(load).not.toHaveBeenCalled();
    pane.dataset.mapTiles = "33";
    notify();
    await vi.advanceTimersByTimeAsync(900);
    expect(load).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(600);
    expect(load).toHaveBeenCalledExactlyOnceWith("right", "low");
  } finally {
    control.abort();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  }
});
