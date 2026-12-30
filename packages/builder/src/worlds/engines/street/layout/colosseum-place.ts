// Where a drawer of the Colosseum puts its faces: strips of one bay between two rings, and places beside a bay's middle.
import { grained, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { facing } from "./city-landmark-kit.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { depthOf, type ColosseumSite } from "./colosseum-plan.ts";
import type { Point3 } from "./street-path-types.ts";

/** No face lies nearer than this over another one of another colour, metres: seen from the far side of the house the two
 * would break into crumbs. What lies in a wall is let into it. */
export const CLEAR = .1;

/** Timber with its boards along `x`, `z`; any other paint as it is. */
export const laid = (paint: Material, x: number, z: number): Material => typeof paint !== "string" && "finish" in paint && paint.finish === "timber" ? grained(paint, x, z) : paint;

/** A strip of one bay between two rings, its boards along the wall, given by radius on the short axis and height; `light` as it faces. */
export type Ring = (r0: number, h0: number, r1: number, h1: number, paint: Material, light?: number, shade?: readonly number[]) => void;
export function ringOf(m: CitySolids, site: ColosseumSite, i: number): Ring {
  const [nx, nz] = site.outward(i), inward = facing([-nx, -nz]);
  return (r0, h0, r1, h1, paint, light = r0 === r1 ? inward : 1, shade) => {
    const d0 = depthOf(r0), d1 = depthOf(r1);
    const from = site.at(i - .5, d0, h0), to = site.at(i + .5, d0, h0);
    m.face([from, to, site.at(i + .5, d1, h1), site.at(i - .5, d1, h1)], laid(paint, to[0] - from[0], to[2] - from[2]), light, shade);
  };
}

/** The rings are straight within each bay: how many metres before its true ring one stands where something `half` metres wide to
 * both sides is let into it. */
export function straightBefore(site: ColosseumSite, bay: number, radius: number, half: number): number {
  const d = depthOf(radius), [ox, , oz] = site.at(bay, d, 0), [nx, nz] = site.outward(bay, d), [ax, , az] = site.at(bay - .5, d, 0), [bx, , bz] = site.at(bay + .5, d, 0), wide = Math.hypot(bx - ax, bz - az) * CITY_UNIT;
  return Math.max(...[-1, 0, 1].map((side) => {
    const own = bay + side * half / wide, i = Math.floor(own + .5), t = own - i + .5, [x0, , z0] = site.at(i - .5, d, 0), [x1, , z1] = site.at(i + .5, d, 0);
    return ((ox - x0 - (x1 - x0) * t) * nx + (oz - z0 - (z1 - z0) * t) * nz) * CITY_UNIT;
  }));
}

/** A place `side` metres along the ring from the middle of a bay. */
export function across(site: ColosseumSite, bay: number, side: number, radius: number, h: number): Point3 {
  const [x, y, z] = site.at(bay, depthOf(radius), h), [nx, nz] = site.outward(bay, depthOf(radius));
  return [x - nz * side / CITY_UNIT, y, z + nx * side / CITY_UNIT];
}
