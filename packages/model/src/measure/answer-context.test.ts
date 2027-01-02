import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const question = "Did you hear about the concert?", answer = "Still nothing.";
const q = { tick: 2, agent: "a", to: "b", line: "1", kind: "say", text: question };
const heard = { tick: 2, agent: "b", kind: "heard", line: "1", as: "Ari", band: "clear" };
const got = { tick: 6, agent: "b", kind: "wake", heardLines: ["1"], text: "Ari said: “" + question + "”" };
const reply = { ...q, tick: 6, agent: "b", to: "a", text: answer, line: "2" };
const back = { ...heard, tick: 6, agent: "a", line: "2", as: "Bea" };
const now = { ...got, tick: 8, agent: "a", heardLines: ["2"], text: "Bea said: “" + answer + "”" };
const heading = "Recent actions and words. Check these against older plans. ";
const quote = "00:00 Bea said to you “" + answer + "”";
const reminder = { ...now, tick: 80, heardLines: [], text: heading + quote };
const pair = { ...reminder, tick: 310, text: heading + "00:00 you asked Bea “" + question + "” | " + quote };
const rows = [q, heard, got, reply, back, now];
const trace = (events: Record<string, unknown>[]) => buildBehaviorTrace({
  worldEvents: events.map(e => ({ ...e, place: "house", room: "lounge" })), simSecondsPerTick: 1, durationSec: 4000,
});
const inspect = (...events: Record<string, unknown>[]) => auditBehavior(trace(events)).conversation.answerContext;

it("counts long-lived reply reminders separately from the question, the original receipt and the number of exchanges", () => {
  const sample = [...rows, { ...reminder, tick: 20 }, reminder, pair, { ...reminder, tick: 3607 }];
  expect(inspect(...sample)).toMatchObject({ eligible: 1, ambiguous: 0, reminders: 2, withQuestion: 1,
    rows: [{ agent: "a", to: "b", question: "1", reply: "2", firstWithout: "00:01:20", afterFiveMinutes: 1 }] });
  expect(observerTimeline(trace(sample)).pairs.some(r => r.label.includes("own question quoted in 1/2"))).toBe(true);
  expect(inspect(...rows, pair).rows[0]?.firstWithout).toBeNull();
});

it("requires two verified directed inputs and an attributed reminder, not merely overlapping words", () => {
  for (const e of [heard, got, back, now]) expect(inspect(...rows.filter(r => r !== e), reminder).rows).toEqual([]);
  for (const text of ["Bea said to you “Still ...”", "You said “Still nothing.”", "Ari said to you “Still nothing.”"])
    expect(inspect(...rows, { ...reminder, text }).rows).toEqual([]);
  expect(inspect(...rows, { ...reminder, agent: "b" }).rows).toEqual([]);
  expect(inspect({ ...q, to: "c" }, ...rows.slice(1), reminder).rows).toEqual([]);
});

it("stops before a repetition and refuses to infer which of two identical answers returned", () => {
  const repetition = { ...reply, tick: 130, line: "other" };
  expect(inspect(...rows, reminder, repetition, pair)).toMatchObject({ reminders: 1, withQuestion: 0 });
  expect(inspect({ ...repetition, tick: 1 }, ...rows, reminder)).toMatchObject({ ambiguous: 1, reminders: 0 });
});

it("a subsequent directed statement blocks a question even if the statement has no usable receipt", () => {
  const extra = { ...q, line: "other", tick: 3, text: "I can check later." };
  const sample = (to: string) => inspect(q, heard, { ...extra, to }, got, reply, back, now, reminder);
  expect(sample("b").reminders).toBe(0);
  expect(sample("c").reminders).toBe(1);
});

