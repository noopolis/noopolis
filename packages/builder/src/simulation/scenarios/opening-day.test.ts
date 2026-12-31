import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { gridSociety } from "../cities/index.ts";
import { projectFiles } from "../export/index.ts";
import { prepareSession, restartSession, sessionInput } from "../live/index.ts";
import { inputForPass } from "../live/live-passes.ts";
import { loadEngine } from "../world/world-test-support.ts";

const { createSession } = await loadEngine();
const society = (startMinute: number) => {
  const grid = gridSociety(3, { layout: "metropolis" });
  return validateSociety({ ...grid, population: "population/amsterdam-centre", liveSession: { ...grid.liveSession, startMinute, seed: "opening" } });
};
const input = (startMinute: number) => sessionInput(projectFiles(society(startMinute)));

test("a session that opens in the rush has people under way at once, plays the same twice and lands a jump where play lands", { timeout: 240_000 }, () => {
  const rush = input(8 * 60 + 30);
  assert.deepEqual(input(8 * 60 + 30), rush);
  assert.ok(rush.settings.underWay, "people are under way");
  const play = createSession(rush), again = createSession(rush), steps = Array.from({ length: 40 }, () => play.step());
  const [first] = steps;
  assert.ok(first!.sample.crowd!.travelling > 100, "travelling " + first!.sample.crowd!.travelling);
  assert.deepEqual(Array.from({ length: 40 }, () => again.step()), steps);
  const jump = createSession(rush), landing = jump.seekCoarse!(40);
  assert.deepEqual(landing.sample.crowd, steps.at(-1)!.sample.crowd);
  assert.deepEqual(landing.sample.bodies, steps.at(-1)!.sample.bodies);
  assert.deepEqual(jump.step().sample, play.step().sample);
});

test("a crowd that comes in late changes nothing seen before, is all there at its tick, and plays the same again", { timeout: 240_000 }, () => {
  const project = society(8 * 60 + 30), from = 45;
  const early = prepareSession(project, false).input!, late = prepareSession(project, true, { from }).input!;
  assert.equal(late.settings.crowdFrom, from);
  const seen = createSession(early), play = createSession(late), steps = [];
  for (let tick = 0; tick < from; tick++) {
    const before = seen.step(), step = play.step();
    steps.push(step);
    assert.deepEqual(step.frame.agents, before.frame.agents, "the named people at tick " + tick);
    assert.deepEqual(step.frame.vehicles, before.frame.vehicles, "the vehicles at tick " + tick);
    assert.equal(step.sample.crowd?.travelling ?? 0, 0);
  }
  const shown = seen.step(), step = play.step(), named = new Set(shown.frame.agents.map(({ id }) => id));
  steps.push(step);
  assert.ok(step.sample.crowd!.travelling > 100, "travelling " + step.sample.crowd!.travelling);
  assert.deepEqual(step.frame.agents.filter(({ id }) => named.has(id)), shown.frame.agents, "nobody named jumps as the crowd comes in");
  // As many as in a day that opens at that minute.
  const whole = createSession(input(8 * 60 + 30 + Math.round(from * late.minutesPerTick!))).step().sample.crowd!;
  const people = (crowd: typeof whole): number => crowd.travelling + Object.values(crowd.at).reduce((sum, count) => sum + count, 0);
  assert.equal(people(step.sample.crowd!), people(whole));
  assert.ok(Math.abs(step.sample.crowd!.travelling / whole.travelling - 1) < .25, `${step.sample.crowd!.travelling} against ${whole.travelling}`);
  assert.deepEqual(prepareSession(project, true, { from }).input, late);
  const again = createSession(late);
  assert.deepEqual(steps.map(() => again.step()), steps);
});

test("the days after a late crowd's first have it from their start, and a session without one is as it was", { timeout: 240_000 }, () => {
  const project = society(8 * 60 + 30), late = prepareSession(project, true, { from: 45 }).input!, plain = prepareSession(project).input!;
  assert.deepEqual(prepareSession(project, true, { from: 0 }).input, plain);
  assert.equal(plain.laterDays, undefined);
  const day = late.settings.passTicks!;
  assert.deepEqual(inputForPass(late, 1, day), inputForPass(plain, 1, day));
  assert.equal(inputForPass(late, 0, day).laterDays, undefined);
  assert.equal(inputForPass(late, 0, day).settings.crowdFrom, 45);
});

test("reset opens the original crowd on tick zero even if the first visit began without it", () => {
  const project = society(8 * 60 + 30);
  const late = prepareSession(project, true, { from: 45 }), whole = prepareSession(project);
  const reset = restartSession(late);
  assert.ok(reset.key === whole.key);
  assert.deepEqual(reset.input, whole.input);
  const first = createSession(reset.input!).step();
  assert.equal(first.frame.tick, 0);
  assert.ok(first.sample.crowd!.travelling > 100);
  assert.equal(late.input!.settings.crowdFrom, 45, "the visit keeps its own start");
}, 120_000);
