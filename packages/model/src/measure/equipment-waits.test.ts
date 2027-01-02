import { expect, it } from "vitest";
import { buildBehaviorTrace } from "./index.ts";
import { equipmentWaits } from "./equipment-waits.ts";

const at = (tick: number, kind: string, fields: Record<string, unknown> = {}) =>
  ({ tick, kind, place: "flat", room: "living room", agent: "a", ...fields });
const task = at(1, "home-action", { agent: "b", action: "play", prop: "cello case", taskId: "practice" });
const notice = "Inés is using the cello case to play.";
const seen = at(4, "wake", { visibleTasks: ["practice"], text: notice });
const choice = at(4, "verb", { verb: "wait", ok: true, params: { for: "Cello case." } });
const release = { ...task, kind: "task_end", tick: 10, status: "completed" };
const ended = "Inés stopped using the cello case.";
const next = at(18, "wake", { text: ended, visibleTasks: [] });
const observe = (...events: Record<string, unknown>[]) => equipmentWaits(buildBehaviorTrace({
  simSecondsPerTick: 1, durationSec: 22, worldEvents: [at(0, "arrive"), task, ...events],
}));

it("checks the next prompt against a named shared object, without treating its release as a lasting fact", () => {
  const active = { ...task, tick: 10, taskId: "again" };
  const conflict = { ...next, text: "The cello case is free. " + notice, visibleTasks: ["again"] };
  expect(observe(seen, choice, release, active, conflict)).toMatchObject({ named: 1, rows: [{
    status: "after-release", other: "b", prop: "cello case", afterSec: 8, inUse: true, saysFree: true, saysStopped: false,
  }] });
  expect(observe(seen, choice, release, active, { ...conflict, text: ended + " " + notice }).rows[0])
    .toMatchObject({ inUse: true, saysFree: false, saysStopped: true });
  expect(observe(seen, choice, release, { ...next, tick: 10 }).rows[0]).toMatchObject({ afterSec: 0, inUse: false });
  expect(observe(seen, choice, { ...next, tick: 10 }, release).rows[0]).toMatchObject({ status: "intervening", afterSec: null });
});

it("requires visible active work, its actual description and the right room and prop", () => {
  for (const missing of [{ text: "" }, { visibleTasks: [] }, { place: "next door" }, { room: "kitchen" }]) {
    expect(observe({ ...seen, ...missing }, choice, release, next)).toEqual({ named: 1, rows: [] });
  }
  expect(observe(seen, { ...choice, params: { for: "case" } }, release)).toEqual({ named: 0, rows: [] });
  expect(observe(seen, release, { ...choice, tick: 11 }, next).rows).toEqual([]);
  expect(observe(seen, choice, release, release, next).rows).toEqual([]);
});

it("reports movement, a replacement choice and observation boundaries separately", () => {
  expect(observe(seen, choice, at(5, "go"), release, next).rows[0]?.status).toBe("left-or-replaced");
  expect(observe(seen, choice, { ...choice, tick: 6 }, release, next).rows[0]?.status).toBe("left-or-replaced");
  expect(observe(seen, choice).rows[0]?.status).toBe("cutoff-before");
  expect(observe(seen, choice, release).rows[0]?.status).toBe("cutoff-after");
  expect(observe(seen, choice, release, { ...next, room: "kitchen" }).rows[0]?.status).toBe("elsewhere");
  expect(observe(seen, choice, release, { ...next, text: undefined }).rows[0]?.saysFree).toBeNull();
});