it("separates quotation, attributed questions, adjacency and retention of a second answer", () => {
  const other = "00:00 Val said to you “Please wait.”";
  const inspectWith = (...entries: string[]) => inspect(...rows, { ...reminder, text: heading + entries.join(" | ") });
  const wordForWord = "“" + question + "”";
  for (const prefix of ["00:00 Bea said to you ", "00:00 you asked Val ", "00:09 you asked Bea ", "00:00 a text says "])
    expect(inspectWith(prefix + wordForWord, quote)).toMatchObject({ reminders: 1, literalQuestion: 1, withQuestion: 0, adjacent: 0 });
  const asked = "00:00 you asked Bea " + wordForWord;
  expect(inspectWith(other, asked, quote + " Visible people nearby.")).toMatchObject({ withQuestion: 1, adjacent: 1, withSecondAnswer: 1 });
  expect(inspectWith("00:00 you said " + wordForWord, other, quote)).toMatchObject({ withQuestion: 1, adjacent: 0, withSecondAnswer: 1 });
  expect(inspectWith(asked, quote)).toMatchObject({ adjacent: 1, withSecondAnswer: 0 });
  for (const bad of ["00:00 Val says “" + quote + "”", quote.replace("00:00", "00:01"), "A caption\n" + quote])
    expect(inspectWith(bad).reminders).toBe(0);
  expect(inspect(...rows, { ...reminder, text: quote }).reminders).toBe(0);
});

function retained(entries: string[], offset = 80, repeated = false) {
  const remark = (tick: number, line: string, text: string) => [
    { tick, agent: "b", to: "a", kind: "say", line, text },
    { tick, agent: "a", kind: "listening", line },
    { tick: tick + 3, agent: "a", kind: "heard", as: "Bea", band: "clear", line, called: true },
    { tick: tick + 4, agent: "a", kind: "wake", heardLines: [line], text: "Bea said: “" + text + "”" },
  ];
  return [
    ...remark(1, "1", answer), ...remark(8, "2", repeated ? answer : "Please wait."),
    { tick: offset, agent: "a", kind: "wake", heardLines: [], text: heading + entries.join(" | ") },
  ];
}

it("checks both independently selected answers even if a later context drops one, both or changes order", () => {
  const next = "00:00 Bea said to you “Please wait.”";
  const self = "00:00 you asked Bea “Any news?”";
  const good = retained([self, quote, next]);
  expect(inspect(...good, { ...good.at(-1), tick: 120 }).retention)
    .toMatchObject({ checked: 2, retained: 2, distinctPairs: 1, withQuestion: 2, review: [] });
  for (const list of [[quote], [next], [], [next, quote]]) {
    const events = retained(list);
    expect(inspect(...events).retention).toMatchObject({ checked: 1, retained: 0, review: [{ first: "1", second: "2" }] });
    expect(observerTimeline(trace(events)).pairs.some(r => r.label.includes("reordered answer reminders"))).toBe(true);
  }
});

it("excludes identical, unverified, partial, premature and stale reminders", () => {
  expect(inspect(...retained([], 80, true)).retention).toMatchObject({ checked: 0, identical: 1 });
  const events = retained([]);
  expect(inspect(...events.filter(e => e.tick !== 5)).retention).toMatchObject({ checked: 0, unverified: 1 });
  const partial = events.map(e => e.kind === "heard" && e.tick === 4 ? { ...e, band: "partial", text: "Still ..." } : e);
  for (const list of [partial, retained([], 45), retained([], 3720), events.filter(e => e.kind !== "listening")])
    expect(inspect(...list).retention.checked).toBe(0);
});

it("audits the dated away-from-home quote independently of a direct reply reminder", () => {
  const visit = "00:00 you heard Bea at Upstairs apartment say “Still nothing.”";
  const asked = "00:00 you asked Bea “" + question + "”";
  const later = (text: string) => ({ ...reminder, text: heading + text });
  const result = inspect(...rows, later(visit), { ...later(asked + " | " + visit + " Visible nearby."), tick: 400 });
  expect(result.verifiedReplies).toMatchObject([{ question: "1", reply: "2", agent: "a", to: "b", t: 8 }]);
  expect(result.reminders).toBe(0);
  expect(result.encounters).toMatchObject({ reminders: 2, withQuestion: 1, adjacent: 1,
    rows: [{ question: "1", firstWithout: "00:01:20", afterFiveMinutes: 1 }] });
  for (const text of [visit.replace("Bea", "Val"), visit.replace("00:00", "00:01"), visit.replace("nothing", "..."),
    "someone said “" + visit + "”", "00:00 you heard Bea at Upstairs say “She will say “Still nothing.””"])
    expect(inspect(...rows, later(text)).encounters.reminders).toBe(0);
  expect(inspect(...rows.slice(0, -1), later(visit)).encounters.reminders).toBe(0);
  expect(inspect(...rows, { ...later(visit), tick: 66, agent: "b" }).encounters.reminders).toBe(0);
});
