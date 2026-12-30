import { expect, it } from "vitest";
import { buildBehaviorTrace } from "./behavior-trace.ts";
import { portionEvidence } from "./portion-evidence.ts";
import { TRACE_METRICS } from "./behavior-invariants.ts";

const make = (tick: number, kind: string, more: Record<string, unknown> = {}) =>
  ({ tick, kind, place: "flat", agent: "a", room: "kitchen", ...more });
const view = (tick: number, count = 1) => make(tick, "wake", { agent: "b",
  text: "Kitchen pantry: low on flour, " + count + " prepared portion(s) ready to eat at the table." });
const task = (taskId: string, action: string, prop: string, durationSec: number) => ({ taskId, action, prop, durationSec });
const cook = task("make", "cook", "stove", 30);
const eat = task("meal", "eat", "table", 100);
const stock = (t: number, taskId: string, item: string, remaining: number, action = "pantry-consumed") =>
  make(t, "pantry", { taskId, homeId: "flat", action, item, remaining });
const ready = [make(0, "used", cook), make(30, "task_end", { ...cook, status: "completed" }),
  stock(30, "make", "eggs", 2), stock(30, "make", "eggs", 1, "pantry-prepared")];
const issued = make(33, "used", { ...eat, ingredient: "prepared" });
const stop = make(133, "task_end", { ...eat, status: "completed" });
const taken = stock(133, "meal", "prepared", 0);
const observe = (...rows: ReturnType<typeof make>[]) =>
  buildBehaviorTrace({ worldEvents: [...ready, ...rows], durationSec: 150, simSecondsPerTick: 1 });

it("validates free portions in the actual prompt order even within a tick", () => {
  const trace = observe(view(33), issued, view(33), stop, taken, view(140));
  const p = portionEvidence(trace);
  expect(p.displays).toMatchObject([
    { listed: 1, available: 1, excess: false }, { listed: 1, available: 0, held: [{ agent: "a" }], excess: true, confirmed: true },
    { available: 0, held: [], excess: true, confirmed: true },
  ]);
  expect(TRACE_METRICS["task-integrity"](trace)).toMatchObject({ ok: false, violations: 2 });
});

it("marks an earlier claim inferred from a later charge for review and ignores unrelated remarks and homes", () => {
  const trace = observe(make(33, "used", eat), view(35), { ...view(36), place: "other" },
    make(37, "wake", { text: "Someone said: Kitchen pantry: 1 prepared portion(s) ready to eat at the table." }), stop, taken);
  const p = portionEvidence(trace);
  expect(p.displays).toMatchObject([{ available: 0, excess: true, confirmed: false }, { available: null, excess: false }]);
  expect(p.errors).toEqual([]);
});

it("keeps reservations beyond cutoff and returns untouched servings when canceled", () => {
  const t = observe(issued, make(33, "task_end", { ...eat, status: "interrupted" }), view(34),
    make(130, "used", { ...eat, taskId: "later", ingredient: "prepared" }));
  expect(portionEvidence(t).errors).toEqual([]);
  expect(portionEvidence(t).displays[0]?.available).toBe(1);
  expect(portionEvidence(observe(issued, make(60, "task_end", { ...eat, status: "interrupted" }))).errors.length).toBeGreaterThan(0);
});

it("rejects a missing, duplicated, late, substituted or misdirected effect and an impossible balance", () => {
  const t = observe(issued, stop, taken);
  expect(portionEvidence(t).errors).toEqual([]);
  for (const wrong of [[], [taken, taken], [stock(134, "meal", "prepared", 0)], [stock(133, "meal", "bread", 0)],
    [{ ...taken, homeId: "other" }], [stock(133, "meal", "prepared", 1)], [stock(133, "orphan", "prepared", 0)]]) {
    expect(portionEvidence(observe(issued, stop, ...wrong)).errors.length).toBeGreaterThan(0);
  }
});
