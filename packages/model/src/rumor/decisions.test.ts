import assert from "node:assert/strict";
import { test } from "vitest";
import { parseRumorConfig } from "./config.ts";
import { parseRumorAction, rumorHash, type RumorDecision, type RumorRecording } from "./decisions.ts";
import { buildRumorProvider, rumorAddressId } from "./provider.ts";
import { rumorEventHash, runRumor, type TickedRumorEvent } from "./run.ts";
import { RumorWorld } from "./world.ts";

const config = parseRumorConfig({ k: "recorded", chat: "group" }), seed = "seed-1";

function fixture(): RumorRecording {
  const world = new RumorWorld(config, seed), decisions: RumorDecision[] = [];
  while (world.now < world.ticks) {
    const group = world.preview().map((o) => ({
      who: o.who, tick: o.tick, observationHash: rumorHash(o), promptHash: rumorHash([o]),
      believe: true, repeat: o.phase === "plant" || (o.phase === "eligible" && o.distinct >= 2), line: "Che, ¿será cierto?",
    }));
    decisions.push(...group);
    world.step(group);
  }
  return { seed, configHash: rumorHash(config), decisions };
}

test("group seed-1 still matches both archived mechanical ledgers", () => {
  for (const [k, hash] of [
    [1, "dd12bde1c876b6ddd8ba5fe6ac050156d1fbeccaabd40093b44070cdb25d6327"],
    [2, "7c7f6c525d80b88b8ab7a4677af0863ac74d057632cd59aa47498fa59a517b88"],
  ] as const) assert.equal(rumorEventHash(runRumor({ k, chat: "group" }, seed).events), hash);
});

test("one answer per listener per tick, independent belief, fixed contacts and no repeat restart", () => {
  const tape = fixture(), direct = runRumor(config, seed, tape), mechanical = runRumor({ k: 2, chat: "group" }, seed);
  assert.deepEqual(direct.world.schedule, mechanical.world.schedule);
  const responses = direct.events.filter((e) => e.payload["promptHash"]);
  assert.equal(responses.length, tape.decisions.length);
  assert.equal(new Set(responses.map((e) => [e.tick, e.target].join("/"))).size, responses.length);
  assert.ok(responses.some((e) => e.payload["believe"] && !e.payload["adopts"] && !e.payload["repeat"]));
  // The threshold can be crossed mid-bundle. A recorded reply follows the last simultaneous delivery.
  for (const adoption of [true, false]) {
    const trace = (events: TickedRumorEvent[]): string[][] => events.filter((e) => (e.kind === "rumor.adopt") === adoption)
      .map((e) => [String(e.tick), e.kind, e.source, e.target]);
    assert.deepEqual(trace(direct.events), trace(mechanical.events));
  }
  assert.throws(() => parseRumorAction({ believe: true, repeat: true, line: "Che." }, "stopped"), /fixed/u);
});

test("provider resume uses the same recording and preserves every event hash", () => {
  const tape = fixture(), events: TickedRumorEvent[] = [];
  let p = buildRumorProvider(tape);
  p.initialize({ config, seed });
  for (let tick = 0; tick < 864; tick++) {
    if (tick === 72) {
      const snapshot = JSON.parse(JSON.stringify(p.snapshot()));
      p = buildRumorProvider(tape);
      p.restore(snapshot);
    }
    for (const e of p.step({ tick }).events) {
      events.push({ tick, kind: e.kind, source: rumorAddressId(e.source), target: rumorAddressId(e.target),
        payload: e.payload } as TickedRumorEvent);
    }
  }
  assert.equal(rumorEventHash(events), rumorEventHash(runRumor(config, seed, tape).events));
});

test("replay refuses missing, extra, malformed, shifted and cross-run inputs", () => {
  const tape = fixture(), [first, ...rest] = tape.decisions;
  assert.ok(first);
  assert.throws(() => runRumor(config, seed), /recording/u);
  assert.throws(() => runRumor(config, "seed-2", tape), /recording/u);
  assert.throws(() => runRumor({ ...config, chat: "off" }, seed, tape), /recording/u);
  for (const decisions of [rest, [first, first, ...rest], [{ ...first, line: "" }, ...rest],
    [{ ...first, observationHash: "wrong" }, ...rest], [{ ...first, tick: 864 }, ...rest]]) {
    assert.throws(() => runRumor(config, seed, { ...tape, decisions }), /decision|action/iu);
  }
});
