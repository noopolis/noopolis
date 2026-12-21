// A session with no length set plays on until it is paused or reset, through Simfile's per-world bound, for a blank
// design and a blank city alike; a length set in the session settings still stops it.
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { afterAll, test } from "vitest";
import type { Society } from "@noopolis/model";
import { blankProject } from "../catalog/index.ts";
import { engineModule, prepareSession, type LiveStep, type SessionInput } from "../live/index.ts";
import { must, type Engine } from "../world/world-test-support.ts";

const dir = await mkdtemp(join(tmpdir(), "noopolis-open-"));
afterAll(() => rm(dir, { recursive: true, force: true }));
const module = join(dir, "engine.mjs");
await writeFile(module, engineModule());
const { createSession, playSession }: Engine = await import(pathToFileURL(module).href);

// A new team with one member: the design a user starts from scratch, which used to stop after 30 ticks.
function blankTeam(ticks?: number): Society {
  const project = blankProject("Blank", "team");
  project.people.push({ id: "ada", name: "Ada", role: "", teamIds: [must(project.rootGroupId)], story: "", goal: "", instructions: "", tools: [], mnemeId: "" });
  if (ticks !== undefined) project.liveSession = { ...project.liveSession, ticks };
  return project;
}
const inputOf = (project: Society): SessionInput => must(prepareSession(project).input, "a session input");

function play(input: SessionInput, ticks: number): LiveStep[] {
  const session = playSession(input), steps: LiveStep[] = [];
  for (let tick = 0; tick < ticks; tick++) {
    if (session.done) break;
    const step = session.step();
    assert.equal(step.done, false, "the session never ends on its own");
    if (tick < 3 || ticks - tick <= 3) steps.push(step);
  }
  return steps;
}

test("a blank design plays past tick 30 and on past its first day", () => {
  const input = inputOf(blankTeam());
  assert.equal(input.settings.ticks, 30);
  assert.equal(input.settings.passTicks, 86400, "a pass is one day of 1 s ticks");
  const seconds = must(input.minutesPerTick) * 60;
  const steps = play(input, 86400 + 40);
  const last = must(steps.at(-1));
  assert.equal(last.frame.tick, 86400 + 39);
  assert.equal(last.done, false);
  assert.equal(last.sample.sim_time, (86400 + 39) * seconds, "the clock carries on into the second day");
  assert.ok(last.frame.agents.some((agent) => agent.id === "ada"));
  assert.deepEqual(steps.map((step) => step.frame.tick), [0, 1, 2, 86400 + 37, 86400 + 38, 86400 + 39]);
});

test("a blank city plays on past its first day with its clock unbroken", () => {
  const input = inputOf(blankProject("Blank city", "society"));
  assert.equal(input.settings.passTicks, 17280);
  const steps = play(input, 17280 + 3);
  const [first, , , end, , last] = steps.map((step) => must(step.sample.variables.local_minute, "a local minute"));
  assert.equal(must(steps.at(-1)).frame.tick, 17282);
  assert.ok(Math.abs(must(last) - (must(first) + 2 * 5 / 60)) < 1e-6, "the minute after midnight follows on from the day before");
  assert.ok(Math.abs(must(end) - must(first)) < 1e-6);
});

test("a length set in the session settings still stops the session there", () => {
  const input = inputOf(blankTeam(30));
  assert.equal(input.settings.passTicks, undefined);
  const session = playSession(input);
  for (let tick = 0; tick < 30; tick++) session.step();
  assert.equal(session.done, true);
  assert.equal(session.tick, 30);
});

test("a run plays its ticks in one world, as simfile run --local does, whether or not the design sets a length", () => {
  const input = inputOf(blankTeam()), session = createSession(input);
  for (let tick = 0; tick < input.settings.ticks; tick++) session.step();
  assert.equal(session.done, true);
});
