import assert from "node:assert/strict";
import { test } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import { PEOPLE_SCALE } from "./city-map-levels.ts";
import { appendRoadTrafficPoses, buildSessionRoadTraffic, roadClock } from "./street-traffic-placement.ts";

type Bounds = [number, number, number, number];
type Drivers = NonNullable<ReturnType<ReturnType<typeof roadClock>>["drivers"]>;

/** Pictures of one paused moment in a city, each with its own view: where every moving vehicle stands. */
function pausedCity(city: string, wrap = (drivers: Drivers): Drivers => drivers): (seen: Bounds) => Map<string, readonly number[]> {
  const s = prepareSession(validateSociety(registryDocument(`society/${city}`))).input!.settings;
  const view = buildSessionRoadTraffic({ driveSide: s.trafficDriveSide, signals: s.trafficSignals, places: s.trafficPlaces, road: s.trafficRoad })!;
  const clock = roadClock(), through = { from: 0, every: 60, counts: { car: Array(16).fill(s.vehiclesByHour!.car?.[13] ?? 900) as number[] } };
  return (seen) => {
    const road = clock({ renderTick: 120, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through } });
    const poses = appendRoadTrafficPoses(view, [], { seed: city, library: true, ...road, drivers: wrap(road.drivers!) }, seen, road.tick, PEOPLE_SCALE, "city");
    return new Map(poses.flatMap((p) => p.id && p.at && !p.parked ? [[p.id, [...p.at, p.heading ?? 0]] as const] : []));
  };
}

test("a camera that turns over a paused city does not run the traffic in anew at every picture", () => {
  let steps = 0;
  const picture = pausedCity("paris", (drivers) => ({ ...drivers, begin: (...at) => { steps++; drivers.begin(...at); } }));
  picture([-192, -32, -608, -448]);
  const first = steps;
  for (let i = 1; i <= 16; i++) picture([-192 + i, -32 + i, -608, -448]);
  assert.ok(steps <= first * 2, `${steps} steps for 17 pictures, ${first} for the first`);
}, 60_000);

test.each(["paris", "amsterdam"])("no vehicle in view comes, goes or moves in paused %s while the camera moves or jumps", (city) => {
  const picture = pausedCity(city), size = 80, [x, z] = city === "paris" ? [-112, -528] : [200, -40];
  const inside = ([px, , pz]: readonly number[], [x0, x1, z0, z1]: Bounds): boolean => px! > x0 && px! < x1 && pz! > z0 && pz! < z1;
  let before = new Map<string, readonly number[]>(), last: Bounds | undefined, kept = 0;
  const wrong: string[] = [];
  for (let i = 0; i <= 420; i++) {
    const a = i / 400 * Math.PI * 2, jump = i > 400 ? 200 / 2.4 : 0, dx = 35 * Math.sin(a) + jump, dz = 18 * (Math.cos(a) - 1);
    const seen: Bounds = [x! + dx - size, x! + dx + size, z! + dz - size, z! + dz + size], now = picture(seen);
    if (last) {
      for (const [id, at] of before) if (inside(at, seen)) { if (now.get(id)?.join() === at.join()) kept++; else wrong.push(`${i} ${id} ${now.has(id) ? "moved" : "gone"}`); }
      for (const [id, at] of now) if (inside(at, last) && !before.has(id)) wrong.push(`${i} ${id} new`);
    }
    before = now; last = seen;
  }
  assert.ok(kept > 1000, `${kept} times a vehicle stays`);
  assert.deepEqual(wrong.slice(0, 8), []);
}, 120_000);
