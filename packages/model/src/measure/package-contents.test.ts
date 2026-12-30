import { expect, it } from "vitest";
import { pantryUnitsPerPackage } from "../behavior/pantry.ts";
import { auditBehavior, buildBehaviorTrace } from "./index.ts";

function unpack(packages: number, credits: number[], flour = 2) {
  const taskId = "unpack", homeId = "flat";
  const event = (tick: number, kind: string, data: Record<string, unknown>) =>
    ({ tick, kind, place: homeId, agent: "a", room: "kitchen", taskId, ...data });
  const work = { action: "unpack groceries", prop: "table", durationSec: 2 };
  const label = "half-dozen eggs";
  const stock = (sourceLabel: string, item: string, added: number) =>
    event(3, "pantry", { action: "pantry-restocked", sourceLabel, item, added, homeId });
  return auditBehavior(buildBehaviorTrace({ durationSec: 5, simSecondsPerTick: 1, worldEvents: [
    event(0, "arrive", {}), event(1, "used", work), event(3, "task_end", { ...work, status: "completed", expectsUnpack: true }),
    ...credits.map(n => stock(label, "eggs", n)), stock("wheat flour", "flour", flour),
    event(3, "unpacked", { tracksStock: true, goods: [{ label, count: packages }, { label: "wheat flour", count: 2 }] }),
  ] })).storage;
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
