import assert from "node:assert/strict";
import { test } from "vitest";
import { startingCivics, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../simulation/catalog/index.ts";
import { engineModule, prepareSession, traceArm, type BranchTrial, type LiveSession, type LiveStep, type SessionInput } from "../../simulation/live/index.ts";
import { armInstruments } from "./branch-instruments.ts";

const place = "brewed-awakening";

/** The café scene as the review's live page played it, at tick 60, with each arm's reading of that frame. */
async function cafeAt(tick: number): Promise<{ step: LiveStep; run: LiveSession; input: SessionInput; town: ReturnType<typeof validateSociety> }> {
  const town = validateSociety(registryDocument("society/scene-brewed-awakening"));
  town.civics ??= startingCivics(town);
  assert.ok(town.liveSession);
  town.liveSession.speed = 120;
  const { input } = prepareSession(town);
  assert.ok(input, "the café scene compiles a session");
  const engine: { createSession(source: SessionInput): LiveSession } = await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const run = engine.createSession({ ...input, seed: "society-scene-brewed-awakening" });
  let step = run.step();
  while (step.frame.tick < tick) step = run.step();
  return { step, run, input, town };
}

const trialOf = (readings: BranchTrial["readings"]["a"], shared = 1): BranchTrial => ({ seed: "s", readings: { a: readings, b: readings }, transmissions: { a: [], b: [] },
  comparison: { coverage: { requested: 60 + shared, a: 60 + shared, b: 60 + shared, shared, complete: true } } as Partial<BranchTrial["comparison"]> as BranchTrial["comparison"] });

test("an arm reads the café at tick 60 as the live Instruments do: two residents, mood 96.05, the live tick length and the door queue", async () => {
  const { step, run, input, town } = await cafeAt(60);
  const team = town.teams.find((t) => t.id === place)!;
  const read = (s: LiveStep) => { const t = traceArm({ place, staff: new Set(), from: 60, ...(input.minutesPerTick !== undefined && { tickMinutes: input.minutesPerTick }) }); t.add(s); return t.trace().readings; };
  const [reading] = read(step);
  assert.equal(reading?.tickMinutes, 1 / 12, "the arm carries the live tick length");
  const [a] = armInstruments(trialOf([reading!]), town, team, 60, input.settings.anchors).measures;
  assert.ok(a && a.coverage !== "none" && a.measures.mood, "mood is measured, not missing");
  assert.equal(a.measures.mood.people, 2);
  assert.equal(Math.round(a.measures.mood.now * 100) / 100, 96.05, "the live page's mean of 93.1 and 99");
  // Positive control: one approaching agent held at the door counts once, and still as on the way.
  const held = structuredClone(step), agent = held.frame.agents.find((each) => each.to === place && each.place === undefined);
  assert.ok(agent, "someone is on the way to the café");
  agent.awaitingEntry = true;
  const queued = read(held)[0]!.agents.filter((each) => each.waiting && each.to === place);
  assert.deepEqual(queued.map((each) => [each.id, each.moving]), [[agent.id, true]]);
  // Each reading keeps the exact engine tick it observed, so the window ends at the last tick both arms read: 63, not 64.
  const trace = traceArm({ place, staff: new Set(), from: 60 }), frames = [step, run.step(), run.step(), run.step()];
  for (const each of frames) trace.add(each);
  const readings = trace.trace().readings;
  assert.deepEqual(readings.map((r) => r.tick), frames.map((f) => f.frame.tick));
  assert.deepEqual(readings.map((r) => r.tick), [60, 61, 62, 63]);
  const four = armInstruments(trialOf(readings, 4), town, team, 60, input.settings.anchors);
  assert.equal(four.to, 63);
  assert.equal(four.matched, true);
}, 120_000);
