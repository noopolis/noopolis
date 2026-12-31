import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const text = "Thanks, Alex. How's it going, Zoe?";
const line = { tick: 1, kind: "say", agent: "pat", to: "alex", line: "L", text, place: "flat" };
const notice = { tick: 3, kind: "heard", as: "Pat", line: "L", agent: "zoe", band: "clear", called: false };
const shown = { tick: 201, kind: "wake", agent: "zoe", heardLines: ["L"], text: "PRIVATE. Pat said: “" + text + "”" };
const make = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: 300 });
const screen = (...events: Record<string, unknown>[]) => auditBehavior(make(...events)).review.namedListeners;

it("traces both addressees without assuming the named person was prompted", () => {
  const target = { ...notice, agent: "alex", called: true };
  const sample = [line, notice, target, shown];
  expect(screen(...sample)).toMatchObject({ clear: 2, rows: [
    { role: "additional", called: false, listener: "zoe", afterSec: 200 }, { role: "primary", called: true, afterSec: null }] });
  const pairs = observerTimeline(make(...sample)).pairs;
  expect(pairs.some(p => p.label.includes("named zoe") && p.label.includes("200s"))).toBe(true);
  expect(JSON.stringify(pairs)).not.toContain("PRIVATE");
  expect(screen(line, notice, { ...shown, text: "" }).rows[0]?.shownAt).toBeNull();
  expect(screen({ ...line, to: "" }, notice).rows[0]?.role).toBe("undirected");
});

it("excludes third-person mentions, ambiguous names and partial or missing speech", () => {
  expect(screen({ ...line, text: "How is Zoe? Tell Zoe, please." }, notice).rows).toEqual([]);
  expect(screen(line, { ...notice, band: "partial", text: "Thanks ..." }).rows).toEqual([]);
  const prior = { ...line, agent: "x1", line: "X", tick: 0, text: "Hi." };
  const heard = { ...notice, agent: "pat", line: "X", tick: 0, as: "Zoë Walk" };
  expect(screen(prior, heard, line, notice).rows).toEqual([]);
  expect(screen(prior, heard, line, { ...notice, agent: "x1" }).rows).toMatchObject([{ listener: "x1" }]);
});

const walkingSample = () => {
  const prior = "Café, Alma?";
  const t = make(
    { kind: "say", tick: 2, line: "p", agent: "lucia", text: prior, place: "flat", room: "kitchen" },
    { kind: "heard", tick: 4, line: "p", agent: "alma", band: "clear", as: "Lucía" },
    { kind: "wake", tick: 5, agent: "alma", text: "Lucía said: “Café, Alma?”", heardLines: ["p"] },
    { kind: "say", tick: 110, agent: "alma", text: "Tienes razón, Lúcia. Vamos.", line: "r", place: "flat", room: "kitchen" },
    { kind: "heard", tick: 112, line: "r", agent: "diego", band: "partial", text: "... Vamos.", as: "Alma" },
  );
  const span = { begin: 0, end: 300, sleeping: false, taskId: "", activity: "", place: "flat", room: "kitchen" };
  t.body = { frames: 300, spans: [
    { ...span, agent: "alma" }, { ...span, agent: "lucia", end: 50 },
    { ...span, agent: "lucia", begin: 50, place: "", room: "", activity: "walking" },
    { ...span, agent: "diego", room: "living room" },
  ] };
  return t;
};

it("follows the spoken name when another listener receives a fragment", () => {
  const trace = walkingSample();
  const n = auditBehavior(trace).review.namedListeners;
  expect(n.review).toMatchObject([{ listener: "lucia", agent: "alma", band: "no receipt", position: "walking elsewhere",
    earlier: 2, t: 110, previous: "00:00:02", others: [{ id: "diego", band: "partial" }] }]);
  expect(observerTimeline(trace).pairs.some(p => p.label.includes("alma named lucia") && p.label.includes("others heard words"))).toBe(true);
  trace.sense = [];
  expect(auditBehavior(trace).review.namedListeners.review[0]?.previous).toBeNull();
});

it("does not claim a separation across missing frames, an arrival or conflicting evidence", () => {
  const trace = walkingSample();
  const walking = trace.body?.spans.find(b => b.activity === "walking");
  if (!trace.body || !walking) throw Error("Missing walk.");
  walking.begin = 110;
  expect(auditBehavior(trace).review.namedListeners.review[0]?.position).toBe("unknown");
  trace.body.spans.push({ ...walking, begin: 50, end: 110, activity: "", place: "flat", room: "kitchen" });
  expect(auditBehavior(trace).review.namedListeners.review[0]?.position).toBe("unknown");
  trace.body.spans.push({ ...walking, place: "shop", room: "aisle" });
  expect(auditBehavior(trace).review.namedListeners.review[0]?.position).toBe("unknown");
});

