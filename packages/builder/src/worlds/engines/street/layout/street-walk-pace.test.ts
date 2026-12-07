import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import type { StreetEdge } from "../../../shared/layout/street-paths-graph.ts";
import { buildCrowdWalkIndex, placeVisibleCrowd } from "./street-crowd-placement.ts";
import { crowdClock } from "./street-walk-pace.ts";

// Amsterdam's live session: 15 simulated seconds a tick, people drawn at 0.7.
const TICK_SECONDS = 15;
const RESIDENT_SCALE = 0.7;
const TARGET_MPS = 1.35;

const street: StreetEdge = { from: [0, 0.33, 0], to: [4000, 0.33, 0], surface: "sidewalk", length: 4000 };
const index = buildCrowdWalkIndex([street], []);

function positions(realSeconds: number, speed: number): Map<string, number> {
  // At playback speed N one tick lasts TICK_SECONDS / N real seconds (`stepIntervalMs`), and the street view
  // draws at that tick plus the fraction played (`renderTick`).
  const renderTick = 100 + (realSeconds * speed) / TICK_SECONDS;
  const out = new Map<string, number>();
  placeVisibleCrowd({
    index, bounds: [-10, 4010, -10, 10], crowd: { at: {}, travelling: 400 }, recordedMoving: 0, seed: "pace",
    renderTick: crowdClock(renderTick, TICK_SECONDS), residentScale: RESIDENT_SCALE, maxTotal: 400,
    emit: (x, _y, _z, _h, _s, _g, id) => { out.set(id, x); },
  });
  return out;
}

describe("drawn walking pace", () => {
  for (const speed of [1, 10, 60]) {
    it(`walks about ${TARGET_MPS} m/s of map at ${speed}x, ${speed} times that per real second`, () => {
      const dt = 2 / speed;
      const a = positions(0, speed), b = positions(dt, speed);
      const paces: number[] = [];
      for (const [id, x] of a) {
        const next = b.get(id);
        if (next === undefined || Math.abs(next - x) > 1000) continue;
        paces.push((Math.abs(next - x) * CITY_UNIT) / dt / speed);
      }
      assert.ok(paces.length > 100, `${paces.length} walkers measured`);
      const mean = paces.reduce((sum, p) => sum + p, 0) / paces.length;
      assert.ok(Math.abs(mean - TARGET_MPS) <= 0.1 * TARGET_MPS, `${speed}x: ${(mean * speed).toFixed(2)} map m per real s, want ${(TARGET_MPS * speed).toFixed(2)}`);
      assert.ok(Math.min(...paces) >= 0.75 * TARGET_MPS && Math.max(...paces) <= 1.25 * TARGET_MPS, "people keep a natural spread of pace");
    });
  }
});
