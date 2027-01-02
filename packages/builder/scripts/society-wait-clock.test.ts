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
  const ask = (compact: boolean | { anchorEvery: number; structured: boolean } = true) => {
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
  expect(ask()).toContain("wait until 00:01 tomorrow.");
  advance(midnight + 59);
  expect(ask()).toContain("wait until 00:01.");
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

// Seconds to the requested time and intervening turn offsets in the six
// observed windows that reached a later prompt before the next named wait.
// Replay only the turn schedule. Content and actor are held constant.
it.each([
  { span: 471, turns: [12, 418, 455] }, { span: 84, turns: [] }, { span: 149, turns: [] },
  { span: 95, turns: [30, 42, 57, 61, 67] }, { span: 103, turns: [51] }, { span: 68, turns: [1, 53] },
])("retains the opportunity to reconsider after a $span second wait", async ({ span, turns }) => {
  const replay = async (offsets: readonly number[]) => {
    const { world, choose, advance, selected, wakes, autonomy } = scenario();
    const start = 3600 - span;
    advance(start);
    await choose("wait", { for: "09:00" });
    for (const offset of offsets) {
      const tick = start + offset;
      advance(tick);
      world.of("nico").heard.push({ line: "q" + tick, text: "All good?", who: "Guest", speaker: null, called: true,
        band: "clear", minute: Math.floor(tick / 60) + 480, place: "shop", read: true, startedSec: tick - 2, untilSec: tick - 1 });
      autonomy.wake("nico", "called?", tick);
      expect(selected()).toBe(true);
      autonomy.recordTurn("nico", tick, [{ agent: "nico", kind: "say", minute: world.minute(), tick, time: "", text: "Sure." }]);
    }
    advance(3599);
    expect(wakes.some(w => w === "nico:it is 09:00")).toBe(false);
    for (let delay = 0; delay < 30; delay++) {
      advance(3600 + delay);
      if (selected()) {
        expect(wakes.filter(w => w === "nico:it is 09:00")).toHaveLength(1);
        return delay;
      }
    }
    throw Error("No opportunity to reconsider on time");
  };
  expect(await replay(turns)).toBe(await replay([]));
});

// All 32 explicit durations in the first 41 recordings, independent of
// whatever else ended or changed in the original. Never prescribe the next act.
const durations = [
  1800, 1800, 900, 900, 60, 40, 20, 900, 900, 153, 15, 126, 102, 91, 17, 28,
  600, 900, 900, 1200, 1200, 1500, 1800, 1800, 900, 120, 300, 60, 1500, 600, 60, 300,
];
it.each(durations.map((seconds, i) => ({ seconds, start: 7 + i })))(
  "honors $seconds seconds from $start instead of a generic return", async ({ seconds, start }) => {
    const { advance, choose, wakes, selected, ask, world } = scenario();
    advance(start);
    ask();
    await choose("wait", { for: seconds % 60 ? seconds + "s" : (seconds / 60) + " min" });
    if (seconds > 360) {
      advance(start + 360);
      expect(selected()).toBe(false);
    }
    advance(start + seconds - 1);
    expect(selected()).toBe(false);
    advance(start + seconds);
    expect(selected()).toBe(true);
    expect(ask()).toContain("Earlier you chose to wait for " + seconds + "s. Time is up.");
    expect(ask()).not.toContain("Time is up.");
    expect(wakes.filter(w => w === "nico:chosen wait elapsed")).toHaveLength(1);
    const t = buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: 1, durationSec: start + seconds + 1 });
    expect(auditBehavior(t).review.waitClocks.durations).toMatchObject([{ seconds, atDue: "shown", afterSec: 0 }]);
    expect(t.speech).toHaveLength(0);
  });

it("allows interruption, retains the remaining seconds and defers a busy turn", async () => {
  const { advance, choose, selected, ask, world, autonomy } = scenario();
  advance(7);
  ask();
  await choose("wait", { for: "1 minute" });
  autonomy.wake("nico", "called?", 7);
  advance(19);
  expect(selected()).toBe(true);
  expect(ask()).toContain("Earlier you chose to wait for 60s. 48s left.");
  await choose("say", { text: "Coming." });
  advance(66);
  expect(selected()).toBe(false);
  advance(67);
  expect(autonomy.selectWakes(67, new Set(["nico"])).some(a => a.id === "nico")).toBe(false);
  advance(68);
  expect(selected()).toBe(true);
  expect(ask()).toContain("Time is up.");
  const t = buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: 1, durationSec: 70 });
  expect(auditBehavior(t).review.waitClocks.durations).toMatchObject([{ early: 1, shownEarly: 1, afterSec: 1, atDue: "shown" }]);
});

it("can reach the duration while working and never wakes a sleeping person for it", async () => {
  const { world, choose, advance, selected, ask, where, autonomy, wakes } = scenario();
  advance(5);
  autonomy.startTask("nico", "rest", 35, 5);
  await choose("wait", { for: "10s" });
  advance(15);
  expect(selected()).toBe(true);
  expect(ask()).toContain("Time is up.");
  expect(world.activeTasks.has("nico")).toBe(true);
  await choose("wait", { for: "20s" });
  where["nico"] = { place: "shop", moving: false, sleeping: true };
  advance(25);
  advance(35);
  expect(world.of("nico").clockWait).toBeUndefined();
  expect(wakes.filter(w => w === "nico:chosen wait elapsed")).toHaveLength(1);
});

