import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";
import { observerTimeline } from "./observer-timeline.ts";

const note = "At 09:24 you saw Ana put milk in the basket.";
const sight = { id: "shop-4", note, by: ["ben"] };
const pick = { tick: 3, agent: "ana", place: "market", kind: "pick", section: "dairy", item: "milk", price: 20, sight };
const wake = { tick: 4, agent: "ben", place: "market", kind: "wake", text: note, sightIds: [sight.id] };
const run = (...rows: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents: rows, simSecondsPerTick: 1 });
const report = (...rows: Record<string, unknown>[]) => auditBehavior(run(...rows)).checkout.visibility;

it("links a public basket change only to the next observation of each recorded witness", () => {
  const both = { ...pick, sight: { ...sight, by: ["ben", "carol"] } };
  const result = report({ ...wake, tick: 3 }, both, { ...wake, tick: 3 }, { ...wake, agent: "carol", text: "" },
    { ...wake, tick: 8, agent: "carol" });
  expect(result).toMatchObject({ changes: 1, recorded: 1, shown: 1, rows: [
    { agent: "ana", viewer: "ben", item: "milk", earlier: 3, t: 3, shown: true },
    { viewer: "carol", t: 4, shown: false },
  ] });
  const change = { ...pick, kind: "return-item", sight: { ...sight, note: "Ana put milk back." } };
  const asked = { ...wake, text: change.sight.note };
  const link = observerTimeline(run(change, asked)).pairs.find(p => p.label.includes("basket change"));
  expect(link).toMatchObject({ first: { clock: "00:00:03" }, last: { clock: "00:00:04" } });
});

it("a mention alone, a reused id and a missing or stale observation give no credit", () => {
  for (const x of [{ ...wake, sightIds: [] }, { ...wake, text: "milk" }])
    expect(report(pick, x).rows).toMatchObject([{ shown: false }]);
  for (const x of [{ ...wake, sightIds: undefined }, { ...wake, text: undefined },
    { ...wake, tick: 124 }, { ...wake, place: "flat" }])
    expect(report(pick, x).rows).toMatchObject([{ shown: null }]);
  expect(report(pick).rows).toMatchObject([{ shown: null }]);
  expect(report(pick, wake, { ...pick, tick: 5 }, { ...wake, tick: 6 }).shown).toBe(0);
  for (const bad of [undefined, { ...sight, by: ["ana"] }, { ...sight, by: ["ben", "ben"] }])
    expect(report({ ...pick, sight: bad }, wake)).toMatchObject({ recorded: 0, changes: 1, rows: [] });
  expect(report({ ...pick, sight: { ...sight, by: [] } }, wake)).toMatchObject({ recorded: 1, rows: [] });
});

it("keeps a later prompt, a fresh session and an unlisted viewer separate from first presentation", () => {
  const stray = { ...wake, agent: "carol" };
  const both = report(pick, stray, wake, { ...wake, tick: 19 });
  expect(both.unexpected).toMatchObject([
    { viewer: "carol", reason: "not present" }, { viewer: "ben", reason: "later decision" },
  ]);
  expect(both.shown).toBe(1);
  expect(report(pick, { kind: "session", tick: 4 }, wake).rows).toMatchObject([{ shown: null }]);
  expect(report(pick, { ...wake, sightIds: [sight.id, sight.id] }).shown).toBe(0);
  expect(report(pick, { ...wake, tick: 9, text: note + " " + note, sightIds: [] }).shown).toBe(0);
  expect(report({ ...pick, kind: "verb", verb: "pick", ok: false }, wake).changes).toBe(0);
  expect(report({ ...pick, sight: { ...sight, note: "butter" } }, { ...wake, text: "butter" }).shown).toBe(0);
});
