import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { StreetEdge } from "../../../shared/layout/street-paths-graph.ts";
import { polylineLinkLoads } from "./street-crowd-links.ts";
import { buildCrowdWalkIndex, placeVisibleCrowd } from "./street-crowd-placement.ts";

function sidewalk(ax: number, az: number, bx: number, bz: number): StreetEdge {
  return { from: [ax, 0.33, az], to: [bx, 0.33, bz], surface: "sidewalk", length: Math.hypot(bx - ax, bz - az) };
}

// Two equally long streets 100 units apart; the simulation puts 60 walkers on one and 3 on the other.
const busy = [sidewalk(0, 0, 40, 0), sidewalk(40, 0, 80, 0)];
const quiet = [sidewalk(0, 100, 40, 100), sidewalk(40, 100, 80, 100)];
const links = [0, 0, 40, 0, 35, 80, 0, 40, 0, 25, 0, 100, 40, 100, 3];

function drawnPerStreet(walkLinks: readonly number[] | undefined): { busy: number; quiet: number } {
  const index = buildCrowdWalkIndex([...busy, ...quiet], []);
  const out = { busy: 0, quiet: 0 };
  placeVisibleCrowd({
    index, bounds: [-10, 90, -10, 110], crowd: { at: {}, travelling: 63 }, recordedMoving: 0,
    seed: "routes", renderTick: 40, residentScale: 0.7, ...(walkLinks && { walkLinks }),
    emit: (_x, _y, z) => { if (z < 50) out.busy++; else out.quiet++; },
  });
  return out;
}

describe("route crowd", () => {
  it("sums each link's walkers onto the polyline holding that walk edge, in either direction", () => {
    const index = buildCrowdWalkIndex([...busy, ...quiet], []);
    const { loads, total } = polylineLinkLoads(index, [...links, 7, 7, 9, 9, 50]);
    assert.equal(total, 63, "a link off every walk edge is left out");
    assert.deepEqual([...loads].sort((a, b) => a - b), [3, 60]);
  });

  it("draws a busy route many times as full as a quiet one and keeps the total", () => {
    const routed = drawnPerStreet(links);
    assert.equal(routed.busy + routed.quiet, 63);
    assert.ok(routed.busy >= 10 * routed.quiet, `busy ${routed.busy} vs quiet ${routed.quiet}`);
    const even = drawnPerStreet(undefined);
    assert.ok(Math.abs(even.busy - even.quiet) <= 2, `without link loads both streets draw alike (${even.busy} vs ${even.quiet})`);
  });
});
