import { expect, it } from "vitest";
import { pantryUnitsPerPackage } from "../behavior/pantry.ts";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

function recording(packages: number, credits: number[], flour = 2, staple = "eggs") {
  const taskId = "unpack", homeId = "flat";
  const event = (tick: number, kind: string, data: Record<string, unknown>) =>
    ({ tick, kind, place: homeId, agent: "a", room: "kitchen", taskId, ...data });
  const work = { action: "unpack groceries", prop: "table", durationSec: 2 };
  const label = "half-dozen eggs";
  const stock = (sourceLabel: string, item: string, added: number) =>
    event(3, "pantry", { action: "pantry-restocked", sourceLabel, item, added, homeId });
  return buildBehaviorTrace({ durationSec: 5, simSecondsPerTick: 1, worldEvents: [
    event(0, "arrive", {}), event(1, "used", work), event(3, "task_end", { ...work, status: "completed", expectsUnpack: true }),
    ...credits.map(n => stock(label, staple, n)), stock("wheat flour", "flour", flour),
    event(3, "unpacked", { tracksStock: true, goods: [{ label, count: packages }, { label: "wheat flour", count: 2 }] }),
  ] });
}

function unpack(packages: number, credits: number[], flour = 2) {
  return auditBehavior(recording(packages, credits, flour)).storage;
}

it("credits pantry contents without multiplying retail counts and checks each product independently", () => {
  expect(unpack(1, [1])).toMatchObject({ verified: 0, rows: [{ status: "conflict", unpackedUnits: 3,
    expectedUnits: 8, pantryUnits: 3, conversions: [{ packages: 1, expected: 6, credited: 1 }, { expected: 2, credited: 2 }] }] });
  expect(unpack(1, [1], 7).errors).toHaveLength(1);
  expect(unpack(1, [6])).toMatchObject({ verified: 1, rows: [{ unpackedUnits: 3, expectedUnits: 8, pantryUnits: 8 }] });
  expect(unpack(2, [6, 6])).toMatchObject({ verified: 1, rows: [{ unpackedUnits: 4, expectedUnits: 14, pantryUnits: 14 }] });
  expect(unpack(2, [12]).verified).toBe(1);
  expect(unpack(2, [6, 6, 6]).verified).toBe(0);
});

it("only converts unambiguous retail counts and never reads brand numbers or weights as serving counts", () => {
  for (const name of ["Half-dozen eggs", "half a dozen eggs", "half‑dozen eggs", "6 eggs"]) expect(pantryUnitsPerPackage(name)).toBe(6);
  for (const name of ["one dozen eggs", "12 eggs", "dozen eggs"]) expect(pantryUnitsPerPackage(name)).toBe(12);
  for (const name of ["eggs", "egg", "egg noodles", "2 dozen rolls", "Taragüi yerba 500g", "Pureza 0000 flour",
    "12 eggs returned", "half a dozen eggshells"]) expect(pantryUnitsPerPackage(name)).toBe(1);
});

it("places the incorrect product at its unpack time without adding a body conflict", () => {
  const timeline = observerTimeline(recording(1, [1]));
  expect(timeline.summary.bodyErrors).toBe(0);
  expect(timeline.minutes[0]?.pantryConflicts).toMatchObject([{ agent: "a", clock: "00:00:03",
    explanation: expect.stringContaining("half-dozen eggs expected 6 pantry units, credited 1") }]);
  expect(timeline.pairs.find(row => row.label.includes("half-dozen eggs 1/6"))?.first.clock).toBe("00:00:03");
  expect(observerTimeline(recording(1, [6])).minutes[0]?.pantryConflicts).toEqual([]);
  expect(observerTimeline(recording(1, [6], 2, "bread")).minutes[0]?.pantryConflicts[0]?.explanation)
    .toContain("stored as bread, expected eggs");
});
