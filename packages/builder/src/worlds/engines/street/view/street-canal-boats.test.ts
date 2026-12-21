// The canal boats' routes take a second of planning: it must stay out of the backdrop's tile work, which a map's
// tiles wait on before they count as built, and out of the frame that asks for the boats.
import { afterEach, expect, test, vi } from "vitest";
import type { AxisView } from "../../../shared/layout/index.ts";
import { plannedFleet } from "../layout/city-canal-boats.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityBackdrop } from "../three/city-backdrop.ts";
import { canalBoatTraffic } from "./street-canal-boats.ts";

const far: AxisView = { right: [1, 0, 0], down: [0, 0, 1], front: [0, -1, 0], scale: 0, ox: 0, oy: 0, w: 1, h: 1 };
const map = cityMap("amsterdam");

afterEach(() => { vi.unstubAllGlobals(); });

test("the Amsterdam backdrop's idle work ends without planning a boat", () => {
  const { tiles } = cityBackdrop(map, new Set());
  expect(tiles.idle).toBeDefined();
  for (let steps = 0; !tiles.idle!(); steps++) expect(steps).toBeLessThan(10_000);
  expect(plannedFleet(map)).toBeUndefined();
});

test("asking for the boats plans them only in idle callbacks, within each one's time left", () => {
  const waiting: IdleRequestCallback[] = [];
  vi.stubGlobal("requestIdleCallback", (callback: IdleRequestCallback) => waiting.push(callback));
  expect(canalBoatTraffic(map, 0, far)).toEqual([]);
  canalBoatTraffic(map, 0, far);
  expect(plannedFleet(map)).toBeUndefined();
  expect(waiting).toHaveLength(1);
  let callbacks = 0;
  while (!plannedFleet(map)) {
    const callback = waiting.shift();
    expect(callback, "planning asks for another idle callback until it ends").toBeDefined();
    // Give each callback one planning step. A second request runs out of idle time.
    let reads = 0;
    callback!({ didTimeout: false, timeRemaining: () => ++reads === 1 ? 30 : 0 });
    expect(reads).toBeGreaterThan(0);
    expect(reads).toBeLessThanOrEqual(2);
    callbacks++;
  }
  expect(callbacks).toBeGreaterThan(1);
  expect(plannedFleet(map)!.boats.length).toBeGreaterThan(0);
});
