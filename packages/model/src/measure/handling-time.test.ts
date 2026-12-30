import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { handlingTimes } from "./handling-time.ts";

it("keeps nearby actors and adjacent seconds separate, including on a shifted grid", () => {
  const row = { agent: "a", kind: "put", t: 0.9, item: "milk" } as const;
  const items = [row, { ...row, agent: "b" }, { ...row, t: 1 }, { ...row, t: 1.1, kind: "take" as const }];
  expect(handlingTimes(items)).toMatchObject({ events: 4, bins: 3, histogram: { "1": 2, "2": 1 },
    groups: [{ mixed: true, sameLabel: true }] });
  expect(handlingTimes(items.map(x => ({ ...x, t: x.t + 0.5 })))).toMatchObject({ bins: 2, histogram: { "1": 1, "3": 1 } });
});

const base = { agent: "rosa", tick: 61, place: "home", kind: "take", spot: "door" };
const rows = [
  { ...base, kind: "hand", agent: "other", item: "milk", to: "rosa" },
  { ...base, item: "milk", from: "other" }, { ...base, item: "bread" }, { ...base, item: "cash", count: 53 },
  { ...base, item: "mask", itemId: "copy-2" }, { ...base, kind: "leave-item", spot: "table", item: "mask", itemId: "copy-2" },
  { ...base, kind: "verb", verb: "hand", ok: true }, { ...base, kind: "verb", verb: "take", ok: false },
];
const run = (worldEvents: Record<string, unknown>[], simSecondsPerTick = 1) =>
  buildBehaviorTrace({ worldEvents, durationSec: 360, simSecondsPerTick });

it("counts actual pickups and deposits once, including a pile of change and a direct receipt", () => {
  const trace = run(rows);
  expect(auditBehavior(trace).transfers.handling).toMatchObject({ events: 5, bins: 1, histogram: { "5": 1 }, resolutionSec: 1,
    groups: [{ earlier: 61, t: 61, surfaces: ["home/door", "home/table"], mixed: true, sameLabel: true, sameObject: true }] });
  const link = observerTimeline(trace).pairs.find(p => p.label.includes("pickups or deposits"));
  expect(link?.label).toContain("same object");
  expect(link?.label).toContain("2 named surfaces");
});

it("reports coarse time and distinguishes equal names from identity, including a missing identifier", () => {
  for (const itemId of [undefined, "copy-1"]) {
    const trace = run(rows.map(r => r.kind === "leave-item" ? { ...r, itemId } : r), 5);
    expect(auditBehavior(trace).transfers.handling).toMatchObject({ resolutionSec: 5, groups: [{ sameLabel: true, sameObject: false }] });
  }
});
