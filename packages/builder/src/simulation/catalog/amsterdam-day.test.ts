// A whole Amsterdam day, run headlessly: everyone who sets out gets where they are going, and nobody stands still on
// the way except at a stop for a vehicle that is coming. At the city's real size vehicles fill up, so a rider may be
// left behind by any number of full ones, but not passed over by ones with room. A resident boxed in by a family member
// in a small bedroom, or by a colleague beside their seat, stops making progress and never arrives.
import assert from "node:assert/strict";
import { test } from "vitest";
import { parseWorldSource } from "@noopolis/model";
import { engineModule, prepareSession } from "../live/index.ts";
import type { LiveSession, SessionInput } from "../live/index.ts";
import { amsterdamSociety } from "./amsterdam-society.ts";

function must<T>(value: T | null | undefined, label: string): T {
  if (value === undefined || value === null) throw Error("Expected " + label);
  return value;
}

interface Services { services?: Record<string, { capacity?: number; stops: { travel_ticks: number; dwell_ticks: number }[] }> }
// What the engine reports of a vehicle that this test reads.
interface Vehicle { id: string; service?: string | undefined; nextStop?: string | undefined; passengers?: readonly unknown[] | undefined }

test("an Amsterdam day: every trip arrives, and none stands still for long but to wait for a vehicle on its way", { timeout: 900_000 }, async () => {
  const input = must(prepareSession(amsterdamSociety()).input, "a session input");
  const minutesPerTick = must(input.minutesPerTick, "the duration of a tick");
  const stillTicks = Math.ceil(15 / minutesPerTick);
  const { services = {} } = parseWorldSource(input.world, input.worldFiles) as Services;
  // A rider waits at most a lap and a half of the line, counted afresh from each full vehicle that leaves them behind.
  const lap = new Map(Object.entries(services).map(([id, line]) => [id, line.stops.reduce((sum, s) => sum + s.travel_ticks + s.dwell_ticks, 0)]));
  const capacity = new Map(Object.entries(services).map(([id, line]) => [id, line.capacity ?? Infinity]));
  // The bundled browser engine, loaded from its module text the way the worker runs it.
  const engine: { createSession(input: SessionInput): LiveSession } =
    await import("data:text/javascript;base64," + Buffer.from(engineModule()).toString("base64"));
  const session = engine.createSession(input);
  const open = new Map<string, { since: number; progress: number; stage: string }>(), stalls: string[] = [];
  const heading = new Map<string, string>();
  let trips = 0;
  for (let tick = 0; tick < input.settings.ticks && !session.done; tick++) {
    // Yield periodically so the worker answers Vitest progress pings during the full-crowd day.
    if (tick > 0 && tick % 500 === 0) await new Promise<void>((resolve) => setImmediate(resolve));
    const { sample } = session.step(), now = new Set<string>();
    const running = new Set((sample.bodies ?? []).map((body) => body.service));
    // The stops a vehicle has just pulled out of with every place taken.
    const leftFull = new Set<string>();
    const vehicles: Vehicle[] = sample.bodies ?? [];
    for (const body of vehicles) {
      if (!body.service || !body.nextStop) continue;
      const stop = heading.get(body.id);
      const full = (body.passengers?.length ?? 0) >= must(capacity.get(body.service), "the line's capacity");
      if (full && stop && stop !== body.nextStop) leftFull.add(body.service + " " + stop);
      heading.set(body.id, body.nextStop);
    }
    for (const trip of sample.transit) {
      const key = trip.agent + " to " + trip.to, progress = trip.progress ?? 0, stage = trip.stage ?? "walk";
      now.add(key);
      let seen = open.get(key);
      if (!seen) {
        trips++;
        open.set(key, seen = { since: tick, progress, stage });
      }
      const leftBehind = stage === "waiting" && leftFull.has(trip.service + " " + trip.board);
      if (leftBehind || Math.abs(progress - seen.progress) > 1e-9 || stage !== seen.stage) Object.assign(seen, { since: tick, progress, stage });
      const still = tick - seen.since, waiting = stage === "waiting" && !!trip.service && running.has(trip.service);
      const limit = waiting ? 1.5 * must(lap.get(trip.service ?? ""), "the line's lap") : stillTicks;
      if (still === Math.ceil(limit) + 1) stalls.push(key + " still since tick " + seen.since + " (" + stage + ", " + (trip.navigation ?? "") + ")");
    }
    if (stalls.length) break;
    for (const key of open.keys()) if (!now.has(key)) open.delete(key);
  }
  assert.ok(trips >= 120, trips + " trips");
  assert.deepEqual(stalls, []);
  assert.deepEqual([...open.keys()], [], "every trip that starts arrives");
});
