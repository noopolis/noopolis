import assert from "node:assert/strict";
import test from "node:test";
import { parse } from "yaml";
import { engineModule } from "./live-engine.js";
import { sessionInput } from "./live-input.js";
import { projectFiles } from "./spawnfile.js";
import { canalMetropolis } from "./canal-ward.js";
import { steppedBridge } from "./street-footbridge.js";
import { verifyClearance } from "../scripts/verify-clearance.mjs";

const { createSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));

// Bridge steps that admit one direction at a time once turned both canal bridges into
// evening gridlocks. Restore that rule and the walkers must still sort themselves out.
function singleFileBridges(input) {
  const { navigation } = parse(input.world), single = new Set(navigation.single_file || []);
  for (const [a, b, section] of navigation.links)
    if (section?.includes("walk/bridge/") && steppedBridge(navigation.nodes[a], navigation.nodes[b])) single.add(section);
  // The world is close to the engine's source size limit, so keep the list on one line.
  const text = input.world, at = text.indexOf("\n  single_file:\n"), rest = text.slice(at + 1);
  return { ...input, world: text.slice(0, at + 1) + "  single_file: [" + [...single].sort().join(", ") + "]" + rest.slice(rest.search(/\n  [a-z_]+:/)) };
}

test("evening crowds at single-file canal bridges clear by themselves within an hour", () => {
  const input = singleFileBridges(sessionInput(projectFiles(canalMetropolis())));
  const run = createSession(input), still = new Map();
  let longest = { ticks: 0 };
  for (let tick = 0; tick < 200; tick++) {
    const { frame, sample } = run.step();
    verifyClearance(sample, input.bodySizes);
    for (const a of frame.agents) {
      if (a.place || a.stage === "waiting" || a.stage === "riding" || !a.at) { still.delete(a.id); continue; }
      const key = a.at.map(n => n.toFixed(2)).join(","), s = still.get(a.id);
      if (s?.key === key) s.ticks++;
      else still.set(a.id, { key, ticks: 1, id: a.id, from: tick });
      if (still.get(a.id).ticks > longest.ticks) longest = { ...still.get(a.id) };
    }
  }
  // Twelve five-minute ticks: an hour. The gridlock used to hold people until the day ended.
  assert.ok(longest.ticks <= 12, "held in place: " + JSON.stringify(longest));
});
