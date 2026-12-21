// The Brewed Awakening scene's morning holds when the clock jumps and when a mind steers the waitress: the regulars
// still come up to the café and Max is at work, not at home.
import assert from "node:assert/strict";
import { test } from "vitest";
import { compileProject, parseProjectWorld } from "@noopolis/model";
import { registryWorld } from "../catalog/index.ts";
import { projectFiles } from "../export/index.ts";
import { liveSessionFiles, sessionInput } from "../live/index.ts";
import { loadEngine } from "../world/world-test-support.ts";

const { playSession } = await loadEngine();
const placeOf = (agents: readonly { id: string; place?: string | undefined }[], id: string): string | undefined =>
  agents.find((agent) => agent.id === id)?.place;

test("a jump over the regulars' departures still brings Gus and Dev up to the café", () => {
  const input = sessionInput(projectFiles(registryWorld("society/scene-brewed-awakening")));
  const ticks = (minutes: number): number => Math.round(minutes / (input.minutesPerTick ?? 1));
  const session = playSession(input);
  session.step();
  // 07:00 to 08:45: Gus set off at 07:01 and Dev at 08:30, both inside the jump.
  assert.ok(session.seekCoarse, "the browser engine jumps coarse");
  const after = session.seekCoarse(ticks(105));
  assert.equal(placeOf(after.frame.agents, "gus-ledger"), "brewed-awakening", "Gus is up in the café, not stuck at home");
  assert.equal(placeOf(after.frame.agents, "dev-hayes"), "brewed-awakening", "Dev came up before his standup");
  assert.ok(after.events.some((event) => event.kind === "presence.left" && event.actor === "gus-ledger"), "the jump reports Gus setting off");
});

test("Max with a mind of her own starts the morning at work, where her shift has her at 07:00", () => {
  const project = registryWorld("society/scene-brewed-awakening");
  project.liveSession = { ...project.liveSession, agents: ["max-blackwood"] };
  const world = parseProjectWorld(compileProject(project, liveSessionFiles), "preview/Simfile").world;
  assert.equal(world.presence?.["max-blackwood"], "brewed-awakening");
  assert.equal(world.actors?.["max-blackwood"]?.policy, "agent", "her mind steers her from there");
});
