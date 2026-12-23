// Bus and tram stops on the surveyed pavement. The map places a stop beside a road of its own width, so on the real
// street some would stand on the carriageway: each stands at the nearest clear pavement behind it, a shelter where one
// fits and a post elsewhere, and whoever waits there waits beside it. Metres from the map's north-west corner.
import type { SurveyUse } from "../src/worlds/engines/street/layout/city-map-survey.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import type { AreaIndex } from "./city-map-bake-survey-geometry.ts";
import type { Placed } from "./city-map-bake-survey-objects.ts";

export interface StopWish { key: string; shelter: boolean; at: Point2; facing: Point2; wait: Point2 }
export interface StopWorld {
  covered: AreaIndex<SurveyUse>;
  /** Whether a round spot is free of houses, of what stands there and of trams. */
  clear: (p: Point2, room: number) => boolean;
  /** Whether it is also out of the way of people walking past. */
  passed: (p: Point2, room: number) => boolean;
}
export interface MovedWait { at: Point2; shift: Point2 }

const PAVED: ReadonlySet<SurveyUse> = new Set(["walk", "island", "square"]), REACH = 9;
// Offsets round a point, nearest first.
const AROUND: readonly Point2[] = Array.from({ length: 45 * 45 }, (_, k): Point2 => [(k % 45 - 22) * .4, (Math.floor(k / 45) - 22) * .4])
  .filter(([x, z]) => Math.hypot(x, z) <= REACH).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));

/** The stops that found a place, the keys of those the survey covers and how far their waiting people move. */
export function standStops(stops: readonly StopWish[], world: StopWorld): { placed: Placed[]; keys: string[]; waits: MovedWait[]; left: number } {
  const placed: Placed[] = [], keys: string[] = [], waits: MovedWait[] = [], stood: { at: Point2; room: number }[] = [];
  let left = 0;
  const paved = (p: Point2): boolean => { const use = world.covered.at(p); return !!use && PAVED.has(use); };
  const free = (p: Point2, room: number): boolean => world.clear(p, room) && !stood.some(({ at, room: other }) => Math.hypot(at[0] - p[0], at[1] - p[1]) < room + other);
  for (const { key, shelter, at, facing, wait } of stops) {
    if (!AROUND.some(([x, z]) => world.covered.at([at[0] + x, at[1] + z]) !== undefined)) continue;
    const [fx, fz] = facing, yaw = Math.atan2(fx, -fz);
    // The round spots a stop covers, along the kerb and across it.
    const spots = (wide: boolean, [x, z]: Point2): { at: Point2; room: number }[] => (wide ? [-1.6, -.8, 0, .8, 1.6] : [0])
      .map((u) => ({ at: [x + u * -fz, z + u * fx], room: wide ? .75 : .2 }));
    const fits = (wide: boolean, p: Point2): boolean => {
      // Behind the kerb it stands at, with room between.
      if (!paved([p[0] + fx * .5, p[1] + fz * .5]) || !paved([p[0] - fx * .4, p[1] - fz * .4])) return false;
      return spots(wide, p).every(({ at: spot, room }) => paved(spot) && paved([spot[0] + fx * room, spot[1] + fz * room]) && paved([spot[0] - fx * room, spot[1] - fz * room])
        && free(spot, room) && !world.passed(spot, room));
    };
    // Never on the far side of the lane it serves.
    const behind = AROUND.filter(([x, z]) => x * fx + z * fz < 1.2).map(([x, z]): Point2 => [at[0] + x, at[1] + z]);
    const wide = shelter ? behind.find((p) => fits(true, p)) : undefined, spot = wide ?? behind.find((p) => fits(false, p));
    keys.push(key);
    const middle = spot ?? at;
    if (spot) {
      placed.push({ kind: wide ? "shelter" : "stop", at: spot, yaw, detail: 0 });
      stood.push(...spots(!!wide, spot));
    } else left++;
    const near = AROUND.map(([x, z]): Point2 => [wait[0] + x, wait[1] + z]).filter((p) => paved(p) && paved([p[0] + fx * .3, p[1] + fz * .3]) && free(p, .3));
    // Of the free places, the one with the shortest way that is not far from the stop itself.
    const cost = (p: Point2): number => Math.hypot(p[0] - wait[0], p[1] - wait[1]) + .5 * Math.max(0, Math.hypot(p[0] - middle[0], p[1] - middle[1]) - 1.5);
    const best = near.reduce<Point2 | undefined>((a, b) => a && cost(a) <= cost(b) ? a : b, undefined);
    if (best) for (const [x, z] of AROUND) if (Math.hypot(x, z) < 1.7) waits.push({ at: [wait[0] + x, wait[1] + z], shift: [best[0] - wait[0], best[1] - wait[1]] });
  }
  return { placed, keys, waits, left };
}

/** The road before a stop, where nobody parks. */
export const stopKerb = ({ at: [x, z], yaw }: Placed): { at: Point2; room: number }[] => [1.4, 2.8, 4.2].flatMap((out) => [-6, -4.5, -3, -1.5, 0, 1.5, 3, 4.5, 6].map((along) =>
  ({ at: [x + Math.cos(yaw) * along + Math.sin(yaw) * out, z + Math.sin(yaw) * along - Math.cos(yaw) * out], room: .8 })));
