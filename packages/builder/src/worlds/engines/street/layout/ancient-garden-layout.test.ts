// Garden kit guards on synthetic courts: determinism, variation by input, use modes, forecourt, lanes, pool and sculpture clearance.
import assert from "node:assert/strict";
import { test } from "vitest";
import { area, contains, inset, overlaps } from "./ancient-garden-geometry.ts";
import { planGarden } from "./ancient-garden-layout.ts";
import type { GardenInput, Rect } from "./ancient-garden-types.ts";

const AXES: GardenInput["compass"] = { N: [1, 0], S: [-1, 0], E: [0, -1], W: [0, 1] };
const court: Rect = [-8, 4, -5, 11];
const ring: [number, number][] = [[-10, -7], [6, -7], [6, 13], [-10, 13]];
const base = (over: Partial<GardenInput> = {}): GardenInput => ({
  id: "t/p", kind: "peristyle", court, ring, wealth: "rich", mode: "ornamental", compass: AXES, doors: [], features: [], seed: "t", ...over,
});
const recon = { basis: "reconstructed" as const, source: "test" };

test("the same input always plans the same garden, and a different seed plans a different one", () => {
  assert.deepEqual(planGarden(base()), planGarden(base()));
  assert.notDeepEqual(planGarden(base()).plants.map((p) => p.at), planGarden(base({ seed: "other" })).plants.map((p) => p.at));
});

test("wealth, use and size change the layout", () => {
  const rich = planGarden(base()), modest = planGarden(base({ wealth: "modest" }));
  assert.ok(rich.basins.length === 1 && modest.basins.length === 0, "a wealthy court gets a generated pool, a modest one does not");
  const production = planGarden(base({ mode: "production" }));
  assert.ok(production.beds.every((b) => b.row) && production.plants.some((p) => p.cls === "crop"), "production beds are crop rows");
  assert.ok(production.basins.length === 0);
  const reused = planGarden(base({ mode: "reused" }));
  assert.ok(reused.beds.some((b) => b.row) && reused.beds.some((b) => !b.row), "a reused garden mixes ornamental beds and rows");
  const small = planGarden(base({ court: [-3, 3, -3, 3] }));
  assert.ok(small.plants.length < rich.plants.length);
});

test("everything lies inside the court, clear of its edge", () => {
  const g = planGarden(base({ apron: { side: "W", depth: 3, provenance: recon } }));
  const inner = inset(g.court, .2);
  for (const bed of g.beds) assert.ok(contains(inner, bed.rect), bed.id);
  for (const p of g.plants) assert.ok(contains(inner, [p.at[0] - p.radius * .5, p.at[0] + p.radius * .5, p.at[1] - p.radius * .5, p.at[1] + p.radius * .5]), p.id);
  for (const b of g.basins) assert.ok(contains(inner, [b.rect[0] - b.rim, b.rect[1] + b.rim, b.rect[2] - b.rim, b.rect[3] + b.rim]));
});

test("the forecourt stays unplanted and the pool keeps a walk around it", () => {
  const g = planGarden(base({ apron: { side: "W", depth: 3, provenance: recon } }));
  assert.ok(g.apron);
  for (const bed of g.beds) assert.ok(!overlaps(bed.rect, g.apron!.rect), "no bed on the forecourt");
  const pool = g.basins[0]!;
  for (const bed of g.beds) assert.ok(!overlaps(bed.rect, [pool.rect[0] - pool.rim - .8, pool.rect[1] + pool.rim + .8, pool.rect[2] - pool.rim - .8, pool.rect[3] + pool.rim + .8]));
});

test("door sightlines stay free of tall planting", () => {
  const g = planGarden(base({ doors: [{ id: "x", at: [5.2, 3], width: 2.4 }] }));
  assert.ok(g.lanes.length > 0);
  for (const p of g.plants) {
    if (p.height <= .7) continue;
    for (const lane of g.lanes) assert.ok(!overlaps(lane, [p.at[0] - p.radius, p.at[0] + p.radius, p.at[1] - p.radius, p.at[1] + p.radius]), p.id);
  }
});

test("free-standing sculpture sits clear of beds, with its own footprint", () => {
  const g = planGarden(base({ features: [{ id: "boy", kind: "statuette", shape: "boy", anchor: { corner: "NE", inset: .8 }, provenance: { basis: "attested", source: "t" } }] }));
  const piece = g.pieces[0]!;
  assert.ok(piece.at[0] > 0 && piece.at[1] < 3, "NE corner is high x, low z");
  for (const bed of g.beds) assert.ok(!overlaps(bed.rect, piece.footprint));
  assert.ok(area(piece.footprint) > 0);
});
