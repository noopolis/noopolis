import assert from "node:assert/strict";
import { test } from "vitest";
import type { SimEvent, SimSample } from "./live-types.ts";
import { backedShare, openTransmissions, transmissionLedger } from "./live-transmissions.ts";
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
  assert.deepEqual(session.stops, [2, 3, 4, 5, 1444]);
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
  assert.deepEqual([chat?.issued, chat?.delivered, chat?.received], [undefined, [{ person: "spike", minute: 1084, place: "phone" }], [{ person: "spike", minute: 1086, place: "home-spike" }]]);
});

test("a jump that steps fully at the stops matches a tick by tick run", () => {
  const { session } = play([]);
  const stops = session.stops;
  // A coarse jump lands on tick 9 with the arrival event it passed over.
  const jumped = openTransmissions(compiled, clock), out: SimEvent[] = [];
  for (const tick of stops.filter((t) => t < 9)) out.push(...jumped.observe(sample(tick), arrival(tick)));
  out.push(...jumped.observe(sample(9), [...arrival(6)]));
  assert.deepEqual(transmissionLedger(jumped.events()), transmissionLedger(play(every).session.events()));
});

test("a post that quotes the text from someone it reached is recorded once per source message, and only an accepted one spreads it", () => {
  const post = (id: string, from: string, status = "delivered") => ({ id, from, status, network: "daily", room: "newsroom", text: "Heard: At 20:00, clap for the medics." });
  // Brass posts once (seen again on the next step), then a post the network denies; Vesta was never reached.
  const said = (tick: number) => tick === 7 ? [post("m1", "brass"), post("m2", "brass", "denied"), post("m3", "vesta")] : tick === 8 ? [post("m1", "brass")] : [];
  const shared = play(every, said).out.filter((e) => e.kind === "transmission.shared");
  assert.deepEqual(shared.map((e) => [e.event_id, (e.payload.value as { status: string }).status, e.cause_event_ids]), [
    ["transmission:evening-news:shared:brass:m1", "delivered", ["transmission:evening-news:received:brass"]],
    ["transmission:evening-news:shared:brass:m2", "denied", ["transmission:evening-news:received:brass"]]]);
  assert.deepEqual(shared[0]!.payload.value, { id: "evening-news", channel: "tv", scheduledMinute: 1083, minute: 1087, messageId: "m1", status: "delivered", postTick: 7, network: "daily", room: "newsroom",
    chain: ["transmission:evening-news:origin", "transmission:evening-news:delivered:brass", "transmission:evening-news:received:brass"] });
  assert.deepEqual(transmissionLedger(shared.concat(shared))[0]!.shared, [{ person: "brass", minute: 1087, messageId: "m1" }]);
});

test("no schedule means no events and no ledger", () => {
  const session = openTransmissions([], clock);
  assert.deepEqual(every.flatMap((tick) => session.observe(sample(tick), arrival(tick))), []);
  assert.deepEqual([session.stops, session.events(), session.due(3), session.active()], [[], [], false, false]);
});

test("a schedule taken in while the world plays writes the ledger a run from the start writes", () => {
  // The run plays two ticks with nothing scheduled, then takes in the whole queue: both items are still to come.
  const live = openTransmissions([], clock), out: SimEvent[] = [];
  for (const tick of [0, 1]) out.push(...live.observe(sample(tick), arrival(tick)));
  assert.deepEqual(live.schedule(compiled, 1), []);
  assert.deepEqual([live.active(), live.stops], [true, [2, 3, 4, 5, 1444]]);
  for (const tick of every.slice(2)) out.push(...live.observe(sample(tick), arrival(tick)));
  assert.deepEqual(out, play(every).out);
  assert.ok(out.every((e) => e.kind !== "transmission.received" || (e.payload.value as { basis?: string }).basis === "presence"));
});

