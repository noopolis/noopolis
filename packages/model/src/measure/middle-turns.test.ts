import { expect, it } from "vitest";
import { middleTurns } from "./middle-turns.ts";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";

const line = (speaker: string, start: number, end: number, words = 3, room = "r") =>
  ({ speaker, start, end, words, room, id: speaker + String(start) });
const a = line("a", 0, 4, 9), b = line("b", 5, 6), c = line("a", 7, 12, 9);

it("distinguishes non-overlap from both an instantaneous and an overlapping annotation", () => {
  const count = (...input: typeof a[]) => middleTurns(input, null).recorded;
  expect(count(a, b, c)).toMatchObject({ separate: { n: 1, brief: 1 }, margin: { n: 1, brief: 1 } });
  expect(count({ ...a, end: 5 }, b, c)).toMatchObject({ separate: { n: 1 }, margin: { n: 0 } });
  expect(count(a, { ...b, end: 7, words: 4 }, c)).toMatchObject({ separate: { n: 1, brief: 0 }, margin: { n: 0 } });
  expect(count(a, { ...b, end: 8 }, c).overlap).toEqual({ n: 1, brief: 1 });
  expect(count(a, { ...b, end: 5 }, c)).toMatchObject({ unresolved: { n: 1 }, separate: { n: 0 } });
  expect(count(line("c", -2, 8), a, b, c).overlap).toEqual({ n: 1, brief: 1 });
  expect(count(line("c", -2, 8, 4, "other"), a, b, c).overlap.n).toBe(0);
});

it("keeps estimated endings separate from recorded endings and requires both prompt links", () => {
  const first = { ...a, estimatedSpeechSec: 7 }, middle = { ...b, estimatedSpeechSec: 1 };
  const links = new Map([[b.id, [a.id]], [c.id, [b.id]]]);
  const result = middleTurns([first, middle, c], null, links);
  expect(result).toMatchObject({ all: { n: 1, brief: 1 }, linked: { n: 1 }, recorded: { linkedSeparate: { n: 1 } },
    modeled: { linkedSeparate: { n: 0 }, overlap: { n: 1 } } });
  links.delete(c.id);
  expect(middleTurns([a, b, c], null, links)).toMatchObject({ linked: { n: 0 }, modeled: { unknown: { n: 1 } } });
  const missing = { speaker: "earlier", start: -50, words: 5, room: "r" };
  expect(middleTurns([missing, a, b, c], null).recorded.unknown.n).toBe(1);
});

it("uses the last segment of a joined turn at each boundary and preserves voices, rooms and ties", () => {
  const fragment = line("b", 6, 6.5, 1);
  const links = new Map([[b.id, [a.id]], [c.id, [fragment.id]]]);
  expect(middleTurns([a, b, fragment, c], null, links).all.n).toBe(0);
  const joined = middleTurns([a, b, fragment, c], 6, links);
  expect(joined.rows).toMatchObject([{ t: 5, next: 7, words: 4, linked: true, recorded: "separate" }]);
  expect(joined.all).toEqual({ n: 1, brief: 0 });
  expect(middleTurns([a, b, { ...c, room: "other" }], null).all.n).toBe(0);
  expect(middleTurns([a, b, line("c", 5, 6), c], null).all.n).toBe(0);
  expect(middleTurns([a, b, line("a", 35, 39)], null).all.n).toBe(1);
  expect(middleTurns([a, b, line("a", 36, 39)], null).all.n).toBe(0);
  expect(middleTurns([a, b, { ...c, words: 0 }], null).all.n).toBe(0);
  expect(() => middleTurns([c, a], 6)).toThrow();
  expect(() => middleTurns([a, b], -1)).toThrow();
});

it("traces receipt of both lines while keeping private material out of the chart", () => {
  const events = [a, b, c].flatMap((row, i, rows) => {
    const prev = rows[i - 1], agent = row.speaker, tick = row.start;
    const hear = prev ? [{ tick, agent, kind: "heard", band: "clear", line: prev.id, as: "Friend" }] : [];
    return [...hear, { agent, tick, kind: "wake", heardLines: prev ? [prev.id] : [], text: "PRIVATE Friend said: “All right.”" },
      { agent, tick, kind: "say", text: "All right.", line: row.id, estimatedSpeechSec: row.end - tick, room: "bedroom", place: "flat" }];
  });
  const trace = buildBehaviorTrace({ worldEvents: events, simSecondsPerTick: 1, durationSec: 40 });
  const audit = auditBehavior(trace);
  expect(audit.conversation.middleTurns[0]).toMatchObject({ all: { n: 1 }, modeled: { linkedSeparate: { n: 1, brief: 1 } },
    recorded: { unknown: { n: 1 } } });
  const summary = observerTimeline(trace).summary.middleTurns;
  expect(summary[1]?.modeled.separate).toEqual({ n: 1, brief: 1 });
  expect(JSON.stringify(summary)).not.toMatch(/PRIVATE|All right/);
});
