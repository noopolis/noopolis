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

it("distinguishes a duration from wall time and checks the exact reminder through an intervening signal", () => {
  const chosen = wait(9, "1 min");
  const earlier = { ...ask(32, "+60s", "Earlier you chose to wait for 60s. 37s left."), timing: { source: "signal", lateSec: 0 } };
  const later = ask(69, "+60s", "Kitchen.\nEarlier you chose to wait for 60s. Time is up.");
  const r = audit(chosen, earlier, later);
  expect(r.rows).toEqual([]);
  expect(r.durations).toMatchObject([{ seconds: 60, firstAfterSec: 23, early: 1, shownEarly: 1,
    earlyOriginsKnown: 1, earlySignals: 1, status: "prompt", afterSec: 0, atDue: "shown" }]);
  expect(audit(chosen, { ...earlier, tick: 31 }, { ...later, waitClock: "+30s" }).durations[0])
    .toMatchObject({ conflicts: 1, atDue: "mismatch" });
  expect(observerTimeline(trace(chosen, earlier, later)).pairs.some(x => x.label.includes("timed wait for 60s"))).toBe(true);
});

it("keeps durations with no prompt, a changed plan and interrupted or repeated decisions separate", () => {
  const events = [wait(2, "a minute"), wait(7, "60s"), wait(8, "30 sec"), wait(10, "08:02"), wait(15, "for 4 minutes")];
  expect(audit(...events).durations.map(r => r.status)).toEqual(["repeated", "replaced", "replaced", "cutoff-before-due"]);
  expect(audit(wait(1, "2 min")).durations[0]).toMatchObject({ status: "cutoff-after-due", observedAfterSec: 59, firstAfterSec: null });
  expect(audit(wait(1, "an hour"), { tick: 6, kind: "sleep", agent: "p" }).durations[0]?.status).toBe("sleep");
  for (const reason of ["0 min", "10 min after Fred", "2 days", "as", "am", "1.5 min", "soon", "25hr", "10:01"])
    expect(audit(wait(2, reason)).durations, reason).toEqual([]);
});

it("recognizes the older structured ending without searching conversations for reminder text", () => {
  const chosen = wait(0, "08:01");
  const line = "Earlier you chose to wait until 08:01.";
  const menu = "Actions here include go → kitchen / hall.";
  const where = "Now at Rosa’s flat / hall. Awake and in sight within speaking range: Ada.";
  const alone = "Now at Outside. No one awake in sight within speaking range. Distant contacts need a message.";
  const block = [line, menu, where].join("\n");
  const r = audit(chosen, ask(1, "08:01", block), ask(2, "08:01", line + "\n" + alone),
    ask(3, "08:01", "Ada said “" + block + "”"), ask(4, "08:01", line + "\nAnother line.\n" + where),
    ask(5, "08:01", line + "\nNow at 08:01."), { ...ask(6, "08:01", block), waitTomorrow: false });
  expect(r.rows[0]).toMatchObject({ shownEarly: 2, conflicts: 4 });
  const done = "Earlier you chose to wait for 80s. Time is up.";
  expect(audit(wait(0, "80s"), ask(80, "+80s", [done, menu, alone].join("\n"))).durations[0]?.atDue).toBe("shown");
});

it("separates a valid old reminder from evidence that tomorrow was explicit", () => {
  const w = wait(15, "07:30"), old = ask(16, "07:30");
  const next = { ...ask(17, "07:30", "Earlier you chose to wait until 07:30 tomorrow."), waitTomorrow: true };
  const r = audit(w, old, next, { ...next, tick: 18, waitTomorrow: false }, { ...old, tick: 19, waitTomorrow: true });
  expect(r.rows[0]).toMatchObject({ nextDay: true, shownEarly: 2, markedTomorrow: 1, conflicts: 2 });
  expect(audit(wait(0, "08:30"), { ...ask(5, "08:30"), waitTomorrow: true }).rows[0]?.conflicts).toBe(1);
  expect(observerTimeline(trace(w, next)).pairs.some(p => p.label.includes("timed wait until next day"))).toBe(true);
});
