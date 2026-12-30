import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const said = { kind: "say", tick: 0, place: "flat", room: "study", agent: "a", text: "Morning.", line: "one", estimatedSpeechSec: 1 };
const hearing = (agent: string) => [
  { kind: "listening", tick: 0, line: "one", agent },
  { kind: "heard", tick: 1, line: "one", agent, as: "Al", band: "clear" },
];
const wake = (agent: string, tick: number) => ({ kind: "wake", agent, tick, heardLines: ["one"], text: "Private\nAl said: “Morning.”" });
const people = [...hearing("b"), ...hearing("c")].sort((a, b) => a.tick - b.tick);
const trace = (worldEvents: Record<string, unknown>[], durationSec = 60) =>
  buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec });
const room = (events: Record<string, unknown>[], end = 60) => auditBehavior(trace(events, end)).review.roomSpeech;

it("a clear line to a room needs only one verified presentation for an opportunity", () => {
  const rows = [said, ...people, wake("c", 31)];
  expect(room(rows)).toMatchObject([{ status: "presented", first: "c", listeners: [
    { person: "b", status: "no-prompt" }, { person: "c", status: "presented", delaySec: 30 },
  ] }]);
  const pairs = observerTimeline(trace(rows)).pairs.filter(p => p.label.includes("clear listeners"));
  expect(pairs).toMatchObject([{ last: { clock: "00:00:31" }, label: expect.stringContaining("prompted c") }]);
  expect(JSON.stringify(pairs)).not.toContain("Private");
  expect(auditBehavior(trace(rows)).conversation.directed).toHaveLength(0);
});

it("separates a late prompt, no prompt, omitted words, unknown delivery time and a short clip", () => {
  expect(room([said, ...people, wake("b", 32)])).toMatchObject([{ status: "none-within-30s", first: "b",
    listeners: [{ status: "late" }, { status: "no-prompt" }] }]);
  expect(room([said, ...people, { ...wake("c", 5), heardLines: [], text: "" }])).toMatchObject([
    { status: "none-within-30s", listeners: [{ status: "no-prompt" }, { status: "omitted" }] },
  ]);
  expect(room([said, ...people], 31)).toMatchObject([{ status: "cutoff" }]);
  expect(room([said, ...people], 32)).toMatchObject([{ status: "none-within-30s" }]);
  expect(room([said, ...people.filter(e => e.kind === "heard")])).toMatchObject([{ status: "unknown" }]);
  expect(room([said, ...people, { ...wake("b", 4), text: "Morning" }])).toMatchObject([{ status: "unknown" }]);
});

it("excludes named recipients, partial hearing and early reads", () => {
  expect(room([{ ...said, to: "c" }, ...people])).toEqual([]);
  expect(room([said, ...people.map(e => ({ ...e, called: e.agent === "c" }))])).toEqual([]);
  expect(room([said, ...people.map(e => ({ ...e, band: "partial", text: "..." }))])).toEqual([]);
  expect(room([said, wake("c", 0), ...people])).toMatchObject([{ status: "none-within-30s", first: null }]);
});
