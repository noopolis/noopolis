// Cars parked along the kerbs of the survey's parking areas and where the orthophoto shows a row of them, and bicycles
// at the survey's racks. A car stands along the kerb, or across it where the bays are deep, and only where all of it is
// clear of driveways, lowered kerbs, crossings, trams, driving lanes and whatever stands there. Metres from the map's
// north-west corner.
import { lineIndex } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import { PARKED_CARS, type SurveyUse } from "../src/worlds/engines/street/layout/city-map-survey.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import type { AreaIndex } from "./city-map-bake-survey-geometry.ts";
import type { ObjectSpot, Placed } from "./city-map-bake-survey-objects.ts";

export interface ParkingWorld {
  /** Kerb lines with the pavement at their positive normal, and how high each stands (1 is a full kerb). */
  kerbs: readonly { rise: number; line: readonly Point2[] }[];
  covered: AreaIndex<SurveyUse>;
  /** Where the orthophoto shows cars along a kerb. */
  seen?: AreaIndex<true>;
  /** Coloured cycle lanes, where nobody parks. */
  coats?: AreaIndex<true>;
  houses: AreaIndex<true>;
  spots: readonly ObjectSpot[];
  /** The middles of tram tracks, driving lanes and crossings, and the room each needs beside a car. */
  lines: readonly { points: readonly (readonly Point2[])[]; room: number }[];
}

const STEP = .25, FILLED = .86, HALF_WIDTH = .92;
/** A steady number from 0 to 1 for a place. */
export const chance = (x: number, z: number, salt: number): number => {
  const v = Math.sin(Math.round(x * 10) * 12.9898 + Math.round(z * 10) * 78.233 + salt * 37.719) * 43758.5453;
  return v - Math.floor(v);
};
const pick = (roll: number): number => {
  let sum = 0;
  return Math.max(0, PARKED_CARS.findIndex(({ share }) => (sum += share) > roll));
};

export function parkCars(world: ParkingWorld): { cars: Placed[]; left: Record<string, number>; hit: (p: Point2, room: number, own?: Placed) => boolean; take: (at: Point2, room: number) => void } {
  const cars: Placed[] = [], left: Record<string, number> = {}, lines = world.lines.map(({ points, room }) => ({ index: lineIndex(points, 12), room }));
  const taken = new Map<string, ObjectSpot[]>(), key = (x: number, z: number): string => Math.floor(x / 4) + "," + Math.floor(z / 4);
  const put = (spot: ObjectSpot): void => { taken.set(key(...spot.at), [...taken.get(key(...spot.at)) ?? [], spot]); };
  const take = (at: Point2, room: number): void => { put({ at, room }); };
  world.spots.forEach(put);
  const hit = (p: Point2, room: number, own?: Placed): boolean => {
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++)
      for (const spot of taken.get(key(p[0] + i * 4, p[1] + j * 4)) ?? []) if (!(own && spot.of === own) && Math.hypot(spot.at[0] - p[0], spot.at[1] - p[1]) < spot.room + room) return true;
    return false;
  };
  const miss = (why: string): false => { left[why] = (left[why] ?? 0) + 1; return false; };
  // A place's use, a stretch of road with parked cars in the photo counting as a parking area.
  const useAt = (p: Point2): SurveyUse | undefined => {
    const use = world.covered.at(p);
    return use === "road" && world.seen?.at(p) ? "parking" : use;
  };
  const clear = (at: Point2, yaw: number, half: number): boolean => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    let inside = 0, all = 0;
    for (let u = -half; u <= half + .01; u += half / 7) for (const v of [-HALF_WIDTH, -.62, -.31, 0, .31, .62, HALF_WIDTH]) {
      const p: Point2 = [at[0] + c * u - s * v, at[1] + s * u + c * v], use = useAt(p);
      all++;
      if (use === "parking") inside++;
      if (use !== "parking" && use !== "road") return miss("off the road");
      if (world.houses.at(p)) return miss("in a house");
      if (world.coats?.at(p)) return miss("on a cycle lane");
      if (hit(p, .27)) return miss("on an object");
      for (const { index, room } of lines) if (index.near(p, room)) return miss("in a lane, track or crossing");
    }
    return inside > all * .6 || miss("off the parking area");
  };
  for (const { rise, line } of world.kerbs) {
    if (rise !== 1) continue;
    // Points along the kerb with the road's side, walked by the car's own length.
    for (let i = 0, rest = .6; i + 1 < line.length; i++) {
      const a = line[i]!, b = line[i + 1]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (length < .01) continue;
      const ux = (b[0] - a[0]) / length, uz = (b[1] - a[1]) / length, point = (d: number, off: number): Point2 => [a[0] + ux * d + uz * off, a[1] + uz * d - ux * off];
      let d = rest;
      while (d < length) {
        if (useAt(point(d, 1)) !== "parking") { d += STEP; continue; }
        const across = useAt(point(d, 4.1)) === "parking", roll = chance(...point(d, 0), 1), model = pick(across ? roll * .85 : roll);
        const { length: size } = PARKED_CARS[model]!, half = size / 2, reach = across ? 1.25 : half;
        const at = across ? point(d + reach, half + .35) : point(d + reach, HALF_WIDTH + .12 + .1 * chance(...point(d, 0), 5));
        const yaw = across ? Math.atan2(-ux, uz) + (chance(...at, 6) > .3 ? 0 : Math.PI) : Math.atan2(uz, ux) + (chance(...at, 2) - .5) * .03;
        // Nobody parks before a driveway.
        if ([-half, 0, half].some((t) => world.covered.at(point(d + reach + t, -.7), (use) => use === "driveway"))) { miss("before a driveway"); d += STEP * 2; continue; }
        if (chance(...at, 3) > FILLED && !world.seen?.at(at)) { d += 2 * reach + .8; miss("a free place"); continue; }
        if (!clear(at, yaw, half)) { d += STEP * 2; continue; }
        cars.push({ kind: "car", at, yaw, detail: model + 8 * Math.floor(chance(...at, 4) * 64) });
        const c = Math.cos(yaw), s = Math.sin(yaw);
        for (let k = 0, n = Math.ceil((size - 1) / .7), u = .5 - half; k <= n; k++, u += (size - 1) / n) take([at[0] + c * u, at[1] + s * u], .85);
        d += 2 * reach + (across ? .1 : .45 + .8 * chance(...at, 7));
      }
      rest = d - length;
    }
  }
  return { cars, left, hit, take };
}

/** Gives racks their bicycles: none, one side or both, by how a street's racks fill and where `clear` leaves room. */
export function fillRacks(placed: Placed[], clear: (p: Point2, room: number, rack: Placed) => boolean, take: (at: Point2, room: number) => void): number {
  let bikes = 0;
  for (const item of placed) {
    if (item.kind !== "rack") continue;
    const street = .45 + .4 * chance(Math.round(item.at[0] / 40), Math.round(item.at[1] / 40), 8);
    for (const side of [1, 2]) {
      const off = side === 1 ? .24 : -.24, c = Math.cos(item.yaw), s = Math.sin(item.yaw);
      const bike = [-.95, -.5, 0, .5, .95].map((u): Point2 => [item.at[0] + c * u - s * off, item.at[1] + s * u + c * off]);
      if (chance(...item.at, 8 + side) >= street || !bike.every((p) => clear(p, .27, item))) continue;
      for (const p of bike) take(p, .14);
      item.detail += side;
      bikes++;
    }
    item.detail += 4 * Math.floor(chance(...item.at, 11) * 64);
  }
  return bikes;
}
