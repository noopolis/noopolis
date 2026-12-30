
import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

type Event = Record<string, unknown>;
const pick = { tick: 1, agent: "A", kind: "pick", place: "store", section: "aisle 1", item: "Branded milk" };
const notice = { tick: 3, agent: "B", kind: "say", to: "A", place: "store", line: "L", text: "They moved the milk and bread." };
const heard = { tick: 5, kind: "heard", line: "L", agent: "A", band: "clear", as: "Bo" };
const shown = { tick: 6, kind: "wake", agent: "A", heardLines: ["L"], text: "Bo said: “" + notice.text + "”" };
const thanks = { tick: 14, agent: "A", kind: "say", to: "B", place: "home", line: "T", text: "Thanks for spotting the milk!" };
const view = (worldEvents: Event[]) => buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: 40 });
const review = (...events: Event[]) => auditBehavior(view(events)).review.shelfSequence.rows;

it("ties a later acknowledgment to a presented location remark and a still earlier pickup", () => {
  const both = { ...pick, tick: 2, item: "Fresh bread" };
  const quote = { ...shown, tick: 12, heardLines: [], text: "Earlier “" + notice.text
    + "” (00:00 you picked Fresh bread in aisle 1 before this remark · 00:00 you picked Branded milk in aisle 1 before this remark)" };
  const events = [pick, both, notice, heard, shown, quote, thanks];
  expect(review(...events)).toMatchObject([
    { product: "milk", earlier: 1, t: 14, reference: "named", credited: "00:00:14", prompts: 2, withPick: 1 },
    { product: "bread", credited: null, prompts: 2, withPick: 1 },
  ]);
  const vague = { ...thanks, text: "Good thing you found it." };
  expect(review(...events.slice(0, -1), vague).map(r => r.reference)).toEqual(["pronoun", "pronoun"]);
  const pronoun = auditBehavior(view([...events.slice(0, -1), vague])).review.shelfSequence;
  expect(pronoun.credits).toHaveLength(1);
  expect(pronoun.credits[0]?.hints).toHaveLength(2);
  expect(observerTimeline(view(events)).pairs.some(p => p.label.includes("later credit"))).toBe(true);
});

it("excludes late picks, another visit, another person, an unverified prompt and an unrelated thank-you", () => {
  for (const alt of [{ ...pick, tick: 3 }, { ...pick, reserved: true }, { ...pick, place: "elsewhere" }, { ...pick, agent: "B" }])
    expect(review(alt, notice, heard, shown, thanks)).toEqual([]);
  expect(review(pick, { ...pick, tick: 2, kind: "arrive" }, notice, heard, shown, thanks)).toEqual([]);
  for (const rest of [[heard], [shown], [heard, { ...shown, text: "nothing" }], [{ ...heard, band: "gist" }, shown]])
    expect(review(pick, notice, ...rest, thanks)).toEqual([]);
  for (const alt of [{ ...thanks, to: "C" }, { ...thanks, text: "Thanks for finding the eggs." }, { ...thanks, text: "I already have milk." }])
    expect(review(pick, notice, heard, shown, alt)[0]?.credited).toBeNull();
});
