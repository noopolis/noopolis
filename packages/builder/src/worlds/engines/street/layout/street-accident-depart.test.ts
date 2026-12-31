import { expect, test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { advanceAccidentDepart, emitAccidentDepart, enterAccidentDepart, type DepartUnitSpec } from "./street-accident-depart.ts";
import { roadDrivers, SIM_STEP } from "./street-car-following.ts";
import type { ViewRoadRoute } from "./street-traffic-routes.ts";
import type { ViewRoadTraffic } from "./street-traffic-types.ts";

const M = 1 / CITY_UNIT, RADIUS_M = 7, BOUNDS = [-1000, 1000, -1000, 1000] as const;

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

test("a police car and a tow truck drive away from a crash round a corner without a jerk", () => {
  const route = corner(RADIUS_M), view = { driveSide: "right", signals: [], places: [], routes: [route], totalRouteLength: route.length } as unknown as ViewRoadTraffic;
  for (const [kind, lengthM, widthM] of [["police", 4.7, 1.9], ["tow", 8.2, 2.4]] as const) {
    const drivers = roadDrivers(), spec: DepartUnitSpec = { id: kind, kind, routeIndex: 0, startDist: 20 * M, gone: 0, mode: "van", scale: 1, paceMps: 9, lengthM, widthM };
    let tightest = 0, turned = 0, before: { x: number; z: number; heading: number } | undefined;
    for (let step = 0; step < 60; step++) {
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
          turned += turn;
        }
        before = next;
      }
      drivers.interp(now);
    }
    expect(turned).toBeCloseTo(Math.PI / 2, 2);
    // It turns only as it rolls, and never tighter than the lane it follows.
    expect(1 / tightest).toBeGreaterThan(RADIUS_M - .5);
  }
});