test("a schedule change keeps what already ran, cancels what is still to come and refuses an item already due", () => {
  const [tv, chat] = compiled;
  const live = openTransmissions(compiled, clock), out: SimEvent[] = [];
  for (const tick of [0, 1, 2, 3]) out.push(...live.observe(sample(tick), arrival(tick)));
  // At tick 3 the news has started and the chat (tick 4) has not: dropping both cancels only the chat.
  assert.deepEqual(live.schedule([], 3), []);
  // Adding back the chat with a new id at a tick already passed is refused; the news keeps airing.
  assert.deepEqual(live.schedule([{ ...chat!, id: "late", tick: 2, until: 3 }], 3), ["late"]);
  for (const tick of every.slice(4)) out.push(...live.observe(sample(tick), arrival(tick)));
  const ledger = transmissionLedger(out);
  assert.deepEqual(ledger.map((r) => r.id), [tv!.id]);
  assert.deepEqual(ledger[0]!.received.map((r) => r.person), ["brass"]);
  assert.equal(new Set(out.map((e) => e.event_id)).size, out.length, "no event twice");
});

test("City TV reaches the crowd's homes too, with no receipt, and the chat never reaches the crowd", () => {
  const session = openTransmissions(compiled, clock, ["home-brass", "map-home-1", "map-home-2"]), out: SimEvent[] = [];
  for (const tick of every) out.push(...session.observe(sample(tick), arrival(tick)));
  const crowd = out.filter((e) => e.kind === "transmission.crowd");
  assert.deepEqual(crowd.map((e) => [e.event_id, e.actor, e.payload.tick]), [["transmission:evening-news:crowd:map-home-1", "map-home-1", 3], ["transmission:evening-news:crowd:map-home-2", "map-home-2", 3]]);
  const [tv, chat] = transmissionLedger(out);
  assert.deepEqual([tv!.crowd.map((c) => c.place), tv!.delivered.length, tv!.received.length, chat!.crowd], [["map-home-1", "map-home-2"], 3, 1, []]);
});

test("a building chat waits a day to be seen, then expires unread; City TV has no wait", () => {
  const [tv, chat] = compiled;
  assert.deepEqual([tv!.expires, chat!.expires], [undefined, chat!.tick + 1440]);
});

test("each post quoting a bulletin is kept as the network returned it, and only a share a real accepted post backs counts", () => {
  const post = (id: string, from: string, status = "delivered") => ({ id, from, status, network: "daily", room: "newsroom", text: "Heard: At 20:00, clap for the medics." });
  // A post that quotes no bulletin is someone's own talk: it is never kept.
  const said = (tick: number) => tick === 7 ? [post("m1", "brass"), post("m2", "brass", "denied"), post(" ", "brass"), { ...post("m4", "brass"), text: "Lunch at noon?" }] : [];
  const { session, out } = play(every, said);
  assert.deepEqual(session.messages(), [
    { id: "m1", status: "delivered", from: "brass", tick: 7, text: "Heard: At 20:00, clap for the medics.", network: "daily", room: "newsroom", origin: "evening-news" },
    { id: "m2", status: "denied", from: "brass", tick: 7, text: "Heard: At 20:00, clap for the medics.", network: "daily", room: "newsroom", origin: "evening-news" }]);
  const [accepted, denied] = out.filter((e) => e.kind === "transmission.shared");
  const relabel = (e: SimEvent, value: Record<string, unknown>): SimEvent => ({ ...e, payload: { ...e.payload, value: { ...(e.payload.value as object), ...value } } });
  assert.deepEqual([accepted!, denied!, relabel(accepted!, { messageId: "invented" }), relabel(denied!, { status: "delivered" }), { ...accepted!, actor: "vesta" },
    { ...accepted!, event_id: "" }].map((e) => backedShare(e, session.messages())), [true, false, false, false, false, false]);
});

test("a chat on a phone not yet seen at a place is waiting, never unread; a seen or expired one is not", () => {
  const chat = (ticks: number[]) => transmissionLedger(play(ticks).out).find((r) => r.id === "stairwell")!;
  assert.deepEqual(chat([0, 1, 2, 3, 4, 5]).waiting, [{ person: "spike", minute: 1084 }]);
  assert.deepEqual(chat(every).waiting, []);
});

