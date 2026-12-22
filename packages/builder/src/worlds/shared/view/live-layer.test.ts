import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { newYorkSociety } from "../../../simulation/cities/index.ts";
import { pinQuality } from "../../core/index.ts";
import { liveLayer } from "./live-layer.ts";

afterEach(() => {
  pinQuality(null);
  vi.unstubAllGlobals();
});

test("the light follows a quality change while the world stays open and paused", () => {
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
  const pane = { dataset: {}, closest: () => null }, canvas = { parentElement: { closest: () => pane } } as unknown as HTMLCanvasElement;
  const sun = { lat: 40.76, lon: -73.98, dayOfYear: 105, timeZone: "America/New_York" }, project = newYorkSociety();
  pinQuality("high");
  const open = liveLayer(canvas, project, sun, true), live = open.lighting;
  assert.ok(live.sun?.buildingLight, "a high-quality map opens in the live daylight");
  pinQuality("medium");
  assert.equal(open.lighting.sun?.buildingLight, undefined);
  assert.deepEqual(open.lighting, liveLayer(canvas, project, sun, true).lighting, "as if the world had opened in this quality");
  pinQuality("high");
  assert.deepEqual(open.lighting, live);
});
