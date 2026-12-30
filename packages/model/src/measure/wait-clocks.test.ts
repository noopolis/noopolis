import { expect, it } from "vitest";
import { buildBehaviorTrace, observerTimeline } from "./index.ts";
import { waitClocks } from "./wait-clocks.ts";

const wait = (tick: number, goal: string, ok = true) =>
  ({ tick, agent: "p", kind: "verb", verb: "wait", params: { for: goal }, ok });
const ask = (tick: number, goal = "08:01", text = "Kitchen.\nEarlier you chose to wait until " + goal + ".") =>
  ({ tick, agent: "p", kind: "wake", waitClock: goal, text });
const trace = (...events: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents: [
  { tick: 0, minute: 480, agent: "p", kind: "arrive", place: "house" }, ...events,
], durationSec: 180, simSecondsPerTick: 1 });
const audit = (...events: Record<string, unknown>[]) => waitClocks(trace(...events));

it("counts early reminders separately from the next prompt after the target and keeps wait reasons private", () => {
  const events = [ask(1), wait(1, "8:01"), ask(2), wait(2, ""), ask(30), wait(30, "08:03", false), ask(63), wait(63, "Private visitor")];
  expect(audit(...events)).toMatchObject({ waits: 3, named: 2, rows: [
    { early: 2, shownEarly: 2, status: "prompt", afterSec: 3, atDue: "shown" },
  ] });
  const view = observerTimeline(trace(...events));
  expect(JSON.stringify(view)).not.toMatch(/Private visitor|Earlier you chose/);
  expect(view.pairs.find(x => x.label.includes("timed wait"))).toMatchObject({ last: { clock: "08:01:03" } });
});

it("keeps replacements, reaffirmations, sleep and both types of cutoff distinct", () => {
  const w = wait(2, "08:01");
  expect(audit(w, wait(5, "08:01"), wait(6, "08:02"), wait(7, "door")).rows.map(r => r.status))
    .toEqual(["repeated", "replaced", "replaced"]);
  expect(audit(w, { tick: 6, kind: "sleep", agent: "p" }, ask(65)).rows[0]?.status).toBe("sleep");
  expect(audit(wait(15, "08:03")).rows[0]?.status).toBe("cutoff-before-due");
  expect(audit(w, { ...ask(61), agent: "q" }, ask(180)).rows[0]).toMatchObject({ status: "cutoff-after-due", observedAfterSec: 120 });
  expect(audit(wait(4, "08:00"), ask(7, "08:00")).rows[0]?.afterSec).toBe(3);
  expect(audit(wait(4, "8:1"), wait(5, "24:00"), wait(6, "12:72")).rows).toEqual([]);
});

it("does not count a quotation, clock stamp, absent prompt or incorrect attribution as proof", () => {
  expect(audit(wait(0, "08:01"),
    ask(10, "08:01", "A said: “Earlier you chose to wait until 08:01.”"),
    ask(11, "08:02"), { ...ask(12), waitClock: undefined },
    { tick: 20, agent: "p", kind: "wake" },
    ask(61, "08:01", "08:01. Quiet here.")).rows[0])
    .toMatchObject({ early: 4, conflicts: 2, unmarkedEarly: 1, unknownEarly: 1, shownEarly: 0, atDue: "mismatch" });
});

it("uses the next clock occurrence at midnight", () => {
  const t = buildBehaviorTrace({ simSecondsPerTick: 1, durationSec: 135, worldEvents: [
    { ...wait(0, "00:01"), minute: 1439 }, ask(55, "00:01"), ask(128, "00:01"),
  ] });
  expect(waitClocks(t).rows[0]).toMatchObject({ shownEarly: 1, afterSec: 8, atDue: "shown" });
});