it("distinguishes a delayed, masked, voice-only, invalid or missing receipt", () => {
  const named = { ...line, text: "Morning Zoë, ready?", to: "" };
  const sample = (record: Record<string, unknown>) => screen(named, { ...notice, ...record });
  expect(sample({ kind: "listening" }).review).toEqual([]);
  expect(sample({ band: "partial", text: "Morning ..." }).review).toEqual([]);
  expect(sample({ band: "partial", text: "Words never spoken." }).review).toEqual([]);
  expect(sample({ band: "gist" }).review).toMatchObject([{ listener: "zoe", band: "gist" }]);
  expect(screen(named, named, { ...notice, band: "gist" }).review).toEqual([]);
  expect(screen({ ...named, text: "Zoe is running late." }, notice).reception).toEqual([]);
  expect(screen({ ...named, text: "Zoe's keys are lost." }, notice).reception).toEqual([]);
  expect(screen({ ...named, text: "Pat, seriously?" }, notice).reception).toEqual([]);
});

it("reviews self-greetings and spoken handles without treating a signature or typed handle as speech", () => {
  const julian = { ...line, agent: "julian", text: "Alright Julián. I'll make the tea." };
  const handle = { ...line, agent: "mara", line: "M", text: "Got it @ines, see you soon!" };
  const rows = screen(julian, handle, { ...handle, kind: "phone" });
  expect(rows.spoken).toBe(2);
  expect(rows.forms).toMatchObject([{ self: true, handle: false }, { self: false, handle: true }]);
  expect(screen({ ...julian, text: "¡Dale, Julián!" }).forms[0]?.self).toBe(true);
  expect(observerTimeline(make(julian, handle)).pairs.some(p => p.label.includes("spoken @handle"))).toBe(true);
  for (const text of ["Hi Mara, can you hear me?", "I'm Julián.", "Find me at @julian.", "m@julian.com",
    "They said ‘Alright Julián.’", "Yes, Julián will do it.", "Sign here. Julián."])
    expect(screen({ ...julian, text }).forms).toHaveLength(0);
  const other = { ...handle, text: "Hey there!" };
  expect(screen(julian, other, { ...notice, line: "M", as: "Julian Doe", agent: "alex" }).forms).toHaveLength(0);
});

const namedPair = (text: string, to?: string) => {
  const sample = make({ tick: 1, kind: "say", agent: "alex", line: "X", text: "Hello." },
    { tick: 1, kind: "heard", agent: "pat", line: "X", as: "Álex Smith", band: "clear" },
    { ...line, tick: 10, text, to: to ?? "" }, { ...notice, tick: 11 }, { ...shown, text: "Pat said: “" + text + "”" });
  const span = { begin: 0, end: 300, sleeping: false, taskId: "", activity: "", place: "flat", room: "kitchen" };
  sample.body = { frames: 300, spans: [
    { ...span, agent: "pat" }, { ...span, agent: "alex", place: "shop" }, { ...span, agent: "zoe" },
  ] };
  return sample;
};

it("checks both people greeted out loud even without a selected listener", () => {
  for (const text of ["Another shift. Good morning, Álex and Zoë. Ready?", "¡Hola Alex y Zoe!", "Hey, @alex and @zoe!"]) {
    const sample = namedPair(text);
    const audit = auditBehavior(sample);
    expect(audit.conversation.addressedPlaces.rows).toHaveLength(0);
    expect(audit.review.namedListeners.reception).toMatchObject([
      { listener: "alex", band: "no receipt", position: "different place" }, { listener: "zoe", band: "clear", position: "same room" },
    ]);
    const { summary, pairs } = observerTimeline(sample);
    expect(summary.continuity.names.spokenOnly).toMatchObject({ addressed: 2, elsewhere: 1, elsewhereOnlyBystander: 1 });
    expect(pairs.some(p => p.label.includes("named alex") && p.label.includes("different place"))).toBe(true);
  }
});

it("keeps a named second person separate from the explicit recipient and from ambiguous positions", () => {
  const sample = namedPair("Good morning Alex and Zoe.", "zoe");
  const count = () => observerTimeline(sample).summary.continuity;
  expect(count()).toMatchObject({ addressedPlaces: { addressed: 1 }, names: { spokenOnly: { addressed: 1, elsewhere: 1 } } });
  const alex = sample.body?.spans.find(b => b.agent === "alex");
  if (!alex) throw Error("Missing sample.");
  alex.end = 11;
  expect(count().names.spokenOnly).toMatchObject({ addressed: 1, elsewhere: 0, uncertain: 1 });
});

it("leaves reports, quotes, possessives and ambiguous names out of joint greetings", () => {
  for (const text of ["I saw Alex and Zoe.", "Good morning, Alex and Zoe are here.", "Alex and Zoe’s house.",
    "I said “Good morning, Alex and Zoe!”", "He wrote «Hola, Alex y Zoe.»", "Good morning to Alex and Zoe."]) {
    expect(auditBehavior(namedPair(text)).review.namedListeners.reception).toEqual([]);
  }
  const sample = namedPair("Hello Alex and Zoe!");
  sample.body?.spans.push({ begin: 0, end: 300, agent: "álex", sleeping: false, taskId: "", activity: "", place: "shop", room: "door" });
  expect(auditBehavior(sample).review.namedListeners.reception.map(r => r.listener)).toEqual(["zoe"]);
});
