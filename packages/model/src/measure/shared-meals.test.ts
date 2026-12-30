import { expect, it } from "vitest";
import { sharedMeals } from "./shared-meals.ts";
import { buildBehaviorTrace, type BodySpan } from "./index.ts";

it("counts exact simultaneous eating without summing people, bridging a gap or assuming a visitor ate", () => {
  const t = buildBehaviorTrace({ worldEvents: [], durationSec: 100, simSecondsPerTick: 5 });
  const eat = (agent: string, begin: number, end: number, rest?: Partial<BodySpan>): BodySpan =>
    ({ agent, begin, end, place: "flat", room: "kitchen", activity: "eat table", sleeping: false, taskId: agent, ...rest });
  t.body = { frames: 20, spans: [
    eat("a", 1, 12), eat("b", 2, 6), eat("b", 7, 14), eat("visitor", 3, 5, { activity: "read" }),
    eat("c", 5, 7), eat("n", 1, 12, { room: "bedroom" }), eat("x", 1, 12, { sleeping: true }),
  ] };
  const meals = sharedMeals(t);
  expect(meals.sharedSec).toBe(50);
  expect(meals.allPresentEatingSec).toBe(40);
  expect(meals.intervals.find(i => i.eaters.length === 3)?.seconds).toBe(5);
  expect(meals.intervals.every(i => !i.eaters.includes("visitor"))).toBe(true);
  expect(sharedMeals({ ...t, body: { frames: 0, spans: [] } }).intervals).toEqual([]);
});
