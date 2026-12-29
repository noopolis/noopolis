// Where a drawer of the Colosseum puts its faces: strips of one bay between two rings, and places beside a bay's middle.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { facing } from "./city-landmark-kit.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { depthOf, type ColosseumSite } from "./colosseum-plan.ts";
import type { Point3 } from "./street-path-types.ts";

/** A strip of one bay between two rings, given by radius on the short axis and height; `light` as it faces. */
export type Ring = (r0: number, h0: number, r1: number, h1: number, paint: Material, light?: number, shade?: readonly number[]) => void;
export function ringOf(m: CitySolids, site: ColosseumSite, i: number): Ring {
  const [nx, nz] = site.outward(i), inward = facing([-nx, -nz]);
  return (r0, h0, r1, h1, paint, light = r0 === r1 ? inward : 1, shade) => {
    const d0 = depthOf(r0), d1 = depthOf(r1);
    m.face([site.at(i - .5, d0, h0), site.at(i + .5, d0, h0), site.at(i + .5, d1, h1), site.at(i - .5, d1, h1)], paint, light, shade);
  };
}

/** A place `side` metres along the ring from the middle of a bay. */
export function across(site: ColosseumSite, bay: number, side: number, radius: number, h: number): Point3 {
  const [x, y, z] = site.at(bay, depthOf(radius), h), [nx, nz] = site.outward(bay, depthOf(radius));
  return [x - nz * side / CITY_UNIT, y, z + nx * side / CITY_UNIT];
}
