import { describe, expect, it } from "vitest";
import { CITY_UNIT, worldUnitsPerMeter } from "@noopolis/model";
import { CYCLE_ROW_STRIDE } from "../../../core/index.ts";
import { RESIDENT_SCALE, ROAD_Y } from "./city-map-levels.ts";
import { boxOverlap } from "./street-box-overlap.ts";
import { createRiderClearance, placeRiders, riderObstacles } from "./street-cycle-riders.ts";
import { appendRoadTrafficPoses, buildSessionRoadTraffic, roadClock, type RoadTrafficPose } from "./street-traffic-placement.ts";
import { crowdClock } from "./street-walk-pace.ts";

const bounds = [-100, 100, -100, 100] as const;
const run = (rows: number[], maxTotal = 1000, clock = 0) => {
  const out: { x: number; z: number; moving: boolean }[] = [];
  const total = placeRiders({ rows, bounds, clock, residentScale: 0.7, y: 0, maxTotal }, (at, moving) => out.push({ x: at[0]!, z: at[2]!, moving }));
  return { total, out };
};

describe("placeRiders", () => {
  const metre = worldUnitsPerMeter(0.7);
  it("rolls riders along their link on its offset side", () => {
    const { total, out } = run([0, 0, 40, 0, 6, 0.5, 0, 0, 0]);
    expect(total).toBe(6);
    expect(out).toHaveLength(6);
    for (const rider of out) {
      expect(rider.moving).toBe(true);
      expect(rider.x).toBeGreaterThanOrEqual(0);
      expect(rider.x).toBeLessThanOrEqual(40);
      expect(Math.abs(rider.z - 0.5)).toBeLessThan(0.4 * metre);
    }
  });
  it("queues riders two abreast behind the stop line on red", () => {
    const { out } = run([0, 0, 40, 0, 5, 0, 1, 0, 0]);
    expect(out.every((rider) => !rider.moving)).toBe(true);
    const front = Math.max(...out.map((rider) => rider.x));
    expect(front).toBeLessThan(40);
    expect(out.filter((rider) => Math.abs(rider.x - front) < 1e-6)).toHaveLength(2);
  });
  it("draws only the riders that fit on a short link, but counts them all", () => {
    const { total, out } = run([0, 0, 2 * metre, 0, 30, 0, 0, 0, 0]);
    expect(total).toBe(30);
    expect(out.length).toBeLessThanOrEqual(3);
  });
  it("skips links outside the view and stops at the drawing budget", () => {
    expect(run([500, 500, 540, 500, 6, 0, 0, 0, 0]).out).toHaveLength(0);
    const rows = Array.from({ length: 4 }, (_, i) => [0, i * 10, 40, i * 10, 10, 0, 0, 0, 0]).flat();
    expect(rows.length / CYCLE_ROW_STRIDE).toBe(4);
    expect(run(rows, 15).out).toHaveLength(15);
  });
});

describe("cycle lanes beside the library people", () => {
  const metre = worldUnitsPerMeter(.7);
  function riders(held: boolean, clock: number, length = 116) {
    const rows = [11, 6, 3].flatMap((n, slot) => [0, 0, length * metre, 0, n, .5, +held, 0, slot]);
    const bikes: { id: string; slot: number; x: number; z: number; travel: number }[] = [];
    const total = placeRiders({ rows, bounds, clock, residentScale: .7, y: 0, maxTotal: 100, library: true }, (pose, moving, id, slot) => {
      expect(moving).toBe(!held);
      bikes.push({ id, slot, x: pose[0]! / metre, z: (pose[2]! - .5) / metre, travel: pose[4]! / metre });
    });
    expect(total).toBe(20);
    return bikes;
  }

  it.each([true, false])("shares the link across vehicle types, with singles and staggered pairs (held %s)", (held) => {
    const bikes = riders(held, 17), later = riders(held, 17.01);
    expect(bikes.map((b) => b.id)).toEqual(later.map((b) => b.id));
    expect(new Set(bikes.map((b) => b.id)).size).toBe(20);
    expect([0, 1, 2].map((s) => bikes.filter((b) => b.slot === s).length)).toEqual([11, 6, 3]);
    const sorted = bikes.map((b) => b.x).sort((a, b) => a - b);
    const gaps = sorted.slice(1).map((x, i) => x - sorted[i]!);
    expect(gaps.some((x) => x < .55)).toBe(true);
    expect(gaps.filter((x) => x > 2.6).length).toBeGreaterThan(10);
    expect(new Set(gaps.map((x) => Math.round(x * 10))).size).toBeGreaterThan(5);
    for (const [i, b] of bikes.entries()) {
      expect(b.x).toBeGreaterThanOrEqual(0);
      expect(b.x).toBeLessThanOrEqual(held ? 112.8 : 116);
      expect(Math.abs(b.z)).toBeLessThan(.5);
      if (held) expect(b.travel).toBe(0);
      else expect(later[i]!.travel - b.travel).toBeGreaterThan(0);
    }
  });

  it("keeps room for bars and front boxes through a lap and on short links", () => {
    for (const length of [2, 12, 27, 109]) for (const held of [true, false]) for (const clock of [0, 14, 109]) {
      const bikes = riders(held, clock, length);
      expect(bikes.length).toBeGreaterThan(0);
      for (const a of bikes) {
        expect(a.x).toBeGreaterThanOrEqual(0);
        const beside = bikes.filter((b) => a !== b && Math.abs(a.x - b.x) < 2.6);
        expect(beside.length).toBeLessThanOrEqual(1);
        for (const b of beside) expect(Math.abs(a.z - b.z)).toBeGreaterThanOrEqual(.9);
      }
    }
  });
});

