// @ts-nocheck
import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { engineModule, sessionInput } from "../../../../simulation/live/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";
import { canalMetropolis } from "../../../../simulation/catalog/index.ts";
import { steppedBridge } from "../layout/street-footbridge.ts";
import { verifyClearance } from "../../../../../scripts/verify-clearance.mjs";
import { streetWorldSource } from "@noopolis/model";

const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));

// Bridge steps that admit one direction at a time once turned both canal bridges into
// evening gridlocks. Restore that rule and the walkers must still sort themselves out.
function singleFileBridges(input) {
  const { navigation } = parse(input.world), single = new Set(navigation.single_file || []);
  for (const [a, b, section] of navigation.links)
    if (section?.includes("walk/bridge/") && steppedBridge(navigation.nodes[a], navigation.nodes[b])) single.add(section);
  // The world is close to the engine's source size limit; write it the way the editor does.
  const world = parse(input.world);
  world.navigation.single_file = [...single].sort();
  return { ...input, world: streetWorldSource(world) };
}

// Walking links, bucketed by area, to tell whether a walker stands on walkable ground.
function walkways(input) {
  const { navigation } = parse(input.world), cells = new Map(), unit = 4;
  for (const [a, b, section] of navigation.links) {
    if (section && !section.startsWith("walk/")) continue;
    const p = navigation.nodes[a], q = navigation.nodes[b];
    for (let x = Math.floor(Math.min(p[0], q[0]) / unit); x <= Math.floor(Math.max(p[0], q[0]) / unit); x++)
      for (let z = Math.floor(Math.min(p[2], q[2]) / unit); z <= Math.floor(Math.max(p[2], q[2]) / unit); z++)
        (cells.get(x + "/" + z) ?? cells.set(x + "/" + z, []).get(x + "/" + z)).push([p, q]);
  }
  return at => {
    let best = Infinity;
    for (let x = Math.floor(at[0] / unit) - 1; x <= Math.floor(at[0] / unit) + 1; x++)
      for (let z = Math.floor(at[2] / unit) - 1; z <= Math.floor(at[2] / unit) + 1; z++)
        for (const [p, q] of cells.get(x + "/" + z) ?? []) {
          const dx = q[0] - p[0], dz = q[2] - p[2], len = dx * dx + dz * dz;
          const t = len ? Math.max(0, Math.min(1, ((at[0] - p[0]) * dx + (at[2] - p[2]) * dz) / len)) : 0;
          if (Math.abs(p[1] + (q[1] - p[1]) * t - at[1]) > .6) continue;
          best = Math.min(best, Math.hypot(at[0] - p[0] - t * dx, at[2] - p[2] - t * dz));
        }
    return best;
  };
}

test("evening crowds at single-file canal bridges clear by themselves, on walkable ground", () => {
  const input = singleFileBridges(sessionInput(projectFiles(canalMetropolis())));
  const run = createSession(input), still = new Map(), offWalkway = walkways(input);
  let farthest = { gap: 0 };
  let longest = { ticks: 0 };
  for (let tick = 0; tick < 200; tick++) {
    const { frame, sample } = run.step();
    verifyClearance(sample, input.bodySizes);
    for (const a of frame.agents) {
      if (a.place || a.stage === "waiting" || a.stage === "riding" || !a.at) { still.delete(a.id); continue; }
      // Passing lanes sit beside a walkway's centre line; a sidestep into open space does not.
      if (a.mode === "walk" && a.at[1] < 1) {
        const gap = offWalkway(a.at);
        if (gap > farthest.gap) farthest = { gap, id: a.id, tick, at: a.at };
      }
      const key = a.at.map(n => n.toFixed(2)).join(","), s = still.get(a.id);
      if (s?.key === key) s.ticks++;
      else still.set(a.id, { key, ticks: 1, id: a.id, from: tick });
      if (still.get(a.id).ticks > longest.ticks) longest = { ...still.get(a.id) };
    }
  }
  // Fifteen five-minute ticks. The gridlock used to hold people until the day ended.
  assert.ok(longest.ticks <= 15, "held in place: " + JSON.stringify(longest));
  assert.ok(farthest.gap <= .75, "a walker left the walkways: " + JSON.stringify(farthest));
});
