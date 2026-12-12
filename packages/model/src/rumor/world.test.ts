import { test } from "vitest";
import assert from "node:assert/strict";
import { raggioBuilding, RUMOR_PLANT } from "./building.ts";
import { parseRumorConfig, RUMOR_TICKS_PER_DAY } from "./config.ts";
import { rumorCurves, rumorEventHash, runRumor } from "./run.ts";
import { RumorWorld } from "./world.ts";

test("the building holds 68 residents in 37 flats, Mara and Julián in 3° A on stair A", () => {
  const b = raggioBuilding();
  assert.equal(b.residents.length, 68);
  assert.equal(b.flats.length, 37);
  assert.deepEqual(b.residents.filter((r) => r.flat === "3A").map((r) => [r.name, r.core]), [["Mara", "a"], ["Julián", "a"]]);
  assert.equal(new Set(b.residents.map((r) => r.id)).size, 68);
  assert.equal(b.flats.filter((f) => f.members.some((m) => b.residents[m]?.chat)).length, 25);
  for (const id of RUMOR_PLANT) assert.equal(b.residents.find((r) => r.id === id)?.core, "a");
});

test("the same seed gives the same events, another seed does not", () => {
  const a = runRumor({ k: 1, chat: "group" }, "seed-1"), b = runRumor({ k: 1, chat: "group" }, "seed-1");
  assert.equal(rumorEventHash(a.events), rumorEventHash(b.events));
  assert.notEqual(rumorEventHash(a.events), rumorEventHash(runRumor({ k: 1, chat: "group" }, "seed-2").events));
});

test("someone adopts only once k distinct people told them within the window", () => {
  for (const k of [1, 2] as const) {
    const { events } = runRumor({ k, chat: "group" }, "seed-3");
    const told = new Map<string, Map<string, number>>();
    for (const e of events) {
      if (e.kind === "rumor.exposure") {
        const own = told.get(e.target) ?? new Map<string, number>();
        own.set(e.source, e.tick);
        told.set(e.target, own);
      }
      if (e.kind !== "rumor.adopt") continue;
      const distinct = [...(told.get(e.target)?.values() ?? [])].filter((at) => e.tick - at < RUMOR_TICKS_PER_DAY).length;
      assert.ok(distinct >= k, `${e.target} adopted at ${e.tick} with ${distinct} sources`);
    }
  }
});

test("a single plant can never spread a k = 2 rumor", () => {
  const { events } = runRumor({ k: 2, chat: "group", plant: ["4a-1"] }, "seed-1");
  assert.equal(events.filter((e) => e.kind === "rumor.adopt").length, 0);
});

test("with the chat off nobody hears it in the chat, and forwards go only to another stair", () => {
  const off = runRumor({ k: 1, chat: "off" }, "seed-4").events;
  assert.equal(off.filter((e) => e.kind === "rumor.exposure" && e.payload["channel"] === "chat").length, 0);
  const { world, events } = runRumor({ k: 1, chat: "forwards" }, "seed-4");
  const core = (id: string): string | undefined => world.building.residents.find((r) => r.id === id)?.core;
  const forwards = events.filter((e) => e.kind === "rumor.chat-post");
  assert.ok(forwards.length > 0);
  for (const e of forwards) assert.notEqual(core(e.source), core(e.target));
});

test("a run restored from a snapshot continues exactly", () => {
  const config = parseRumorConfig({ k: 2, chat: "forwards" }), whole = new RumorWorld(config, "seed-5");
  const half = new RumorWorld(config, "seed-5"), tail: string[] = [], rest: string[] = [];
  for (let t = 0; t < 400; t++) { whole.step(); half.step(); }
  const resumed = new RumorWorld(config, "seed-5");
  resumed.restore(JSON.parse(JSON.stringify(half.snapshot())));
  while (whole.now < whole.ticks) tail.push(JSON.stringify(whole.step()));
  while (resumed.now < resumed.ticks) rest.push(JSON.stringify(resumed.step()));
  assert.deepEqual(rest, tail);
});

test("the curves count heard and repeating residents, and the shelf only empties once", () => {
  const { world, events } = runRumor({ k: 1, chat: "group" }, "seed-1");
  const c = rumorCurves(events, world.schedule.people, world.ticks, RUMOR_TICKS_PER_DAY);
  assert.equal(c.heard[0], 3);
  assert.equal(c.repeating[0], 3);
  for (let t = 1; t < world.ticks; t++) assert.ok((c.heard[t] ?? 0) >= (c.heard[t - 1] ?? 0));
  assert.ok(events.filter((e) => e.kind === "rumor.shelves-empty").length <= 1);
});
