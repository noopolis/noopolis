import { expect, it } from "vitest";
import { buildBehaviorTrace, observerTimeline } from "./index.ts";

const say = (tick: number, line: string, text: string) => ({ tick, line, text, agent: "p", place: "home", kind: "say" });
const links = (worldEvents: Record<string, unknown>[]) => observerTimeline(buildBehaviorTrace({
  durationSec: 361, simSecondsPerTick: 1, worldEvents,
})).pairs.flatMap(p => p.wording ? [p.wording] : []);
type Quote = ReturnType<typeof links>[number]["first"];
const marks = (q: Quote) => q.spans.map(s => q.text.slice(s.start, s.end));

it("shows the complete original lines, including accents, with overlapping windows highlighted once", () => {
  const one = "I’ll bring the bread, milk and café cups";
  const two = "I'll bring the bread milk AND cafe\u0301 cups";
  const a = say(4, "L1", "🫖 " + one + "."),
    b = say(304, "L2", two + ", if we need them.");
  const result = links([a, b]);
  expect(result).toHaveLength(1);
  const pair = result[0];
  if (!pair) throw Error("Expected the repeated phrase");
  expect(pair.first.text).toBe(a.text);
  expect(pair.last.text).toBe(b.text);
  expect(marks(pair.first)).toEqual([one]);
  expect(marks(pair.last)).toEqual([two]);
  expect(links([a, { ...b, tick: 305 }])).toHaveLength(0);
});

it("leaves the new material between two matches visible and preserves more than one use of a passage", () => {
  const x = "we can do it at home", y = "after the kids go to school";
  const pair = links([say(0, "one", x + " tomorrow " + y), say(1, "two", x + " today " + y + ". Yes, " + x)])[0];
  if (!pair) throw Error("Missing linked words");
  expect(marks(pair.first)).toEqual([x, y]);
  expect(marks(pair.last)).toEqual([x, y, x]);
});

it("never pairs with a private event, another speaker or an unidentifiable earlier line", () => {
  const first = say(0, "a", "you can do it at home");
  const last = { ...first, line: "b", tick: 60 };
  for (const extra of [{ kind: "wake" }, { kind: "phone" }, { kind: "post" }, { agent: "q" }, { line: "" }, { line: "b" }])
    expect(links([{ ...first, ...extra }, last])).toEqual([]);
  expect(links([first, { ...first, tick: 2, text: "Unrelated" }, last])).toEqual([]);
  expect(links([first, last, { ...last, tick: 61, text: "Unrelated" }])).toEqual([]);
});
