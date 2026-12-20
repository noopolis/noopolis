import assert from "node:assert/strict";
import { test } from "vitest";
import type { SimEvent, SimSample } from "./live-types.ts";
import { openTransmissions, transmissionLedger } from "./live-transmissions.ts";
import { compileTransmissions, type Transmission } from "./live-transmission-schedule.ts";

const clock = { startMinute: 18 * 60, minutesPerTick: 1 };
const homes = new Map([["brass", "home-brass"], ["spike", "home-spike"], ["vesta", "home-vesta"]]);
const queue: Transmission[] = [
  { id: "evening-news", channel: "tv", at: "18:03", minutes: 2, text: "At 20:00, clap for the medics.", sender: "City newsroom", issued: 1080 },
  { id: "stairwell", channel: "chat", at: "18:04", building: "home-spike", text: "Meet at 20:00 on the balconies.", sender: "Residents' association" },
];
const compiled = compileTransmissions(queue, homes, clock);
// Brass stays home; Vesta is at the desk while the news airs and home after; Spike walks home and arrives on tick 6.
const where = (tick: number): Record<string, string[]> => ({
  "home-brass": ["brass"], ...(tick >= 6 ? { "home-spike": ["spike"] } : {}), [tick >= 5 ? "home-vesta" : "desk"]: ["vesta"],
});
const sample = (tick: number): SimSample => ({ tick, sim_time: tick * 60, variables: {}, occupancy: where(tick), transit: [] });
const arrival = (tick: number): SimEvent[] => tick === 6 ? [{ kind: "presence.arrived", actor: "spike", payload: { tick: 6, place: "home-spike" } }] : [];

function play(ticks: number[], messages: (tick: number) => unknown[] = () => []) {
  const session = openTransmissions(compiled, clock), out: SimEvent[] = [];
  for (const tick of ticks) out.push(...session.observe(sample(tick), arrival(tick), messages(tick)));
  return { session, out };
}
const every = Array.from({ length: 10 }, (_, i) => i);

test("a TV bulletin reaches only the viewer at home while it airs, never before its due tick", () => {
  const { out } = play(every);
  const tv = out.filter((e) => (e.payload.value as { id: string }).id === "evening-news");
  assert.deepEqual(tv.filter((e) => (e.payload.tick ?? 0) < 3), []);
  assert.deepEqual(tv.map((e) => [e.kind, e.actor, e.payload.tick]), [
    ["transmission.origin", "City newsroom", 3],
    ["transmission.delivered", "brass", 3], ["transmission.received", "brass", 3],
    ["transmission.delivered", "spike", 3], ["transmission.delivered", "vesta", 3],
  ]);
  const origin = tv[0]!.payload.value as Record<string, unknown>;
  assert.deepEqual([origin.issuedMinute, origin.scheduledMinute, origin.minute], [1080, 1083, 1083]);
  assert.deepEqual(tv[2]!.cause_event_ids, ["transmission:evening-news:delivered:brass"]);
});

test("a chat message reaches its building's member on arrival and no one outside the building", () => {
  const chat = play(every).out.filter((e) => (e.payload.value as { id: string }).id === "stairwell");
  assert.deepEqual(chat.map((e) => [e.kind, e.actor, e.payload.tick]), [
    ["transmission.origin", "Residents' association", 4], ["transmission.delivered", "spike", 4], ["transmission.received", "spike", 6],
  ]);
  assert.equal((chat[2]!.payload.value as { place: string }).place, "home-spike");
});

test("steps stay full inside each window and while a phone message waits to be read", () => {
  const session = openTransmissions(compiled, clock);
  assert.deepEqual(session.stops, [2, 3, 4, 5]);
  for (const tick of [0, 1, 2, 3]) session.observe(sample(tick), arrival(tick));
  assert.deepEqual([session.due(1), session.due(2), session.due(8)], [false, true, false]);
  session.observe(sample(4), arrival(4));
  assert.equal(session.due(8), true, "Spike's phone holds the message while Spike walks home");
  session.observe(sample(6), arrival(6));
  assert.equal(session.due(8), false);
});

test("observing a tick again, a reset and a recording replay give the same ledger once", () => {
  const first = play(every), again = play(every);
  assert.deepEqual(first.session.observe(sample(6), arrival(6)), []);
  assert.deepEqual(again.out, first.out);
  assert.equal(new Set(first.out.map((e) => e.event_id)).size, first.out.length);
  assert.deepEqual(first.session.events(), first.out);
  const [tv, chat] = transmissionLedger([...first.out, ...first.out]);
  assert.deepEqual([tv?.issued, tv?.minute, tv?.sent, tv?.audience], [1080, 1083, 1083, ["brass", "spike", "vesta"]]);
  assert.deepEqual([chat?.issued, chat?.delivered, chat?.received], [undefined, [{ person: "spike", minute: 1084 }], [{ person: "spike", minute: 1086, place: "home-spike" }]]);
});

test("a jump that steps fully at the stops matches a tick by tick run", () => {
  const { session } = play([]);
  const stops = session.stops;
  // A coarse jump lands on tick 9 with the arrival event it passed over.
  const jumped = openTransmissions(compiled, clock), out: SimEvent[] = [];
  for (const tick of stops) out.push(...jumped.observe(sample(tick), arrival(tick)));
  out.push(...jumped.observe(sample(9), [...arrival(6)]));
  assert.deepEqual(transmissionLedger(jumped.events()), transmissionLedger(play(every).session.events()));
});

test("onward spread needs a recorded message that quotes the text from someone who received it", () => {
  const said = (tick: number) => tick === 7 ? [{ from: "brass", content: "Heard: At 20:00, clap for the medics." }, { from: "vesta", content: "At 20:00, clap for the medics." }] : [];
  const shared = play(every, said).out.filter((e) => e.kind === "transmission.shared");
  assert.deepEqual(shared.map((e) => [e.actor, e.payload.tick, e.cause_event_ids]), [["brass", 7, ["transmission:evening-news:received:brass"]]]);
});

test("no schedule means no events and no ledger", () => {
  const session = openTransmissions([], clock);
  assert.deepEqual(every.flatMap((tick) => session.observe(sample(tick), arrival(tick))), []);
  assert.deepEqual([session.stops, session.events(), session.due(3)], [[], [], false]);
});
