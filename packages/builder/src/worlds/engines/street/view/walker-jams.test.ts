import assert from "node:assert/strict";
import { test } from "vitest";
import { engineModule, sessionInput } from "../../../../simulation/live/index.ts";
import { projectFiles } from "../../../../simulation/export/index.ts";
import { amsterdamGrid } from "../../../../simulation/catalog/index.ts";
import { steppedBridge } from "../layout/street-footbridge.ts";
import { verifyClearance } from "../../../../../scripts/verify-clearance.mjs";
import { parseWorldSource, streetWorldPackage, type SimWorld } from "@noopolis/model";
import type { LiveFrame, SessionInput } from "../../../../simulation/live/index.ts";

interface Session { step(): { frame: LiveFrame; sample: Parameters<typeof verifyClearance>[0] } }
interface Engine { createSession(input: SessionInput): Session }
const { createSession } = (await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"))) as Engine;

type Point = [number, number, number];
// The walking graph of the world file: its nodes, the links between them and the sections that admit one direction at a time.
interface Navigation { nodes: Record<string, Point>; links: [string, string, string | undefined][]; single_file?: string[] }
const navigationOf = (input: SessionInput): Navigation => parseWorldSource(input.world, input.worldFiles).navigation as unknown as Navigation;
// Where a walker stood, how long it has stood there and since when.
interface Stand { key: string; ticks: number; id: string; from: number }

// Bridge steps that admit one direction at a time once turned both canal bridges into
// evening gridlocks. Restore that rule and the walkers must still sort themselves out.
function singleFileBridges(input: SessionInput): SessionInput {
  const navigation = navigationOf(input), single = new Set(navigation.single_file || []);
  for (const [a, b, section] of navigation.links) {
    const from = navigation.nodes[a], to = navigation.nodes[b];
    if (section?.includes("walk/bridge/") && from && to && steppedBridge(from, to)) single.add(section);
  }
  // The world is close to the engine's source size limit; write it the way the editor does.
  const world: SimWorld = parseWorldSource(input.world, input.worldFiles);
  if (world.navigation) world.navigation["single_file"] = [...single].sort();
  const pkg = streetWorldPackage(world);
  return { ...input, world: pkg.source, ...(Object.keys(pkg.files).length > 0 ? { worldFiles: pkg.files } : {}) };
}

// Walking links, bucketed by area, to tell whether a walker stands on walkable ground.
function walkways(input: SessionInput): (at: number[]) => number {
  const navigation = navigationOf(input), cells = new Map<string, [Point, Point][]>(), unit = 4;
  for (const [a, b, section] of navigation.links) {
    if (section && !section.startsWith("walk/")) continue;
    const p = navigation.nodes[a], q = navigation.nodes[b];
    if (!p || !q) continue;
    for (let x = Math.floor(Math.min(p[0], q[0]) / unit); x <= Math.floor(Math.max(p[0], q[0]) / unit); x++)
      for (let z = Math.floor(Math.min(p[2], q[2]) / unit); z <= Math.floor(Math.max(p[2], q[2]) / unit); z++)
        {
          const key = x + "/" + z, cell = cells.get(key) ?? [];
          cell.push([p, q]);
          cells.set(key, cell);
        }
  }
  return (at: number[]) => {
    const [ax = 0, ay = 0, az = 0] = at;
    let best = Infinity;
    for (let x = Math.floor(ax / unit) - 1; x <= Math.floor(ax / unit) + 1; x++)
      for (let z = Math.floor(az / unit) - 1; z <= Math.floor(az / unit) + 1; z++)
        for (const [p, q] of cells.get(x + "/" + z) ?? []) {
          const dx = q[0] - p[0], dz = q[2] - p[2], len = dx * dx + dz * dz;
          const t = len ? Math.max(0, Math.min(1, ((ax - p[0]) * dx + (az - p[2]) * dz) / len)) : 0;
          if (Math.abs(p[1] + (q[1] - p[1]) * t - ay) > .6) continue;
          best = Math.min(best, Math.hypot(ax - p[0] - t * dx, az - p[2] - t * dz));
        }
    return best;
  };
}

test("evening crowds at single-file canal bridges clear by themselves, on walkable ground", () => {
  const project = amsterdamGrid(20, { layout: "metropolis" });
  project.liveSession = { ...project.liveSession, startMinute: 479 };
  const input = singleFileBridges(sessionInput(projectFiles(project)));
  const run = createSession(input), still = new Map<string, Stand>(), offWalkway = walkways(input);
  let farthest: { gap: number; id?: string; tick?: number; at?: number[] } = { gap: 0 };
  let longest: { ticks: number } = { ticks: 0 };
  for (let tick = 0; tick < 200; tick++) {
    const { frame, sample } = run.step();
    verifyClearance(sample, input.bodySizes as Parameters<typeof verifyClearance>[1]);
    for (const a of frame.agents) {
      if (a.place || a.stage === "waiting" || a.stage === "riding" || !a.at) { still.delete(a.id); continue; }
      // Passing lanes sit beside a walkway's centre line; a sidestep into open space does not.
      if (a.mode === "walk" && (a.at[1] ?? 0) < 1) {
        const gap = offWalkway(a.at);
        if (gap > farthest.gap) farthest = { gap, id: a.id, tick, at: a.at };
      }
      const key = a.at.map(n => n.toFixed(2)).join(","), s = still.get(a.id);
      if (s?.key === key) s.ticks++;
      else still.set(a.id, { key, ticks: 1, id: a.id, from: tick });
      const stand = still.get(a.id);
      if (stand && stand.ticks > longest.ticks) longest = { ...stand };
    }
  }
  // Five simulated minutes at 5s/tick (60 ticks). The gridlock used to hold people until the day ended.
  assert.ok(longest.ticks <= 60, "held in place: " + JSON.stringify(longest));
  // Three-lane crossings (f9ce121) plus Simfile's 1.85x outer passing lane (3befddb) reach 1.323m from centre.
  assert.ok(farthest.gap <= 1.4, "a walker left the walkways: " + JSON.stringify(farthest));
});