it("leaves space at a junction and between links that share a lane", () => {
  const scale = .7, metre = worldUnitsPerMeter(scale);
  const rows = [[-18, 0, 18, 0, 12, 0], [0, -18, 0, 18, 12, 0], [-4, 0, 34, 0, 9, .3]]
    .flatMap(row => [...row.map((x, i) => i === 4 ? x : x * metre), 0, 0, 0]);
  for (const clock of [0, 1, 2.7, 17]) {
    const placed: { x: number; z: number; heading: number }[] = [];
    expect(placeRiders({ rows, bounds, clock, residentScale: scale, y: 0, maxTotal: 80, library: true }, p => {
      placed.push({ x: p[0]! / metre, z: p[2]! / metre, heading: p[3]! });
    })).toBe(33);
    expect(placed.length).toBeGreaterThan(18);
    for (const a of placed) {
      let neighbours = 0;
      for (const b of placed) {
        if (b === a) continue;
        const x = b.x - a.x, z = b.z - a.z, c = Math.cos(a.heading), s = Math.sin(a.heading);
        const along = Math.abs(x * c + z * s), across = Math.abs(z * c - x * s);
        if (along >= 2.6) continue;
        expect(across).toBeGreaterThanOrEqual(.9);
        if (a.heading === b.heading && across < 1.6) neighbours++;
      }
      expect(neighbours).toBeLessThan(2);
    }
  }
});

