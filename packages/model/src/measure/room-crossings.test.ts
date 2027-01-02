import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, type BodySpan } from "./index.ts";
import { observerTimeline } from "./observer-timeline.ts";

const span = (agent: string, room: string, begin: number, end: number): BodySpan => ({
  agent, room, place: "flat", begin, end, activity: "", taskId: "", sleeping: false,
});
const path = [span("a", "study", 0, 3), span("a", "kitchen", 3, 30), span("b", "kitchen", 0, 3), span("b", "hall", 3, 30)];
const note = "A stepped into the kitchen while you were there.";
const sight = { id: "event-7", by: ["b"], note };
const move = (agent: string, room: string) => ({ kind: "spot", tick: 3, agent, room, spot: room, place: "flat" });
const arrive = { ...move("a", "kitchen"), sight }, leave = move("b", "hall");
const prompt = { kind: "wake", tick: 21, agent: "b", room: "hall", place: "flat", text: note, sightIds: [sight.id] };
function run(spans: BodySpan[], ...rows: Record<string, unknown>[]) {
  return buildBehaviorTrace({ body: { frames: 30, spans }, durationSec: 30, simSecondsPerTick: 1,
    worldEvents: [{ kind: "arrive", agent: "a", tick: 0, place: "flat" },
      { kind: "wake", agent: "a", tick: 3, place: "flat", room: "study" },
      { kind: "wake", agent: "b", tick: 3, place: "flat", room: "kitchen" }, ...rows] });
}
function checks(spans: BodySpan[], ...rows: Record<string, unknown>[]) {
  return auditBehavior(run(spans, ...rows)).review.rooms.crossings;
}

it("separates an arrival before an exit from a near miss with identical settled frames", () => {
  expect(checks(path, arrive, leave, prompt)).toMatchObject([{ room: "kitchen", arrivalFirst: true, agent: "b",
    entrant: "a", bothPromptedBefore: true, seen: true, shown: true, nextPromptSec: 18 }]);
  expect(checks(path, leave, { ...arrive, sight: { ...sight, by: [] } }, { ...prompt, sightIds: [] }))
    .toMatchObject([{ arrivalFirst: false, seen: false, shown: false }]);
  const link = observerTimeline(run(path, arrive, leave, prompt)).pairs.find(p => p.label.includes("entered the kitchen"));
  expect(link).toMatchObject({ first: { clock: "00:00:03" }, last: { clock: "00:00:21" } });
});

it("needs both an event id and the actual prompt text and preserves missing evidence", () => {
  for (const p of [{ ...prompt, text: "" }, { ...prompt, sightIds: [] }]) {
    expect(checks(path, arrive, leave, p)[0]?.shown).toBe(false);
  }
  expect(checks(path, move("a", "kitchen"), leave, prompt)).toMatchObject([{ seen: null, shown: null }]);
  expect(checks(path, arrive, leave)).toMatchObject([{ shown: null, nextPromptSec: null }]);
  expect(checks(path, { ...arrive, sight: { ...sight, by: ["b", null] } }, leave)[0]?.seen).toBeNull();
});

it("requires consecutive awake frames, matching rooms and unambiguous moves, and counts a swap once", () => {
  const prior = span("a", "study", 0, 3);
  for (const other of [{ ...prior, end: 2 }, { ...prior, sleeping: true }, { ...prior, place: "other" }, { ...prior, room: "outside" }])
    expect(checks([other, ...path.slice(1)], arrive, leave)).toEqual([]);
  expect(checks(path, move("a", "hall"), leave)).toEqual([]);
  expect(checks(path, arrive, arrive, leave)).toEqual([]);
  expect(checks([...path.slice(0, 3), span("b", "study", 3, 30)], arrive, move("b", "study"))).toHaveLength(1);
});

it("audits change-of-view language without guessing a destination from names or the following frame", () => {
  const line = { kind: "say", agent: "a", tick: 6, place: "flat", text: "Hi.", line: "greeting" };
  const heard = { kind: "heard", agent: "c", tick: 7, line: "greeting", band: "clear", as: "Alex Lee" };
  const question = { kind: "say", agent: "b", tick: 22, to: "c", place: "flat", text: "Hey, seen Alex?" };
  const observe = (text: string, ...extra: Record<string, unknown>[]) =>
    auditBehavior(run(path, line, heard, ...extra, { ...prompt, text }, question)).review.rooms.visibility;
  const old = "New: Just stepped out: Alex Lee.";
  expect(observe(old)).toMatchObject([{ location: "other room", wording: "exit", peer: "a", question: { to: "c" } }]);
  expect(observe("No longer in view: Alex Lee, Sam.")).toMatchObject([
    { location: "other room", wording: "view", peer: "a" }, { location: "unknown", peer: null },
  ]);
  expect(observe(old, { ...line, tick: 9, line: "another", agent: "d" }, { ...heard, tick: 10, line: "another" }))
    .toMatchObject([{ location: "unknown", peer: null }]);
  expect(observe(old, { kind: "go", tick: 20, agent: "a", place: "shop" })).toMatchObject([{ location: "unknown" }]);
  expect(observe(old, { ...move("a", "lounge"), tick: 21 })).toMatchObject([{ location: "unknown" }]);
  expect(observe("Dave said: “Just stepped out: Alex Lee.”")).toEqual([]);
});
