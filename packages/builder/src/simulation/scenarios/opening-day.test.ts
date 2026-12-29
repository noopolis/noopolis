import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { gridSociety } from "../cities/index.ts";
import { projectFiles } from "../export/index.ts";
import { sessionInput } from "../live/index.ts";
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
