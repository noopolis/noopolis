import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { TRACE_METRICS } from "./behavior-invariants.ts";

const here = { place: "flat", room: "living room", agent: "a" };
const work = { ...here, tick: 1, kind: "used", prop: "window", action: "applaud", durationSec: 60, taskId: "clap" };
const end = { ...work, tick: 61, kind: "task_end", status: "completed" };
const offer = { ...here, tick: 15, kind: "hand", to: "b", item: "cup of tea", transferId: "tea" };
const take = { ...here, tick: 17, kind: "take", agent: "b", from: "a", item: "cup of tea", transferId: "tea" };
const drop = { ...offer, kind: "leave-item", to: "" };
const drink = { ...here, tick: 18, kind: "verb", verb: "use", params: { thing: "cup of tea", action: "drink" }, ok: true };
const scene = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({
  durationSec: 65, simSecondsPerTick: 1, worldEvents: [{ ...here, tick: 0, kind: "arrive" }, ...worldEvents] });

it("separates the offer, pickup and release, even when the hands belong to different people", () => {
  const t = scene(work, { ...work, agent: "b", tick: 2, taskId: "other" }, offer, take,
    end, { ...end, agent: "b", tick: 62, taskId: "other" });
  const a = auditBehavior(t);
  expect(a.activity.handling).toMatchObject([
    { agent: "a", kind: "hand", t: 15 }, { agent: "a", kind: "release", t: 17 }, { agent: "b", kind: "take", t: 17 },
  ]);
  expect(a.activity.errors).toHaveLength(3);
  expect(TRACE_METRICS["task-integrity"]?.(t).ok).toBe(false);
  expect(observerTimeline(t).pairs.some(p => p.label.includes("both hands in use"))).toBe(true);
});

it("does not revive an earlier offer after using both hands, or kill a deposit", () => {
  const give = { ...offer, tick: 0 };
  const pickup = { ...take, tick: 63 };
  expect(auditBehavior(scene(give, work, end, pickup)).transfers.inconsistent).toHaveLength(1);
  expect(auditBehavior(scene({ ...give, kind: "leave-item", to: "" }, work, { ...take, from: "" }, end))
    .transfers.records[0]?.status).toBe("received");
  expect(auditBehavior(scene({ ...give, tick: 1 }, { ...work, agent: "b" }, { ...end, agent: "b" }, pickup))
    .transfers.records[0]?.status).toBe("received");
});

it("uses actual action boundaries, excludes attempts, and keeps unobserved endings unknown", () => {
  const cancel = { ...end, tick: 15, status: "interrupted" };
  for (const events of [[work, cancel, drop], [work, { ...offer, tick: 61 }, end],
    [work, { ...drink, ok: false }, end], [work, { ...drink, ok: undefined }, end],
    [{ ...work, taskId: "" }, drop], [{ ...work, durationSec: undefined }, drink],
    [{ ...work, prop: "table", action: "eat" }, drop, drink, { ...end, prop: "table", action: "eat" }]]) {
    expect(auditBehavior(scene(...events)).activity.handling).toEqual([]);
  }
  expect(auditBehavior(scene(work, drop, cancel)).activity.handling).toMatchObject([{ agent: "a", kind: "leave-item" }]);
  expect(auditBehavior(scene(work, drink, end)).activity.handling).toMatchObject([{ kind: "drink" }]);
});
