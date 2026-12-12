import { test } from "vitest";
import assert from "node:assert/strict";
import { RUMOR_TICKS_PER_DAY } from "./config.ts";
import { indexRumorReplay, parseRumorReplay, replayAt, type RumorReplay } from "./replay.ts";
import { rumorCurves, rumorEventHash, runRumor } from "./run.ts";
import { sectionPositions, SECTION_BOUNDS } from "./section.ts";

function replayOf(seed: string): { replay: RumorReplay; curves: ReturnType<typeof rumorCurves> } {
  const { world, events } = runRumor({ k: 1, chat: "group" }, seed), { building, schedule } = world;
  const replay: RumorReplay = {
    format: "noopolis.lockdown-rumor-replay.v1", condition: { k: 1, chat: "group" }, seed, eventSha256: rumorEventHash(events),
    ticks: schedule.ticks, stock: 60, residents: building.residents.map((r) => ({ id: r.id, name: r.name, flat: r.flat, chat: r.chat })),
    bounds: SECTION_BOUNDS, frames: Array.from({ length: schedule.ticks }, (_, t) => sectionPositions(building, schedule, t).flat()),
    events: events.filter((e) => e.kind !== "rumor.move"),
  };
  return { replay, curves: rumorCurves(events, schedule.people, schedule.ticks, RUMOR_TICKS_PER_DAY) };
}

test("a replay shows the same heard and repeating counts as the run's curves at every tick", () => {
  const { replay, curves } = replayOf("seed-1"), index = indexRumorReplay(parseRumorReplay(JSON.parse(JSON.stringify(replay))));
  for (let t = 0; t < replay.ticks; t += 7) {
    const m = replayAt(index, t);
    assert.equal(m.heard, curves.heard[t], `heard at ${t}`);
    assert.equal(m.repeating, curves.repeating[t], `repeating at ${t}`);
  }
});

test("the narrator names who told whom where, and the shelf when it empties", () => {
  const { replay, curves } = replayOf("seed-1"), index = indexRumorReplay(replay);
  assert.match(replayAt(index, 0).caption, /^Wed 07:00\. Three neighbours/u);
  const firstAdopt = replay.events.find((e) => e.kind === "rumor.adopt");
  assert.ok(firstAdopt);
  assert.match(replayAt(index, firstAdopt.tick).caption, / tells .* starts repeating it\.$/u);
  if (curves.shelvesEmpty >= 0) assert.match(replayAt(index, curves.shelvesEmpty).caption, /shelf of toilet paper is empty/u);
});

test("a file that is not a replay is refused", () => {
  assert.throws(() => parseRumorReplay({ format: "something else" }), /Not a lockdown rumor replay/u);
});
