import assert from "node:assert/strict";
import { test } from "vitest";
import { sceneCamera } from "../../../shared/layout/index.ts";
import { cityHome } from "@noopolis/model";
import { createDistrictView } from "./city-district-view.ts";
import type { DistrictFootprint } from "../layout/street-district-footprints.ts";

const block = (id: string, name: string, x: number): DistrictFootprint => ({ id, name, anchor: [x, 0], groundY: .1, roofY: 4,
  bounds: [x - 12, x + 12, -12, 12], labelBounds: [x - 12, x + 12, -12, 12], loops: [[[x - 12, -12], [x + 12, -12], [x + 12, 12], [x - 12, 12]]] });
// The names at each step of a slow zoom from the whole city to one block, by id: how solid and how wide.
function sweep(areas: DistrictFootprint[]): Map<string, { alpha: number; width: number }>[] {
  const view = createDistrictView(new Map(areas.map((a) => [a.id, a])));
  return Array.from({ length: 600 }, (_, i) => {
    const zoom = Math.exp(Math.log(.1) + (Math.log(40) - Math.log(.1)) * i / 599);
    const camera = sceneCamera([-40, 40, -14, 14], 7, { ...cityHome, zoom, orbitPan: { x: 0, y: 0 } }, 900, 600);
    return new Map(view.prepare(camera).titles.map((t) => [t.id, { alpha: (t as { alpha?: number }).alpha ?? 1, width: t.width }]));
  });
}

test("a district name fades in and out over a zoom range instead of popping", () => {
  const steps = sweep([block("a", "Oud West", 0)]), alpha = steps.map((s) => s.get("a")?.alpha ?? 0);
  assert.ok(alpha.some((a) => a === 1) && alpha.at(0) === 0 && alpha.at(-1) === 0, "the name comes and goes in the sweep");
  const jump = Math.max(...alpha.slice(1).map((a, i) => Math.abs(a - alpha[i]!)));
  assert.ok(jump < .3, `the largest change in one zoom step is ${jump}`);
});

test("a crowded district name shrinks only as far as it must, so it grows back without a jump", () => {
  const steps = sweep([block("a", "Oude Westerpark", -9), block("b", "Oud Zuid", 9), block("c", "Oosterparkbuurt", 27)]);
  let worst = 1;
  for (let i = 1; i < steps.length; i++) for (const id of ["a", "b", "c"]) {
    const was = steps[i - 1]!.get(id), now = steps[i]!.get(id);
    if (was && now && was.alpha === 1 && now.alpha === 1) worst = Math.max(worst, now.width / was.width, was.width / now.width);
  }
  assert.ok(worst < 1.08, `the widest change in one zoom step is ${worst}`);
});