test("one post credits one bulletin: its source, else the only one its poster was seen with by the post's own tick", () => {
  const twin = (id: string, tick: number, home: string, person: string) => ({ ...compiled[0]!, id, tick, tickMinute: 1080 + tick, until: tick + 2, audience: [{ person, home }] });
  // Two bulletins with the same text: Brass is home for both, Vesta only for the late one (home from tick 5).
  const list = [twin("early", 3, "home-brass", "brass"), twin("late", 6, "home-brass", "brass"), twin("vesta", 6, "home-vesta", "vesta")];
  const post = (id: string, from: string, at: number, source?: string) => ({ id, from, status: "delivered", at_tick: at, text: "Heard: At 20:00, clap for the medics.", ...(source && { source }) });
  const session = openTransmissions(list, clock), out: SimEvent[] = [];
  for (const tick of every) out.push(...session.observe(sample(tick), arrival(tick), tick === 8 ? [post("both", "brass", 8), post("named", "brass", 8, "late"),
    post("early-post", "brass", 4), post("before-seen", "vesta", 4)] : []));
  const shares = out.filter((e) => e.kind === "transmission.shared").map((e) => [e.event_id, e.payload.tick]);
  assert.deepEqual(shares, [["transmission:late:shared:brass:named", 8], ["transmission:early:shared:brass:early-post", 4]]);
  assert.deepEqual(session.messages().map((m) => [m.id, m.tick, m.origin, m.candidates]), [
    ["both", 8, undefined, ["early", "late"]], ["named", 8, "late", undefined], ["early-post", 4, "early", undefined], ["before-seen", 4, undefined, undefined]]);
});

test("one issue on both channels names its source in every receipt, reaches only its audience and a post seen with both credits neither", () => {
  const issue = { id: "bulletin-d0-t2400", tick: 2400, issuer: "Weather office" }, said = "Storm at 20:00, stay indoors.";
  const both = compileTransmissions([{ id: "tv-1803", channel: "tv", at: "18:03", minutes: 2, text: said, sender: "Weather office", issued: 1080, sourceIssue: issue },
    { id: "chat-1804", channel: "chat", at: "18:04", building: "home-brass", text: said, sender: "Weather office", issued: 1080, sourceIssue: issue }], homes, clock);
  const run = () => {
    const session = openTransmissions(both, clock), out: SimEvent[] = [];
    for (const tick of every) out.push(...session.observe(sample(tick), arrival(tick), tick === 8 ? [{ id: "m-1", from: "brass", status: "delivered", at_tick: 8, text: "Heard: " + said }] : []));
    return { session, out };
  };
  const { session, out } = run();
  // Raw join: each receipt's cause is its origin, and the origin names the issue.
  const origins = new Map(out.filter((e) => e.kind === "transmission.origin").map((e) => [e.event_id, (e.payload.value as { sourceIssue?: unknown }).sourceIssue]));
  const joined = out.filter((e) => e.kind === "transmission.delivered" || e.kind === "transmission.received").map((e) => {
    const origin = e.kind === "transmission.delivered" ? e.cause_event_ids?.[0] : out.find((d) => d.event_id === e.cause_event_ids?.[0])?.cause_event_ids?.[0];
    return [e.kind.slice(13), (e.payload.value as { id: string }).id, e.actor, (origins.get(origin) as { id?: string } | undefined)?.id];
  });
  assert.deepEqual(joined, [["delivered", "tv-1803", "brass", issue.id], ["received", "tv-1803", "brass", issue.id], ["delivered", "tv-1803", "spike", issue.id],
    ["delivered", "tv-1803", "vesta", issue.id], ["delivered", "chat-1804", "brass", issue.id], ["received", "chat-1804", "brass", issue.id]]);
  const ledger = transmissionLedger(out);
  assert.deepEqual(ledger.map((r) => [r.id, r.sourceIssue, r.issued, r.audience]), [["tv-1803", issue, 1080, ["brass", "spike", "vesta"]], ["chat-1804", issue, 1080, ["brass"]]]);
  assert.deepEqual([out.filter((e) => e.kind === "transmission.shared"), session.messages().map((m) => [m.id, m.origin, m.candidates])], [[], [["m-1", undefined, ["tv-1803", "chat-1804"]]]]);
  assert.deepEqual(transmissionLedger([...out, ...run().out]), ledger);
});
