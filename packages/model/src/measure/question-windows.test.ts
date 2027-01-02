import { expect, test } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import type { BodySpan } from "./behavior-types.ts";

const ev = (tick: number, kind: string, fields: Record<string, unknown>) => ({ tick, kind, place: "shop", room: "checkout", agent: "b", ...fields });
const ask = (tick: number, line: string, text: string) => [
  ev(tick, "say", { agent: "a", line, to: "b", text }), ev(tick, "heard", { band: "clear", line }),
];
const wake = ev(8, "wake", { heardLines: ["one"], text: "said: “Cooking?”" });
const back = (tick: number) => ev(tick, "say", { line: "later", to: "a", text: "Rain tomorrow." });
const span = (agent: string, begin: number, end: number, extra: Partial<BodySpan> = {}): BodySpan => ({
  agent, place: "shop", room: "checkout", activity: "", taskId: "", sleeping: false, begin, end, ...extra,
});
const scene = (events: Record<string, unknown>[], spans: BodySpan[] = [], step = 1) => buildBehaviorTrace({
  simSecondsPerTick: step, durationSec: 100, body: { frames: 100 / step, spans },
  worldEvents: [ev(0, "arrive", { minute: 560 }), ...ask(2, "one", "Cooking?"), ...events],
});

test("the next address back may follow a trip away, be unrelated or go unheard", () => {
  const t = scene([wake, ev(16, "say", { line: "other", to: "c", text: "Move?" }), back(76)], [
    span("a", 0, 100), span("b", 0, 8), span("b", 8, 56, { room: "aisle" }), span("b", 56, 76),
  ]);
  expect(auditBehavior(t).conversation.questionWindows).toMatchObject([{
    line: "one", afterOnsetSec: 74, afterPromptSec: 68, apartSec: 48, togetherSec: 20, listenerElsewhereSec: 48,
    asleepSec: 0, unknownSec: 0, otherSpeech: 1, status: "address-back", nextLine: "later", heardBack: null,
  }]);
  const noCounter = scene([wake, back(76)], [span("a", 0, 100, { room: "" }),
    span("b", 0, 8), span("b", 8, 56, { room: "aisle" }), span("b", 56, 76)]);
  expect(auditBehavior(noCounter).conversation.questionWindows).toMatchObject([{
    togetherSec: 0, apartSec: 0, unknownSec: 68, listenerElsewhereSec: 48,
  }]);
  expect(observerTimeline(t).pairs).toContainEqual(expect.objectContaining({
    first: { clock: "09:20:02", index: 0 }, last: { clock: "09:21:16", index: 1 },
    label: expect.stringContaining("20s together, 48s apart"),
  }));
});

test("censor at the end, preserve missing time and intersect task and sleep spans on a two-second grid", () => {
  const t = scene([wake], [
    span("a", 0, 14), span("a", 14, 18, { sleeping: true }), span("a", 18, 50),
    span("b", 0, 12, { taskId: "p" }), span("b", 13, 22), span("b", 22, 27, { room: "" }),
    span("b", 27, 30, { place: "elsewhere", room: "" }),
  ], 2);
  expect(auditBehavior(t).conversation.questionWindows).toMatchObject([{
    afterPromptSec: 84, togetherSec: 18, listenerTaskTogetherSec: 8, apartSec: 6,
    asleepSec: 8, unknownSec: 52, status: "end-of-recording",
  }]);
  const pairs = observerTimeline(t).pairs;
  expect(pairs.find(p => p.label.includes("decision missing"))?.last).toEqual({ clock: "09:20:16", index: 0 });
  expect(pairs.find(p => p.label.includes("until recording ends"))?.last).toEqual({ clock: "09:21:38", index: 1 });
});

