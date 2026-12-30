import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, wakeParts } from "@noopolis/model";
import { setup, mind } from "./society-autonomy-fixture.ts";
import { verbTools } from "./society-verbs.ts";
import { logWake } from "./society-turn-evidence.ts";

function scenario() {
  const { world, clock, autonomy, agents, view, wakes, where } = setup();
  const spec = agents.find(a => a.id === "nico");
  if (!spec) throw Error("Missing agent");
  const tools = verbTools({ mind, world, networks: [], transport: { roomMessages: async () => ({ messages: [] }), send: async () => {} },
    phoneRoom: () => "", goPlace() {}, board() {}, leave() {}, acted() {}, said() {}, wake: world.wake }, spec.id);
  const choose = async (name: string, params: object) => {
    const before = world.record.length;
    const tool = tools.find(t => t.name === name);
    if (!tool) throw Error("Missing verb");
    await tool.execute("call", params);
    autonomy.recordTurn(spec.id, view.tick ?? 0, world.record.slice(before), world.of(spec.id).waitingFor);
  };
  const advance = (sec: number) => {
    const absolute = 480 + Math.floor(sec / 60);
    clock.minute = absolute % 1440;
    clock.time = String(Math.floor(clock.minute / 60)).padStart(2, "0") + ":" + String(clock.minute % 60).padStart(2, "0");
    clock.day = Math.floor(absolute / 1440);
    view.simTimeSec = sec;
    view.tick = sec;
    world.clock(sec);
    world.settle(new Map([...world.state].map(([id, a]) => [id, a.place])));
  };
  const ask = (compact = true) => {
    const parts = wakeParts(world.wakeInput(spec.id, { reach: [], posts: [], messages: 0 }));
    const text = autonomy.formatDeltaWake(spec, parts, "", compact);
    logWake(world, spec.id, view.tick ?? 0, text, [], view);
    return text;
  };
  const selected = () => autonomy.selectWakes(view.tick ?? 0, new Set()).includes(spec);
  advance(0);
  return { world, choose, advance, ask, selected, wakes, where, autonomy };
}

it.each([true, false])("keeps the clock through a conversation without forcing any action, compact %s", async compact => {
  const { world, choose, advance, ask, selected, wakes, autonomy } = scenario();
  ask(compact);
  await choose("wait", { for: "8:01" });
  advance(10);
  autonomy.wake("nico", "called?", 10);
  advance(20);
  expect(selected()).toBe(true);
  const first = ask(compact);
  await choose("say", { text: "One moment." });
  advance(59);
  expect(wakes.some(w => w.startsWith("nico:it is"))).toBe(false);
  advance(60);
  advance(61);
  expect(wakes.filter(w => w.startsWith("nico:it is"))).toEqual(["nico:it is 08:01"]);
  advance(78);
  expect(selected()).toBe(true);
  const due = ask(compact);
  expect(first).toContain("Earlier you chose to wait until 08:01.");
  expect(due).toContain("Earlier you chose to wait until 08:01.");
  expect(ask(compact)).not.toContain("chose to wait");
  const t = buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: 1, durationSec: 90 });
  expect(auditBehavior(t).review.waitClocks.rows).toMatchObject([{ shownEarly: 1, atDue: "shown", afterSec: 18 }]);
  expect(t.speech.map(s => s.text)).toEqual(["One moment."]);
});

it("keeps the time through an ordinary pause, replaces a revised time and honors an event instead", async () => {
  const { choose, advance, wakes, ask } = scenario();
  await choose("wait", { for: "08:01" });
  await choose("wait", {});
  expect(ask()).toContain("wait until 08:01.");
  await choose("wait", { for: "08:02" });
  advance(61);
  expect(wakes.some(w => w.startsWith("nico:it is"))).toBe(false);
  expect(ask()).toContain("wait until 08:02.");
  await choose("wait", { for: "the delivery" });
  advance(121);
  expect(wakes.some(w => w.startsWith("nico:it is"))).toBe(false);
  expect(ask()).not.toContain("chose to wait");
});

it("waits across midnight, allows a busy room to defer the reminder and delivers only once", async () => {
  const { advance, choose, selected, wakes, ask, autonomy } = scenario();
  const midnight = 16 * 3600;
  advance(midnight - 30);
  await choose("wait", { for: "00:01" });
  advance(midnight - 1);
  advance(midnight + 59);
  expect(wakes.some(w => w.startsWith("nico:it is"))).toBe(false);
  advance(midnight + 60);
  advance(midnight + 85);
  expect(autonomy.selectWakes(midnight + 85, new Set(["nico"])).some(a => a.id === "nico")).toBe(false);
  advance(midnight + 88);
  expect(selected()).toBe(true);
  expect(ask()).toContain("wait until 00:01.");
  advance(midnight + 90);
  expect(ask()).not.toContain("chose to wait");
  expect(wakes.filter(w => w.startsWith("nico:it is"))).toEqual(["nico:it is 00:01"]);
});

it("drops the reminder during sleep or a rewind, and never treats invalid clock text as a deadline", async () => {
  const { where, choose, advance, wakes, ask, selected } = scenario();
  await choose("wait", { for: "8:60" });
  expect(ask()).not.toContain("chose to wait");
  await choose("wait", { for: "08:01" });
  where["nico"] = { place: "shop", moving: false, sleeping: true };
  advance(30);
  where["nico"] = { place: "shop", moving: false, sleeping: false };
  advance(65);
  expect(ask()).not.toContain("chose to wait");
  await choose("wait", { for: "08:02" });
  selected();
  advance(1);
  selected();
  advance(130);
  expect(ask()).not.toContain("chose to wait");
  expect(wakes.some(w => w.startsWith("nico:it is"))).toBe(false);
});
