// A whole Amsterdam day, run headlessly: everyone who sets out gets where they are going, and nobody stands still on
// the way except at a stop for a vehicle that is coming. A resident boxed in by a family member in a small bedroom,
// or by a colleague beside their seat, stops making progress and never arrives.
import assert from "node:assert/strict";
import { test } from "vitest";
import { parse } from "yaml";
import { engineModule, prepareSession } from "../live/index.ts";
import type { LiveSession, SessionInput } from "../live/index.ts";
import { amsterdamSociety } from "./amsterdam-society.ts";

// Fifteen simulated minutes, at five seconds a tick.
const STILL = 180;

function must<T>(value: T | null | undefined, label: string): T {
  if (value === undefined || value === null) throw Error("Expected " + label);
  return value;
}

interface Services { services: Record<string, { stops: { travel_ticks: number; dwell_ticks: number }[] }> }

test("an Amsterdam day: every trip arrives, and none stands still for long but to wait for a vehicle on its way", async () => {
  // Exercise all 63 named residents across the full 24-hour day; the 2,000-member statistical crowd added in aff6c1f
  // is verified separately in live-population.test.ts so this full-day sweep stays within the test budget.
  const society = amsterdamSociety();
  delete society.population;
  const input = must(prepareSession(society).input, "a session input");
  const { services }: Services = parse(input.world);
  // A rider waits at most a lap and a half of the line: the vehicle is always on its way round.
  const lap = new Map(Object.entries(services).map(([id, line]) => [id, line.stops.reduce((sum, s) => sum + s.travel_ticks + s.dwell_ticks, 0)]));
  // The bundled browser engine, loaded from its module text the way the worker runs it.
  const engine: { createSession(input: SessionInput): LiveSession } =
    await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const session = engine.createSession(input);
  const open = new Map<string, { since: number; progress: number; stage: string }>(), stalls: string[] = [];
  let trips = 0;
  for (let tick = 0; tick < input.settings.ticks && !session.done; tick++) {
    const { sample } = session.step(), now = new Set<string>();
    const running = new Set((sample.bodies ?? []).map((body) => body.service));
    for (const trip of sample.transit) {
      const key = trip.agent + " to " + trip.to, progress = trip.progress ?? 0, stage = trip.stage ?? "walk";
      now.add(key);
      let seen = open.get(key);
      if (!seen) {
        trips++;
        open.set(key, seen = { since: tick, progress, stage });
      }
      if (Math.abs(progress - seen.progress) > 1e-9 || stage !== seen.stage) Object.assign(seen, { since: tick, progress, stage });
      const still = tick - seen.since, waiting = stage === "waiting" && !!trip.service && running.has(trip.service);
      const limit = waiting ? 1.5 * must(lap.get(trip.service ?? ""), "the line's lap") : STILL;
      if (still === Math.ceil(limit) + 1) stalls.push(key + " still since tick " + seen.since + " (" + stage + ", " + (trip.navigation ?? "") + ")");
    }
    for (const key of open.keys()) if (!now.has(key)) open.delete(key);
  }
  assert.ok(trips >= 120, trips + " trips");
  assert.deepEqual(stalls, []);
  assert.deepEqual([...open.keys()], [], "every trip that starts arrives");
});