test("presentation of a new question closes the earlier window and a batch opens only one", () => {
  const newer = ask(9, "two", "What?");
  const second = ev(10, "wake", { heardLines: ["two"], text: "said: “What?”" });
  const t = scene([wake, ...newer, second, back(10)]);
  expect(auditBehavior(t).conversation.questionWindows).toMatchObject([
    { line: "one", afterPromptSec: 2, status: "new-question", unknownSec: 2 },
    { line: "two", afterPromptSec: 0, status: "address-back", unknownSec: 0 },
  ]);
  const batch = scene([...newer, { ...second, heardLines: ["one", "two"], text: "said: “Cooking?” said: “What?”" }, back(10)]);
  expect(auditBehavior(batch).conversation.questionWindows).toMatchObject([{ line: "two", afterPromptSec: 0 }]);
});

test("a missing or misquoted question and a response before presentation cannot open or end a window", () => {
  for (const events of [[], [{ ...wake, text: "said: “Baking?”" }], [...ask(3, "one", "Cooking?"), wake]]) {
    expect(auditBehavior(scene(events)).conversation.questionWindows).toEqual([]);
  }
  expect(auditBehavior(scene([back(8), wake])).conversation.questionWindows)
    .toMatchObject([{ status: "end-of-recording", unknownSec: 92, otherSpeech: 0 }]);
});

test("keep actions and texts between the prompt and the next address, even in the same tick", () => {
  const t = scene([
    ev(8, "phone", { to: "before", text: "irrelevant" }), wake,
    ev(8, "verb", { verb: "wait", ok: true, reason: "private" }),
    ev(8, "verb", { verb: "go", ok: false }), ev(8, "verb", { verb: "take" }),
    ev(8, "phone", { to: "c", text: "Could you come over?" }),
    ev(77, "verb", { verb: "hand", ok: true }), back(77),
  ]);
  const windows = auditBehavior(t).conversation.questionWindows;
  expect(windows).toMatchObject([{ afterOnsetSec: 75, firstText: { clock: "09:20:08", to: "c" },
    firstAction: { clock: "09:21:17", verb: "hand" } }]);
  expect(JSON.stringify(windows)).not.toMatch(/private|irrelevant|come over/u);
  expect(observerTimeline(t).summary.questionWindows).toEqual({ total: 1, over30Sec: 1, stoppedBy: { "address-back": 1 },
    incompletePresence: 1, withTextOrAction: 1 });
  expect(observerTimeline(t).pairs.map(p => p.label)).toContain("a asked · b texted c 6s later");
  const late = scene([wake, back(8), ev(8, "phone", { to: "c", text: "After" }), ev(8, "verb", { verb: "go", ok: true })]);
  expect(auditBehavior(late).conversation.questionWindows).toMatchObject([{ firstAction: null, firstText: null }]);
});

test("does not discard an earlier reply when the next question is still being spoken", () => {
  const second = ev(3, "say", { agent: "a", to: "b", text: "What time?", line: "two", estimatedSpeechSec: 6 });
  const t = scene([second, wake, back(8), ev(9, "heard", { line: "two", band: "clear" }),
    ev(10, "wake", { heardLines: ["two"], text: "said: “What time?”" })]);
  expect(auditBehavior(t).conversation.questionWindows).toMatchObject([
    { line: "one", afterPromptSec: 0, status: "address-back", nextLine: "later" },
    { line: "two", status: "end-of-recording" },
  ]);
});

test("a named listener can be addressed back beside an explicit addressee", () => {
  const t = scene([wake, ev(9, "verb", { verb: "leave", ok: true }),
    { ...back(13), to: "c" }, ev(14, "heard", { agent: "a", line: "later", band: "clear", called: true }),
    ev(14, "decided", { outcome: "acted" })]);
  const a = auditBehavior(t);
  expect(a.conversation.questionWindows).toMatchObject([{ status: "address-back", firstAction: { verb: "leave" }, heardBack: "clear" }]);
  expect(a.conversation.directed[0]?.nextAddressBackSec).toBe(11);
});
