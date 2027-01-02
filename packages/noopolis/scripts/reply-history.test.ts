import { expect, it } from "vitest";
import { buildBehaviorTrace } from "@noopolis/model";
import { compatibleHistory, historyOptions, historySheets, matchHistories, scoreHistories } from "./reply-history.ts";

const prior = { tick: 1, agent: "b", kind: "say", to: "a", line: "prior", estimatedSpeechSec: 2, text: "One carton of milk." };
const cue = { tick: 8, agent: "a", kind: "say", to: "b", line: "cue", estimatedSpeechSec: 3, text: "How many?" };
const heard = { tick: 11, agent: "b", kind: "heard", line: "cue", band: "clear", as: "Anna" };
const wake = { tick: 11, agent: "b", kind: "wake", heardLines: ["cue"], text: "Anna said: “How many?”" };
const answer = { tick: 12, agent: "b", kind: "say", line: "answer", to: "a", text: "One." };
const pose = (events: Record<string, unknown>[]) => buildBehaviorTrace({ durationSec: 150, simSecondsPerTick: 1,
  worldEvents: events.map(e => ({ place: "shop", room: "checkout", ...e })) });
const context = (first = prior, last = answer, prompt = wake) => pose([first, cue,
  { tick: 8, kind: "listening", line: "cue", agent: "b" }, heard, prompt, last]);
const options = (source: string, text: string, model = "m") => historyOptions(context({ ...prior, text }), source, model);

it("uses only the immediate verified cue and stops on inaccessible speech or an intervening person", () => {
  expect(historyOptions(context(), "x", "m")).toMatchObject([{ history: "b “One carton of milk.”" }]);
  expect(historyOptions(context({ ...prior, agent: "a", to: "b" }), "x", "m")).toEqual([]);
  expect(historyOptions(context({ ...prior, agent: "z" }), "x", "m")).toEqual([]);
  expect(historyOptions(context(prior, answer, { ...wake, text: "" }), "x", "m")).toEqual([]);
  expect(historyOptions(context(prior, { ...answer, tick: 39 }), "x", "m")).toEqual([]);
  expect(historyOptions(context(prior, { ...answer, to: "z" }), "x", "m")).toEqual([]);
});

it("matches without seeing the reply and checks topic, source, speaker order, length and model", () => {
  const a = options("left", "One carton of milk.")[0];
  const b = historyOptions(context({ ...prior, text: "Milk, two cartons." }, { ...answer, text: "A completely different reply!" }), "right", "m")[0];
  if (!a || !b) throw Error("Missing choices");
  expect(compatibleHistory(a, b)).toBe(true);
  for (const c of [a, options("x", "one CARTON of milk!")[0], options("x", "Three more oranges.")[0],
    options("x", "Milk. I really need you to bring home another bottle of it.")[0], options("x", "Milk, two.", "other")[0]])
    expect(c && compatibleHistory(a, c)).toBe(false);
  expect(compatibleHistory(a, { ...b, pattern: "different speakers" })).toBe(false);
});

it("keeps recordings disjoint and reverses only histories while retaining controls", () => {
  const pool = [options("left", "One carton of milk."), options("right", "Milk, two please."), options("third", "Tea today."), []];
  const { choices, summary } = matchHistories(pool, () => 0);
  expect(summary).toEqual({ recordings: 4, candidates: 3, noContext: 1, noMatch: 1, unusedMatches: 0, pairs: 1, identical: 1 });
  const { key, sheet } = historySheets(choices, () => 0);
  expect(sheet(false, false)).not.toContain("Reply");
  expect(sheet(true, true)).toContain("Reply · b “One.”");
  expect(sheet(false, true)).not.toMatch(/left|right|00:00|checkout|third/u);
  expect(sheet(false, true).split("\n\n")[0]?.trim()).toBe(sheet(true, true).split("\n\n")[1]?.trim());
  expect(scoreHistories(key, "TB", "TA")).toMatchObject({ probes: 1, original: [2], controls: [{ n: 1, directional: 0 }] });
  expect(scoreHistories(key, "AA", "AA")).toMatchObject({ disagreements: [2], controls: [{ directional: 2 }] });
  expect(() => scoreHistories(key, "A", "AB")).toThrow();
  expect(() => scoreHistories([...key].reverse(), "TB", "TA")).toThrow();
});

it("does not repeat a literal control from a second recording with the same earlier lines and cue", () => {
  const pairings = ["milk", "bread", "eggs", "milk", "bread", "eggs"].flatMap((item, i) =>
    [options("a" + i, "Need " + item, "m" + i), options("b" + i, "No " + item, "m" + i)]);
  const { choices, summary } = matchHistories([...pairings, options("x", "Tea now."),
    options("y", "Tea now."), options("z", "More coffee.")], () => 0);
  expect(summary).toMatchObject({ pairs: 6, identical: 2 });
  expect(new Set(choices.filter(p => !p.donor).map(p => p.target.history)).size).toBe(2);
});