it("keeps elapsed time across midnight and clears a superseded request", async () => {
  const { choose, advance, ask, wakes } = scenario();
  const midnight = 16 * 3600;
  advance(midnight - 3);
  await choose("wait", { for: "5 seconds" });
  advance(midnight + 1);
  expect(ask()).toContain("1s left.");
  advance(midnight + 2);
  expect(ask()).toContain("Time is up.");
  await choose("wait", { for: "20 seconds" });
  await choose("wait", { for: "Someone at the door" });
  advance(midnight + 30);
  expect(ask()).not.toContain("Time is up.");
  expect(wakes.filter(w => w === "nico:chosen wait elapsed")).toHaveLength(1);
});

it.each([1, 5, 15, 60])("coalesces a task ending and a relative reminder on a %is clock", async step => {
  const { choose, advance, selected, ask, world, autonomy, wakes } = scenario();
  advance(120);
  autonomy.startTask("nico", "rest", 61, 120);
  await choose("wait", { for: "61s" });
  for (let elapsed = step; elapsed < 61; elapsed += step) {
    advance(120 + elapsed);
    expect(selected()).toBe(false);
  }
  const due = 120 + Math.ceil(61 / step) * step;
  advance(due);
  expect(selected()).toBe(true);
  expect(ask()).toContain("Earlier you chose to wait for 61s. Time is up.");
  expect(world.activeTasks.has("nico")).toBe(false);
  await choose("wait", {});
  advance(due + step);
  expect(selected()).toBe(false);
  expect(wakes.filter(w => w === "nico:chosen wait elapsed")).toHaveLength(1);
});

it("cancels a pending elapsed wait on clock reset", async () => {
  const { choose, advance, selected, ask, world, wakes } = scenario();
  advance(20);
  await choose("wait", { for: "8 seconds" });
  selected();
  advance(0);
  selected();
  advance(28);
  expect(ask()).not.toContain("Time is up.");
  expect(wakes).not.toContain("nico:chosen wait elapsed");
  expect(world.of("nico").clockWait).toBeUndefined();
});

it("keeps a fifteen-minute wait after a short reply without scheduling a much earlier routine decision", async () => {
  const { choose, advance, selected, ask, autonomy } = scenario();
  await choose("wait", { for: "15 min" });
  advance(10);
  autonomy.wake("nico", "called?", 10);
  advance(20);
  expect(selected()).toBe(true);
  expect(ask()).toContain("880s left");
  await choose("say", { text: "Sure." });
  for (const time of [400, 700, 899]) {
    advance(time);
    expect(selected(), "routine decision at " + time).toBe(false);
  }
  advance(900);
  expect(selected()).toBe(true);
  expect(ask()).toContain("Time is up.");
});

it.each(["60 seconds", "08:01"])("consumes a %s reminder that came due while preparing a different decision", async goal => {
  const { choose, advance, selected, ask, autonomy } = scenario();
  await choose("wait", { for: goal });
  advance(50);
  autonomy.wake("nico", "called?", 50);
  advance(59);
  expect(selected()).toBe(true);
  // In live playback the world can move before this chosen turn is rendered.
  advance(61);
  expect(ask()).toContain(goal.includes(":") ? "wait until 08:01." : "Time is up.");
  await choose("wait", { for: "1 min" });
  advance(62);
  expect(selected()).toBe(false);
  advance(90);
  expect(selected()).toBe(false);
  advance(121);
  expect(selected()).toBe(true);
  expect(ask()).toContain("Time is up.");
});

it("keeps the cue when a deadline passes after the previous decision prompt was shown", async () => {
  const { choose, advance, selected, ask, autonomy } = scenario();
  await choose("wait", { for: "60 seconds" });
  advance(50);
  autonomy.wake("nico", "called?", 50);
  advance(59);
  expect(selected()).toBe(true);
  expect(ask()).toContain("1s left.");
  advance(61);
  await choose("say", { text: "Sure." });
  advance(62);
  expect(selected()).toBe(true);
  expect(ask()).toContain("Time is up.");
});

it("preserves a new sensory cue queued alongside an already-rendered reminder", async () => {
  const { choose, advance, selected, ask, autonomy } = scenario();
  await choose("wait", { for: "1 min" });
  advance(50);
  autonomy.wake("nico", "called?", 50);
  advance(59);
  expect(selected()).toBe(true);
  advance(61);
  autonomy.wake("nico", "a message", 61);
  expect(ask()).toContain("Time is up.");
  await choose("wait", { for: "10 min" });
  advance(62);
  expect(selected()).toBe(false);
  advance(91);
  expect(selected()).toBe(true);
  expect(ask()).toContain("570s left.");
});

it.each([true, false, { anchorEvery: 4, structured: true }])("clarifies a next-day clock in the result and next decision (%j)", async mode => {
  const { choose, advance, ask, world } = scenario();
  ask(mode);
  await choose("wait", { for: "7:50" });
  expect(world.record.find(e => e.kind === "verb")?.result).toBe("You wait until 7:50 tomorrow.");
  advance(30);
  const prompt = ask(mode);
  expect(prompt.endsWith("Earlier you chose to wait until 07:50 tomorrow.")).toBe(true);
  if (typeof mode === "object") expect(prompt).toContain("Now at ");
  const record = buildBehaviorTrace({ worldEvents: world.record, simSecondsPerTick: 1, durationSec: 90 });
  expect(auditBehavior(record).review.waitClocks.rows[0]).toMatchObject({ nextDay: true,
    early: 1, shownEarly: 1, markedTomorrow: 1, conflicts: 0, status: "cutoff-before-due" });
  await choose("wait", { for: "08:04" });
  advance(45);
  expect(ask(mode)).not.toContain("tomorrow");
});
