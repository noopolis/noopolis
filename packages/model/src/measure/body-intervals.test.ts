import { expect, it } from "vitest";
import { buildBehaviorTrace } from "./behavior-trace.ts";
import { bodyCoverage } from "./body-intervals.ts";
import type { BodySpan } from "./behavior-types.ts";

const frame = (begin: number, end: number, activity: string): BodySpan => ({
  agent: "p", place: "flat", room: "kitchen", activity, taskId: "", sleeping: false, begin, end,
});
const subject = (spans: BodySpan[]) => buildBehaviorTrace({ worldEvents: [
  { tick: 0, kind: "arrive", agent: "p", place: "flat" },
], durationSec: 11, simSecondsPerTick: 2, body: { frames: 6, spans } });

it("agrees with per-tick counts for all pairs of intervals on six frames, including nesting and adjacency", () => {
  const cases: [number, number][] = [];
  for (let a = 0; a < 6; a++) for (let b = a + 1; b <= 6; b++) cases.push([a, b]);
  for (const [a, b] of cases) for (const [c, d] of cases) {
    const first = frame(a, b, "one"), next = frame(c, d, "two");
    const spans = [first, next, { ...first, agent: "q", begin: 0, end: 6 }];
    const observed = bodyCoverage(subject(spans));
    const known = observed.trace.body?.spans ?? [];
    let valid = 0;
    for (let i = 0; i < 6; i++) {
      const row = (s: BodySpan) => s.agent === "p" && s.begin <= i && i < s.end;
      const matches = spans.filter(row);
      expect(known.filter(row).map(s => s.activity)).toEqual(matches.length === 1 ? matches.map(m => m.activity) : []);
      if (matches.length === 1) valid++;
    }
    expect(observed.incomplete).toEqual(valid === 6 ? [] : [{ agent: "p", frames: valid }]);
    expect(known.filter(s => s.agent === "q")).toEqual([spans[2]]);
  }
});

it("does not replay an invalid interval or treat the middle of a triple overlap as unique", () => {
  const span = frame(0, 6, "one");
  const duplicate = frame(2, 5, "hidden");
  const trace = subject([span, duplicate, duplicate, frame(3, 4, "also hidden"), frame(2, 9, "past cutoff"),
    frame(-1, 5, "negative"), frame(0.5, 3, "fraction")]);
  const observed = bodyCoverage(trace);
  expect(observed.incomplete).toEqual([{ agent: "p", frames: 3 }]);
  expect(observed.trace.body?.spans).toEqual([frame(0, 2, "one"), frame(5, 6, "one")]);
  expect(trace.body?.spans[0]?.end).toBe(6);
});
