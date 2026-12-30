import { expect, it } from "vitest";
import { auditBehavior, bodyRecorder, buildBehaviorTrace, observerTimeline } from "./index.ts";

const word = "We might need some more apples when we get back.";
const say = { tick: 1, agent: "A", kind: "say", to: "B", place: "passing:stairs", line: "L", estimatedSpeechSec: 4, text: word };
const got = { tick: 5, agent: "B", kind: "heard", line: "L", text: word, band: "clear" };
type Raw = Record<string, unknown>;
const walking = (id: string, x: number, y = 0) => ({ id, activity: "walking", to: "corner", at: [x, y, 1, 0] });
function trace(move: (tick: number) => Raw, events: Raw[] = [say, got], step = 1) {
  const body = bodyRecorder({ events, step });
  for (let tick = 0; tick < 7; tick++)
    body.ingest({ tick, agents: [walking("A", 0), move(tick), walking("C", 2)] });
  return buildBehaviorTrace({ worldEvents: events, durationSec: 7 * step, simSecondsPerTick: step, body: body.record });
}
const distances = (input: ReturnType<typeof trace>) => auditBehavior(input).conversation.passingHearing;

it("checks all samples before the estimated end and excludes later separation and unrelated walkers", () => {
  const run = trace(t => walking("B", t >= 5 ? 20 : 2));
  expect(run.body?.passingDistances).toHaveLength(4);
  expect(distances(run)).toMatchObject({ clear: 1, complete: 1, review: [], rows: [{ status: "within range", samples: 4 }] });
  const event = trace(t => walking("B", t === 3 ? 5 : 2));
  expect(distances(event).review).toMatchObject([{ line: "L", agent: "A", listener: "B", status: "outside clear speech",
    startM: 2, firstOutsideM: 5, earlier: 1, t: 3, outsideAfterSec: 2 }]);
  expect(observerTimeline(event).pairs.some(p => p.label.includes("outside clear speech"))).toBe(true);
  const high = trace(t => walking("B", 1, t === 1 ? 3 : 0));
  expect(distances(high).review).toMatchObject([{ status: "outside encounter", outsideAfterSec: 0 }]);
  expect(distances(trace(() => walking("B", 7))).review[0]?.status).toBe("outside encounter");
});

it("respects the sampling interval, voice level and a correctly interrupted receipt", () => {
  const move = (t: number) => walking("B", t < 2 ? 1 : 6);
  expect(distances(trace(move, [say, { ...got, tick: 3 }], 2)).review).toMatchObject([{ outsideAfterSec: 2, samples: 2 }]);
  expect(distances(trace(move, [{ ...say, volume: "shout" }, got])).review).toEqual([]);
  expect(distances(trace(move, [say, { ...got, band: "partial", interrupted: true, tick: 2, text: "We might ..." }])))
    .toMatchObject({ clear: 0, rows: [{ status: "partial", samples: 1 }], review: [] });
});

it("leaves missing, inconsistent and unmeasured geometry unknown", () => {
  for (const bad of [{}, { at: [NaN, 0, 1] }, { at: [0, 0] }, { ...walking("B", 1), vehicleId: "bus" }, { ...walking("B", 1), place: "home" }]) {
    const run = trace(t => t === 2 ? { id: "B", ...bad } : walking("B", 1));
    expect(distances(run)).toMatchObject({ clear: 1, complete: 0, rows: [{ status: "unknown", samples: 3 }], review: [] });
  }
  const far = () => walking("B", 10);
  expect(distances(trace(far, [say, say, got])).review).toEqual([]);
  expect(distances(trace(far, [{ ...say, place: "flat" }, got])).rows).toEqual([]);
  expect(distances(trace(far, [{ ...say, estimatedSpeechSec: undefined }, got])).rows[0]?.status).toBe("unknown");
  expect(distances(trace(far, [{ ...say, volume: "other" }, got])).rows[0]?.status).toBe("unknown");
});
