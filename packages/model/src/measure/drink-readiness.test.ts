import { expect, it } from "vitest";
import { auditBehavior, buildBehaviorTrace, observerTimeline } from "./index.ts";
import { drinkClaim } from "./drink-readiness.ts";

const start = { tick: 1, agent: "pat", place: "flat", taskId: "1", action: "make coffee", thing: "kettle", kind: "used", durationSec: 75 };
const finish = { ...start, kind: "task_end", tick: 76, status: "completed" };
const say = { tick: 76, agent: "alex", place: "flat", kind: "say", text: "Morning. Coffee's ready\u2014want a cup?" };
const trace = (...worldEvents: Record<string, unknown>[]) => buildBehaviorTrace({ worldEvents, simSecondsPerTick: 1, durationSec: 1500 });
const check = (...data: Record<string, unknown>[]) => auditBehavior(trace(...data)).review.drinkReadiness[0];

it("separates a readiness claim from a question, a condition or a different person's state", () => {
  expect(drinkClaim("¿Te apetece un café? Ya casi está listo.")).toEqual({ drink: "coffee", wording: "nearly" });
  expect(drinkClaim("El café ya está listo.")).toEqual({ drink: "coffee", wording: "ready" });
  expect(drinkClaim("Coffee ready when you are.")).toEqual({ drink: "coffee", wording: "ready" });
  expect(drinkClaim("Kettle's almost done.")).toMatchObject({ drink: "kettle", wording: "nearly" });
  for (const words of ["Coffee ready?", "Coffee's almost ready?", "Coffee's ready for me?", "When the tea is ready.",
    "Soon as the mate’s ready.", "I’ll make you some coffee.", "I'd be ready for coffee.", "Coffee's not ready.",
    "¿Té o café? Ya casi está listo.", "¿Te paso el plato? Ya casi está listo.", "Are you done with your coffee?"])
    expect(drinkClaim(words), words).toBeUndefined();
});

it("keeps same-tick order, actor, beverage and place distinct, and never assumes a prepared cup remains", () => {
  expect(check(start, finish, say)).toMatchObject({ preparation: "completed", by: "pat" });
  expect(check(start, say, finish)).toMatchObject({ preparation: "unverified", ended: null });
  expect(check(start, { ...say, tick: 75 }, finish)).toMatchObject({ preparation: "underway", ended: null });
  expect(check(start, { ...finish, tick: 65, status: "interrupted" }, say)?.preparation).toBe("interrupted");
  expect(check(start, finish, { ...say, text: "I made coffee." })?.preparation).toBe("not seen");
  expect(check(start, finish, { ...say, text: "No yerba left, so I made coffee.", agent: "pat" })?.preparation).toBe("completed");
  expect(check(start, finish, { ...say, text: "Mate’s ready." })?.preparation).toBe("not seen");
  expect(check(start, finish, { ...say, place: "home" })?.preparation).toBe("not seen");
  expect(check(start, finish, { ...say, tick: 977 })).toMatchObject({ preparation: "not seen", observedBeforeSec: 900 });
  expect(check(start, { ...finish, tick: 50 }, say)?.preparation).toBe("unverified");
  expect(check(start, finish, { ...say, kind: "phone" })).toBeUndefined();
});

it("keeps plans separate, showing the remaining opportunity even when no one starts work", () => {
  const t = trace({ ...say, tick: 1400, text: "I'll make us some coffee first." },
    { ...say, tick: 1480, text: "¡Claro! Voy a preparar un café para ti y Alma." });
  const audit = auditBehavior(t);
  expect(audit.review.drinkReadiness).toEqual([]);
  expect(audit.review.taskMentions).toMatchObject([
    { activity: "make coffee", attempts: [], observedAfterSec: 100 }, { activity: "make coffee", attempts: [], observedAfterSec: 20 }]);
  expect(observerTimeline(t).pairs.some(r => r.label.includes("no matching start seen in 20s"))).toBe(true);
});
