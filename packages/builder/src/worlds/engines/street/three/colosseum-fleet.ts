// The ships of the show for near eyes: carpentered boats with their oars, and the still water they lie in, which mirrors the
// house and the hulls (docs/cities/rome/colosseum.md). The plain ships and the city's water stand in until this is ready.
import { BasinWater, MovingParts, type BasinHull, type OwnDraw, type OwnStage, type PartPlace } from "../../../shared/three/index.ts";
import { CITY_UNIT as M } from "../layout/city-map-format.ts";
import { ARENA_A, ARENA_B, BAYS, depthOf, PODIUM, RANKS, SAND, TOP, type ColosseumSite } from "../layout/colosseum-plan.ts";
import { BASIN, HULL, WATER_TOP } from "../layout/colosseum-ships-plan.ts";
import { boatHull, boatOar } from "./colosseum-boat.ts";
import { benchAt, PORT, STEER } from "./colosseum-ships-hull.ts";

const SHIPS = 8, HELM = { inside: .75, long: 2.3, blade: .95 } as const;
/** Pixels to a metre from where on every timber is drawn. */
const FINE_PX = 32;

export interface BoatMoment {
  readonly at: readonly [number, number, number]; readonly turn: readonly [number, number]; readonly pose: Float32Array;
  readonly paint: readonly number[]; readonly id: number; readonly px: number; readonly shade: boolean; readonly hull: Omit<BasinHull, "tone">;
}

/** The hull and the oars of a ship as parts in the world. */
export function fleetParts({ at, turn: [c, s], pose, paint, id, px, shade }: BoatMoment): PartPlace[] {
  const tone = [paint[0]!, paint[1]!, paint[2]!, id / SHIPS] as const, level = px >= FINE_PX ? 0 : 1;
  /** The part's own place in the ship, its long way turned to `side`, moved by its bone, then with the ship into the world. */
  const place = (part: number, bone: number, [x, y, z]: readonly [number, number, number], side: number): PartPlace => {
    const b = (row: number, k: number): number => pose[bone * 12 + row * 4 + k]!;
    const own = [0, 1, 2].map((row) => [b(row, 0) * side, b(row, 1), b(row, 2) * side, b(row, 0) * x + b(row, 1) * y + b(row, 2) * z + b(row, 3)] as const);
    const row = (k: number, of: (q: number) => number): number[] => [of(0) / M, of(1) / M, of(2) / M, of(3) / M + at[k]!];
    return { part, level, tone, shade, rows: [...row(0, (q) => own[0]![q]! * c - own[2]![q]! * s), ...row(1, (q) => own[1]![q]!), ...row(2, (q) => own[0]![q]! * s + own[2]![q]! * c)] };
  };
  const sides = [-1, 1].entries().toArray();
  return [
    place(0, 1, [0, 0, 0], 1),
    ...sides.flatMap(([n, side]) => Array.from({ length: HULL.oars }, (_, k) => place(1, 2 + n * HULL.oars + k, [benchAt(k), PORT.y, side * PORT.z], side))),
    ...sides.map(([n, side]) => place(2, 14 + n, [STEER[0], STEER[1], side * STEER[2]], side)),
  ];
}

/** The house as the water sees it: metres out from the wall of the arena, height over the full water, and what lies up to there. */
const HOUSE = ((): (readonly [number, number, 0 | 1 | 2 | 3])[] => {
  const out = (radius: number): number => radius - PODIUM.front, over = (h: number): number => h - WATER_TOP;
  return [
    [0, over(SAND), 0], [0, over(PODIUM.parapet), 1], [2, over(PODIUM.parapet) + .1, 2],
    ...RANKS.flatMap(({ id, radius, height }): (readonly [number, number, 0 | 1 | 2 | 3])[] => (id === "podium" ? [[out(radius[1]), over(height[1]), 2]] : [[out(radius[0]), over(height[0]), 1], [out(radius[1]), over(height[1]), id === "wood" ? 3 : 2]])),
    [out(77.8), over(TOP), 1],
  ];
})();

/** The sheet of the water: its triangles look up. */
export function waterSheet(site: ColosseumSite): Float32Array {
  const middle = site.put(0, 0, 0), rim = (i: number): readonly number[] => site.at(i, depthOf(PODIUM.front), 0);
  return Float32Array.from(Array.from({ length: BAYS }, (_, i) => [...middle, ...rim(i + 1), ...rim(i)]).flat());
}

export class DrawnFleet implements OwnDraw {
  private readonly boats = new MovingParts([
    { levels: [boatHull(0), boatHull(1)], room: SHIPS },
    { levels: [0, 1].map((fine) => boatOar(fine as 0 | 1, HULL.oar - PORT.inside, PORT.inside, .72, .19)), room: SHIPS * HULL.oars * 2 },
    { levels: [0, 1].map((fine) => boatOar(fine as 0 | 1, HELM.long, HELM.inside, HELM.blade, .23)), room: SHIPS * 2 },
  ]);
  private readonly water: BasinWater; private readonly foot: number;

  constructor(site: ColosseumSite) {
    const middle = site.put(0, 0, 0), east = site.put(M, 0, 0);
    this.foot = middle[1];
    this.water = new BasinWater({
      sheet: waterSheet(site), middle, along: [east[0] - middle[0], east[2] - middle[2]], unit: M, half: [ARENA_A, ARENA_B], steps: HOUSE,
    });
  }

  /** Whether boats and water can take the place of the plain ones. */
  get ready(): boolean { return this.boats.ready && this.water.ready; }

  /** The boats and the water of this moment: `level` metres over the arcade floor, or undefined while the basin is dry; `cover` 1 with the awning out. */
  set(ships: readonly BoatMoment[], level: number | undefined, clock: number, cover: number): void {
    const y = this.foot + (level ?? 0) / M;
    this.boats.place(ships.flatMap(fleetParts), y);
    this.water.set(level === undefined ? undefined : { y: y + .004, deep: level - BASIN }, clock, cover, ships.map(({ hull, paint }) => ({ ...hull, tone: [paint[0]!, paint[1]!, paint[2]!] })));
  }
  emit(stage: OwnStage): void { this.water.emit(stage); this.boats.emit(stage); }
  dispose(): void { this.water.dispose(); this.boats.dispose(); }
}
