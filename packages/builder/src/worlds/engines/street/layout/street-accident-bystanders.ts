// Waiting at the nearest free kerb keeps a person or a bicycle outside the moving line of a crash.
import { CITY_UNIT } from "@noopolis/model";
import type { CityMap } from "./city-map-data.ts";
import { stopClearanceIndex } from "./city-stop-clearance.ts";

interface Vehicle {
  readonly at?: ArrayLike<number> | undefined;
  readonly mode?: string | undefined;
  readonly heading?: number | undefined;
  readonly damage?: unknown;
  readonly tow?: unknown;
  readonly response?: unknown;
  readonly waiting?: unknown;
  readonly moving?: boolean | undefined;
}
const UNIT = 1 / CITY_UNIT;

export function bystanders(vehicles: readonly Vehicle[], map?: CityMap) {
  const hazards = vehicles.filter(v => v.at && (v.damage || v.tow));
  if (!hazards.length) return;
  const near = (x: number, z: number, range: number) => hazards.some(v => Math.abs(x - v.at![0]!) < range && Math.abs(z - v.at![2]!) < range);
  const local = vehicles.flatMap(v => {
    if (!v.at || !near(v.at[0]!, v.at[2]!, 36)) return [];
    const h = v.heading ?? 0;
    return [{ x: v.at[0]!, z: v.at[2]!, c: Math.cos(h), s: Math.sin(h), ahead: v.moving ? 5 * UNIT : 0,
      half: (v.tow ? 4.65 : v.mode === "bus" ? 7 : v.mode === "van" ? 3.1 : 2.6) * UNIT }];
  });
  const waiting: [number, number][] = [];
  const inLane = (x: number, z: number, r: number) => local.find(p => {
    const dx = x - p.x, dz = z - p.z, along = dx * p.c + dz * p.s;
    return along > -p.half - r && along < p.half + r + p.ahead && Math.abs(dx * p.s - dz * p.c) < 1.15 * UNIT + r;
  });
  return (at: ArrayLike<number>, cycle: boolean): number[] | undefined => {
    const x = at[0]!, y = at[1]!, z = at[2]!;
    if (Math.abs(y - .32) > .6 || !near(x, z, 28)) return;
    const r = (cycle ? 1.12 : .46) * UNIT, car = inLane(x, z, r);
    if (!car) return;
    const side = Math.sign((z - car.z) * car.c - (x - car.x) * car.s) || 1;
    const ground = map && stopClearanceIndex(map);
    for (let n = 1; n <= 24; n++) for (const sign of [side, -side]) {
      const px = x - car.s * n * .25 * sign, pz = z + car.c * n * .25 * sign;
      if (inLane(px, pz, r) || waiting.some(([a, b]) => Math.hypot(a - px, b - pz) < 2 * r)) continue;
      if (ground && (ground.pointViolations(px, pz).length || ground.segmentHitsBuilding([x, z], [px, pz]))) continue;
      waiting.push([px, pz]);
      const first = hazards[0]!.at!;
      return [px, y, pz, cycle ? at[3]! : Math.atan2(first[2]! - pz, first[0]! - px), 0];
    }
    return [];
  };
}
