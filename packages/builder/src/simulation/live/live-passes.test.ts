import assert from "node:assert/strict";
import { test } from "vitest";
import type { RoadChange } from "@noopolis/model";
import { MAX_WORLD_TICKS, openPasses, passOpening, passStart, recordedInput, sessionLength, sessionPassTicks } from "./live-passes.ts";
import type { LiveSession, LiveStep, SessionInput } from "./live-types.ts";
import type { CompiledTransmission } from "./live-transmission-schedule.ts";
import { openTransmissions } from "./live-transmissions.ts";

const input: SessionInput = {
  settings: { version: 1, world: "Simfile", ticks: 3, passTicks: 4, startMinute: 0, warnings: [] },
  world: "clock: { seed: town }\n", manifests: {}, seed: undefined, organizationRoot: ".", publicVariables: [], places: {}, minutesPerTick: 1,
};

// A world of `ticks` ticks whose frames show one walker who left at its tick 0 and one bus standing since then.
function fakePass(opened: SessionInput[], roads: RoadChange[][]): (pass: SessionInput) => LiveSession {
  return (pass) => {
    opened.push(pass);
    let tick = 0;
    const at = (to: number): LiveStep => ({
      frame: { tick: to, loop: 0, simTime: to * 60, agents: [{ id: "a", departedAt: 0 }], vehicles: [{ id: "bus", dwellSince: 0 }] },
      sample: { tick: to, sim_time: to * 60, variables: {}, occupancy: {}, transit: [] },
      events: [], actions: [], messages: [], actResults: [], done: to + 1 >= pass.settings.ticks,
    });
    return {
      step: () => at(tick++),
      seekCoarse: (target) => { tick = target; return at(target - 1); },
      supportsCoarseSeek: true, wasmCoreActive: false, warnings: [], organization: null,
      get tick() { return tick; }, get done() { return tick >= pass.settings.ticks; },
      scheduleNavigation: (changes) => { roads.push(changes); return []; },
      act: () => {}, appliedActs: () => [], runRecord: () => [],
    };
  };
}

test("a pass is whole days up to Simfile's bound, or about a day when the tick does not divide one", () => {
  assert.equal(sessionPassTicks(30, 1 / 60), 86400);
  assert.equal(sessionPassTicks(17280, 5 / 60), 17280);
  assert.equal(sessionPassTicks(20000, 5 / 60), 34560);
  assert.equal(sessionPassTicks(30, 1), 1440);
  assert.equal(sessionPassTicks(30, 0.5 / 60), MAX_WORLD_TICKS);
  assert.equal(sessionPassTicks(30, 7 / 60), 12343);
});

test("an open-ended session has no length and records every tick it played, past its first pass", () => {
  assert.equal(sessionLength(input.settings), undefined);
  assert.equal(sessionLength({ ticks: 30 }), 30);
  assert.deepEqual(recordedInput(input, 3).settings, { ...input.settings, ticks: 3 });
  assert.equal(recordedInput(input, 99).settings.ticks, 99);
  const limited = { ...input, settings: { version: 1, world: "Simfile", ticks: 30, startMinute: 0, warnings: [] } };
  assert.equal(recordedInput(limited, 1), limited);
  assert.equal(recordedInput(limited, 12), limited);
  assert.equal(recordedInput(limited, 99), limited);
});

test("passes follow one another on one count, with their own seeds and the roads as they were left", () => {
  const opened: SessionInput[] = [], roads: RoadChange[][] = [];
  const session = openPasses(input, 4, fakePass(opened, roads));
  session.step();
  session.scheduleNavigation([{ tick: 1, section: "s1", closed: true }]);
  const steps = Array.from({ length: 6 }, () => session.step());
  assert.deepEqual(steps.map((step) => step.frame.tick), [1, 2, 3, 4, 5, 6]);
  assert.ok(steps.every((step) => !step.done), "the last step of a pass does not end the session");
  assert.equal(session.done, false);
  assert.equal(session.tick, 7);
  const sixth = steps.at(-1)!;
  assert.equal(sixth.frame.simTime, 360);
  assert.equal(sixth.sample.sim_time, 360);
  assert.equal(sixth.frame.agents[0]?.departedAt, 4, "a departure is on the session's count");
  assert.equal(sixth.frame.vehicles?.[0]?.dwellSince, 4);
  assert.deepEqual(opened.map((pass) => [pass.seed, pass.settings.ticks]), [[undefined, 4], ["town#1", 4]]);
  assert.deepEqual(roads, [[{ tick: 1, section: "s1", closed: true }], [{ tick: 0, section: "s1", closed: true }]]);
  // A seek stops at the end of its pass and carries on in the next.
  assert.equal(session.seekCoarse!(20).frame.tick, 7);
  assert.equal(session.seekCoarse!(10).frame.tick, 9);
  assert.equal(opened.length, 3);
});