it("gives road traffic the same library-spaced cyclist places in Detailed look and re-warms when library toggles", () => {
  const scale = 0.73, dm = 1 / CITY_UNIT, laneZ = 0.56 * scale;
  const all = [-10_000, 10_000, -10_000, 10_000] as const;
  const nodes: number[] = [], links: number[] = [];
  for (let i = 0; i <= 10; i++) {
    nodes.push(i * 50, 0);
    if (i) links.push(i - 1, i);
  }
  const mkRoadView = () => buildSessionRoadTraffic({ road: { nodes: nodes.join(","), links: links.join(",") } })!;
  const fixedView = mkRoadView(), staleView = mkRoadView(), toggleView = mkRoadView();
  const flow = { from: 0, every: 60, counts: { car: Array.from({ length: 16 }, () => 40) } };
  // Three slots on one link: library=true merges and spaces them differently from library=false.
  const cycleLinks = [0, 1, 2].flatMap((slot) => [120, laneZ, 360, laneZ, 12, 0, 0, 0, slot]);
  const hitsAt = (cars: readonly RoadTrafficPose[], riders: readonly [number, number, number][]): number => {
    let n = 0;
    for (const car of cars) {
      const ch = car.heading ?? 0, cx = car.at![0]!, cz = car.at![2]!, cc = Math.cos(ch), cs = Math.sin(ch);
      for (const [rx, rz, rh] of riders) {
        if (boxOverlap(cx, cz, cc, cs, 4.5 * dm / 2, 1.88 * dm / 2, rx, rz, Math.cos(rh), Math.sin(rh), 1.75 * dm / 2, .56 * dm / 2, 0) > 1e-6) n++;
      }
    }
    return n;
  };
  const ridersAt = (clock: number, library: boolean): [number, number, number][] => {
    const out: [number, number, number][] = [];
    placeRiders({ rows: cycleLinks, bounds: all, clock, residentScale: RESIDENT_SCALE, y: ROAD_Y, library, maxTotal: 20000 }, (at) => out.push([at[0]!, at[2]!, at[3]!]));
    return out;
  };
  const fixedClock = roadClock(), staleClock = roadClock();
  let passed = false, staleHits = 0;
  for (let frame = 0; frame < 90; frame++) {
    const t = frame * (1 / 15 / 15), cClock = crowdClock(t, 15);
    const raw = { renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow }, cycleLinks };
    const riders = ridersAt(cClock, true);
    const fixedRoad = fixedClock(raw);
    const fixedCars = appendRoadTrafficPoses(fixedView, [], { cycleClock: cClock, residentScale: RESIDENT_SCALE, library: true, seed: "town", ...fixedRoad }, all, fixedRoad.tick, scale, "city")
      .filter((p) => p.id?.startsWith("flow/") && ((p as { alpha?: number }).alpha ?? 1) === 1);
    for (const car of fixedCars) if (riders.some(([rx]) => Math.abs(car.at![0]! - rx) < 2)) passed = true;
    expect(hitsAt(fixedCars, riders), `frame ${frame}`).toBe(0);
    const staleRoad = staleClock(raw);
    const staleCars = appendRoadTrafficPoses(staleView, [], { cycleClock: cClock, residentScale: RESIDENT_SCALE, library: false, seed: "town", ...staleRoad }, all, staleRoad.tick, scale, "city")
      .filter((p) => p.id?.startsWith("flow/") && ((p as { alpha?: number }).alpha ?? 1) === 1);
    staleHits += hitsAt(staleCars, riders);
  }
  expect(passed).toBe(true);
  expect(staleHits).toBeGreaterThan(0);

  // Flipping library from false to true on a paused tick re-warms cars against the spaced riders.
  const toggleClock = roadClock(), t = 0.5, cClock = crowdClock(t, 15);
  const raw = { renderTick: t, tickSeconds: 15, playbackSecondsPerTick: 15, flows: { byProfile: {}, byCorridor: {}, through: flow }, cycleLinks };
  const r1 = toggleClock(raw);
  appendRoadTrafficPoses(toggleView, [], { cycleClock: cClock, residentScale: RESIDENT_SCALE, library: false, seed: "town", ...r1 }, all, r1.tick, scale, "city");
  const r2 = toggleClock(raw);
  const afterToggle = appendRoadTrafficPoses(toggleView, [], { cycleClock: cClock, residentScale: RESIDENT_SCALE, library: true, seed: "town", ...r2 }, all, r2.tick, scale, "city")
    .filter((p) => p.id?.startsWith("flow/") && ((p as { alpha?: number }).alpha ?? 1) === 1);
  expect(hitsAt(afterToggle, ridersAt(cClock, true))).toBe(0);
});

it("queues cyclists behind a stopped car on their link and clears overlapping walkers", () => {
  const scale = 0.73, metre = worldUnitsPerMeter(scale), dm = 1 / CITY_UNIT;
  const rows = [0, 0, 80 * metre, 0, 12, 0, 0, 0, 0];
  const stoppedCar = { mode: "car", at: [40 * metre, ROAD_Y, 0], heading: 0 };
  const obs = riderObstacles([stoppedCar], scale);
  expect(obs).toHaveLength(1);
  const space = createRiderClearance(scale);
  let placed = 0;
  for (const clock of [0, 0.5, 1.0, 1.5]) {
    placeRiders({ rows, bounds: [-100, 300, -100, 100], clock, residentScale: scale, y: ROAD_Y, library: true, obstacles: obs, maxTotal: 200 }, (at) => {
      placed++;
      const ov = boxOverlap(at[0]!, at[2]!, Math.cos(at[3]!), Math.sin(at[3]!), 1.75 * dm / 2, 0.56 * dm / 2, 40 * metre, 0, 1, 0, 4.7 * dm / 2, 1.83 * dm / 2, 0);
      expect(ov * CITY_UNIT).toBeLessThanOrEqual(0.05);
      if (clock === 0) {
        space.add(at[0]!, at[2]!, at[3]!);
        expect(space.hits(at[0]!, at[2]!, 0)).toBe(true);
        expect(space.hits(at[0]!, at[2]! + 2 * dm, 0)).toBe(false);
      }
    });
  }
  expect(placed).toBeGreaterThan(20);
});
