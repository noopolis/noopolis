// The opened Colosseum: its stairs, corridors, lifts and doors stand where the measured plans have them.
import { describe, expect, it } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import { DECK, drawColosseumBelow, fourfold, HALF_U, HALF_V, NICHES, RAMPS, STRAIGHT_WALLS } from "./colosseum-below.ts";
import { drawColosseumCavea } from "./colosseum-cavea.ts";
import { drawColosseumGround, INNER_STAIRS, INNER_WALLS, PIER_RINGS, QUARTERS, radial, STAIR_END, STREET_STAIRS } from "./colosseum-ground.ts";
import { BALUSTRADES, drawColosseumMarble, TERMINALS } from "./colosseum-marble.ts";
import { inside, without, type Spot } from "./colosseum-masonry.ts";
import { ARENA_DOORS, colosseumSite, ovalDepth, SAND, type ColosseumSite } from "./colosseum-plan.ts";
import { cityMapFor } from "./city-map-crop.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";

const map = cityMapFor("rome"), site = colosseumSite(map, map.buildings.find(({ name }) => name === "Amphitheatrum Flavium")!);
/** Corners of all faces in metres: along the long axis, along the short one, height. */
const corners = (draw: (m: ReturnType<typeof citySolids>, s: ColosseumSite) => void): readonly (readonly [number, number, number])[] => {
  const m = citySolids(), [cx, , cz] = site.put(0, 0, 0);
  draw(m, site);
  return m.faces.flatMap(({ points }) => points.map(([x = 0, y = 0, z = 0]) => { const [u, h, v] = site.along(x - cx, y - site.y0, z - cz); return [u * M, v * M, h * M] as const; }));
};
const ground = corners(drawColosseumGround);
const area = (p: readonly Spot[]): number => Math.abs(p.reduce((n, [x, y], i) => { const [a, b] = p[(i + 1) % p.length]!; return n + x * b - a * y; }, 0)) / 2;

describe("the ground floor", () => {
  it("has thirty-six great stairs, and each climbs from the floor to the second storey", () => {
    expect((STREET_STAIRS.length + INNER_STAIRS.length) * QUARTERS.length).toBe(36);
    const top = (bay: number, axis: number, way: 1 | -1): number => {
      const a = radial({ axis, way }, bay - .5, 18), b = radial({ axis, way }, bay + .5, 18), mid = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2] as const;
      return Math.max(...ground.filter(([u, v]) => Math.hypot(u - mid[0], v - mid[1]) < 3.2).map((p) => p[2]));
    };
    for (const { axis, way } of QUARTERS) for (const bay of [...STREET_STAIRS.map((n) => n - 1), ...INNER_STAIRS]) expect(top(bay, axis, way), `${axis} ${way * bay}`).toBeGreaterThan(9.5);
  });
  it("has its rings of walls at the depths of the plan", () => {
    // Read off the plan along the long and the short axis, metres in from the outside.
    [1.4, 9, 15.1].forEach((d, i) => { expect(Math.abs(PIER_RINGS[i]! - d)).toBeLessThan(.5); });
    expect(Math.abs(STAIR_END - 30.5)).toBeLessThan(.5); expect(Math.abs(INNER_WALLS[1] - 43.8)).toBeLessThan(.5);
    for (const q of QUARTERS) for (const depth of [20, 30, 40]) for (const edge of [1.5, 9.5, 18.5]) expect(ovalDepth(...radial(q, edge, depth))).toBeCloseTo(depth, 1);
  });
  it("lets no floor lie over the tunnel and the hall that it shows", () => {
    const floor: Spot[] = [[0, 0], [10, 0], [10, 10], [0, 10]], hole: Spot[] = [[4, -2], [6, -2], [6, 5], [4, 5]];
    const left = without(floor, [hole]);
    expect(left.reduce((n, p) => n + area(p), 0)).toBeCloseTo(90, 6);
    expect(without(floor, [[[20, 20], [21, 20], [21, 21]]]).reduce((n, p) => n + area(p), 0)).toBeCloseTo(100, 6);
  });
});

describe("the rooms under the arena", () => {
  it("fill the measured space and leave the sand on its boards in the west", () => {
    expect(Math.abs(HALF_U * 2 - 76)).toBeLessThan(.5); expect(Math.abs(HALF_V * 2 - 44)).toBeLessThan(.5);
    expect(STRAIGHT_WALLS.every((v, i) => i === 0 || v < STRAIGHT_WALLS[i - 1]!)).toBe(true);
    const m = citySolids();
    drawColosseumBelow(m, site);
    const covered = (u: number, v: number): boolean => {
      const [x, y, z] = site.put(u, v, SAND);
      return m.faces.some(({ points }) => points.every((p) => Math.abs(p[1]! - y) < .001) && inside([x, z], points.map((p): Spot => [p[0]!, p[2]!])));
    };
    expect(covered(DECK - 12, 3)).toBe(true); expect(covered(DECK + 12, 3)).toBe(false);
  });
  it("has thirty-two lifts at the edge and twenty ramps, with a hatch in the sand over each", () => {
    expect(fourfold(NICHES)).toHaveLength(32); expect(fourfold(RAMPS)).toHaveLength(20);
    const cavea = corners(drawColosseumCavea);
    for (const [u, v] of [...fourfold(NICHES), ...fourfold(RAMPS)]) expect(cavea.some(([x, y, h]) => Math.abs(h + 1.3) < .1 && Math.hypot(x - u, y - v) < 2), `${u} ${v}`).toBe(true);
  });
});

it("fourteen doors open on the arena, and a marble balustrade with a beast or a horn guards each cutting", () => {
  expect(ARENA_DOORS).toHaveLength(14);
  expect(BALUSTRADES).toHaveLength(44); expect(new Set(TERMINALS).size).toBe(3);
  expect(corners(drawColosseumMarble).length).toBeGreaterThan(10_000);
});