test("a session opened at a later tick starts that pass on the session's count, with its seed and the roads", () => {
  const opened: SessionInput[] = [], roads: RoadChange[][] = [];
  const session = openPasses(input, 4, fakePass(opened, roads), 9);
  session.scheduleNavigation([{ tick: 2, section: "s1", closed: true }]);
  assert.equal(session.tick, 8);
  assert.equal(session.step().frame.tick, 8);
  assert.deepEqual(opened.map((pass) => pass.seed), ["town#2"]);
  assert.deepEqual(roads, [[{ tick: 0, section: "s1", closed: true }]]);
  assert.equal(passStart(9, input.settings), 8);
  assert.equal(passStart(9, {}), 0);
});

test("each day's world plays only the bulletins due that day, and the ledger keeps every earlier day's on the session's count", () => {
  const item = (id: string, tick: number): CompiledTransmission => ({ id, channel: "tv", text: id, sender: "City TV", minute: tick, tick, tickMinute: tick,
    until: tick + 1, audience: [{ person: "ada", home: "home-a" }] });
  const daily = (pass: SessionInput): LiveSession => {
    const tx = openTransmissions(pass.settings.transmissions ?? [], { minutesPerTick: 1 });
    let tick = 0;
    const at = (to: number): LiveStep => {
      const sample = { tick: to, sim_time: to * 60, variables: {}, occupancy: { "home-a": ["ada"] }, transit: [] };
      const events = tx.observe(sample, []);
      return { frame: { tick: to, loop: 0, agents: [], ...(tx.active() && { transmissions: tx.events() }) }, sample, events, actions: [], messages: [], actResults: [],
        done: to + 1 >= pass.settings.ticks };
    };
    return { step: () => at(tick++), supportsCoarseSeek: false, wasmCoreActive: false, warnings: [], organization: null,
      get tick() { return tick; }, get done() { return tick >= pass.settings.ticks; },
      scheduleNavigation: () => [], act: () => {}, appliedActs: () => [], runRecord: () => [], transmit: (list) => tx.schedule(list, tick - 1) };
  };
  const session = openPasses({ ...input, settings: { ...input.settings, transmissions: [item("first", 1), item("second", 5)] } }, 4, daily);
  let last: LiveStep | undefined;
  for (let i = 0; i < 6; i++) last = session.step(0);
  // On the second day (tick 5) a third bulletin is scheduled for tick 7; the first never airs again.
  assert.deepEqual(session.transmit?.([item("first", 1), item("second", 5), item("third", 7)]), []);
  for (let i = 6; i < 8; i++) last = session.step(0);
  const origins = (last?.frame.transmissions ?? []).filter((e) => e.kind === "transmission.origin");
  assert.deepEqual(origins.map((e) => [(e.payload.value as { id: string }).id, e.payload.tick, (e.payload.value as { minute: number }).minute]),
    [["first", 1, 1], ["second", 5, 5], ["third", 7, 7]]);
  assert.equal(new Set(last?.frame.transmissions?.map((e) => e.event_id)).size, last?.frame.transmissions?.length);
});

