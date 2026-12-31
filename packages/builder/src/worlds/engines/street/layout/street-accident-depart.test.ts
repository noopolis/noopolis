import { expect, test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { advanceAccidentDepart, emitAccidentDepart, enterAccidentDepart, type DepartUnitSpec } from "./street-accident-depart.ts";
import { roadDrivers, SIM_STEP } from "./street-car-following.ts";
import type { ViewRoadRoute } from "./street-traffic-routes.ts";
import type { ViewRoadTraffic } from "./street-traffic-types.ts";

const M = 1 / CITY_UNIT, BOUNDS = [-1000, 1000, -1000, 1000] as const;

/** A street of 40 m, a corner of the given radius, and 60 m more. */
const corner = (radius: number): ViewRoadRoute => {
  const points: number[] = [], cumLen: number[] = [], headings: number[] = [];
  const add = (x: number, z: number, h: number): void => {
    const n = points.length;
    cumLen.push(n ? cumLen[cumLen.length - 1]! + Math.hypot(x * M - points[n - 2]!, z * M - points[n - 1]!) : 0);
    points.push(x * M, z * M); headings.push(h);
  };
  for (let x = 0; x < 40; x++) add(x, 0, 0);
  for (let i = 0; i <= 20; i++) { const h = i / 20 * Math.PI / 2; add(40 + Math.sin(h) * radius, radius - Math.cos(h) * radius, h); }
  for (let z = 1; z <= 60; z++) add(40 + radius, radius + z, Math.PI / 2);
  return { id: "corner", points, cumLen, headings, length: cumLen[cumLen.length - 1]!, open: true, signals: [], crossings: [] } as unknown as ViewRoadRoute;
};

/** The tightest turn, metres, and the fastest, degrees a second, on the way round the corner; and how far it turned. */
function leave(spec: DepartUnitSpec, radius: number) {
  const route = corner(radius), view = { driveSide: "right", signals: [], places: [], routes: [route], totalRouteLength: route.length } as unknown as ViewRoadTraffic, drivers = roadDrivers();
  let tightest = 0, fastest = 0, turned = 0, before: { x: number; z: number; heading: number } | undefined;
  for (let step = 0; step < 90; step++) {
    const now = step * SIM_STEP;
    drivers.begin(now);
    enterAccidentDepart(drivers, view, [], now, 1, 1, [spec], [], new Set(), step === 0);
    advanceAccidentDepart(drivers, view, [], now, 1, 1);
    // Thirty pictures a second.
    for (let i = 1; i <= 15; i++) {
      drivers.interp(now - SIM_STEP + i / 15 * SIM_STEP);
      const pose = emitAccidentDepart(drivers, BOUNDS, undefined, now)[0];
      if (!pose?.at) continue;
      const next = { x: pose.at[0]!, z: pose.at[2]!, heading: pose.heading! };
      if (before) {
        const turn = Math.abs(next.heading - before.heading), way = Math.hypot(next.x - before.x, next.z - before.z) * CITY_UNIT;
        if (turn > 1e-6) tightest = Math.max(tightest, turn / Math.max(way, 1e-3));
        fastest = Math.max(fastest, turn * 30 * 57.3);
        turned += turn;
      }
      before = next;
    }
    drivers.interp(now);
  }
  return { radius: 1 / tightest, fastest, turned };
}

test("a police car and a tow truck drive away from a crash round a corner without a jerk", () => {
  for (const [kind, lengthM, widthM] of [["police", 4.7, 1.9], ["tow", 8.2, 2.4]] as const) {
    const spec: DepartUnitSpec = { id: kind, kind, routeIndex: 0, startDist: 20 * M, gone: 0, mode: "van", scale: 1, paceMps: 9, lengthM, widthM };
    const wide = leave(spec, 7), tight = leave(spec, 1.2);
    expect(wide.turned).toBeCloseTo(Math.PI / 2, 2);
    expect(tight.turned).toBeCloseTo(Math.PI / 2, 2);
    // It turns only as it rolls, and never tighter than the lane it follows.
    expect(wide.radius).toBeGreaterThan(6.5);
    // Where the map has a sharp corner it takes it slowly.
    expect(tight.fastest).toBeLessThan(90);
  }
});