// Days of 4 one-minute ticks. Ada is home from the start; Bob gets home on tick 5, the next day; Cleo's phone is never
// at a place; Dan reaches a place on tick 6. Each day's world opens its bulletins with what earlier days wrote.
const homesAt = (tick: number): Record<string, string[]> => ({ "home-a": ["ada", ...(tick >= 5 ? ["bob"] : [])], ...(tick >= 6 ? { cafe: ["dan"] } : {}) });
const night: CompiledTransmission[] = [
  { id: "late-news", channel: "tv", text: "late", sender: "City TV", minute: 3, tick: 3, tickMinute: 3, until: 6,
    audience: [{ person: "ada", home: "home-a" }, { person: "bob", home: "home-a" }] },
  { id: "late-chat", channel: "chat", text: "chat", sender: "Board", minute: 3, tick: 3, tickMinute: 3, until: 4, expires: 7,
    audience: [{ person: "cleo", home: "home-c" }, { person: "dan", home: "home-c" }] },
];
const nightly = (bases: number[]) => (pass: SessionInput): LiveSession => {
  const base = Number(pass.seed?.split("#")[1] ?? 0) * 4;
  bases.push(base);
  const tx = openTransmissions(pass.settings.transmissions ?? [], { minutesPerTick: 1 }, ["home-crowd"], pass.transmissionsBefore);
  let tick = 0;
  const at = (to: number): LiveStep => {
    const sample = { tick: to, sim_time: to * 60, variables: {}, occupancy: homesAt(base + to), transit: [] };
    const events = tx.observe(sample, []);
    return { frame: { tick: to, loop: 0, agents: [], ...(tx.active() && { transmissions: tx.events() }) }, sample, events, actions: [], messages: [], actResults: [],
      done: to + 1 >= pass.settings.ticks };
  };
  return { step: () => at(tick++), supportsCoarseSeek: false, wasmCoreActive: false, warnings: [], organization: null,
    get tick() { return tick; }, get done() { return tick >= pass.settings.ticks; },
    scheduleNavigation: () => [], act: () => {}, appliedActs: () => [], runRecord: () => [], transmit: (list) => tx.schedule(list, tick - 1) };
};
const nightInput = { ...input, settings: { ...input.settings, transmissions: night } };
function playNight(from = 0, until = 12, at = nightInput): { ledger: [string, number][]; emitted: string[]; opened: number[] } {
  const opened: number[] = [], session = openPasses(at, 4, nightly(opened), from), emitted: string[] = [];
  let last: LiveStep | undefined;
  while (session.tick < until) { last = session.step(0); emitted.push(...last.events.map((e) => e.event_id ?? "")); }
  return { ledger: (last?.frame.transmissions ?? []).map((e) => [e.event_id ?? "", e.payload.tick ?? -1]), emitted, opened };
}

test("a bulletin airing over midnight keeps its window, and an unread chat waits into the next day until seen or expired", () => {
  const { ledger, emitted } = playNight();
  assert.deepEqual(ledger, [
    ["transmission:late-news:origin", 3], ["transmission:late-news:crowd:home-crowd", 3], ["transmission:late-news:delivered:ada", 3],
    ["transmission:late-news:received:ada", 3], ["transmission:late-news:delivered:bob", 3], ["transmission:late-chat:origin", 3],
    ["transmission:late-chat:delivered:cleo", 3], ["transmission:late-chat:delivered:dan", 3],
    // The next day's world: Bob gets home while it still airs, Dan is seen at the cafe, Cleo's message expires unread.
    ["transmission:late-news:received:bob", 5], ["transmission:late-chat:received:dan", 6], ["transmission:late-chat:expired:cleo", 7],
  ]);
  // Nothing is issued, delivered or seen twice, in the ledger or in the frames' events.
  assert.equal(new Set(emitted).size, emitted.length);
  assert.equal(emitted.length, ledger.length);
});

test("a jump, a reset and a session opened on the next day all play the midnight carry as one run from the start", () => {
  const through = playNight();
  assert.deepEqual(playNight().ledger, through.ledger);
  // The next day's world needs the night before, so a session asked for tick 5 opens on the day that holds it.
  assert.equal(passOpening(nightInput, 5), 0);
  assert.equal(passOpening(nightInput, 9), 8);
  assert.equal(passOpening(input, 5), 4);
  const jumped = playNight(5);
  assert.deepEqual(jumped.opened, [0, 4, 8]);
  assert.deepEqual(jumped.ledger, through.ledger);
});

test("a chat whose 24 hours end exactly as a day's world opens expires once there, and never takes a later receipt", () => {
  // Cleo's phone is never at a place: due on tick 3, it expires on tick 8, the first tick of the third day's world.
  const edge = { ...nightInput, settings: { ...nightInput.settings, transmissions: [{ ...night[1]!, id: "edge", expires: 8, audience: [{ person: "cleo", home: "home-c" }] }] } };
  const through = playNight(0, 12, edge);
  assert.deepEqual(through.ledger, [["transmission:edge:origin", 3], ["transmission:edge:delivered:cleo", 3], ["transmission:edge:expired:cleo", 8]]);
  assert.equal(new Set(through.emitted).size, through.emitted.length);
  // A session opened on that day plays the day the chat was sent first, so a jump, a reset and a reload agree.
  assert.equal(passOpening(edge, 8), 0);
  assert.equal(passOpening(edge, 12), 12);
  assert.deepEqual(playNight(9, 16, edge).ledger, through.ledger);
  assert.deepEqual(playNight(0, 16, edge).ledger, through.ledger);
});
