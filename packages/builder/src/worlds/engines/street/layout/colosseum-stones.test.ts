// The stones near eyes see in the Colosseum: each stands on its place, the cuttings run straight and nothing stands in another.
import { describe, expect, it } from "vitest";
import { citySolids } from "../../../shared/layout/index.ts";
import { colosseumSeating } from "./colosseum-crowd.ts";
import { BAYS, colosseumSite, cuttingBay, cuttingEnd, depthOf, SEAT_DOORS } from "./colosseum-plan.ts";
import { DOOR_WALLS, drawColosseumCavea } from "./colosseum-cavea.ts";
import { drawColosseumPaved, drawColosseumPlain } from "./colosseum-plain.ts";
import { CUTTINGS, ENDS, PARAPET, slopeBeside, stonePlaces } from "./colosseum-stones.ts";
import type { Point3 } from "./street-path-types.ts";
import { cityMapFor } from "./city-map-crop.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";

const map = cityMapFor("rome"), b = map.buildings.find(({ name }) => name === "Amphitheatrum Flavium")!, site = colosseumSite(map, b), places = stonePlaces(site), cuttings = places.filter(({ name }) => name.startsWith("cutting"));
/** Metres to the right, up and towards the arena from the near end of a cutting. */
const seen = (door: (typeof CUTTINGS)[number], [x, y, z]: readonly [number, number, number]): readonly [number, number, number] => {
  const { at: [ox, oy, oz], front } = cuttings[CUTTINGS.indexOf(door)]!, [nx, nz] = [-front[0], -front[1]];
  return [((x - ox) * -nz + (z - oz) * nx) * M, (y - oy) * M, -((x - ox) * nx + (z - oz) * nz) * M];
};

describe("the carved stones", () => {
  it("stand at every column, door and balustrade", () => {
    const count = (...names: readonly string[]): number => places.filter(({ name }) => names.includes(name)).length;
    expect(count("granite", "cipollino")).toBe(80); expect(count("capital")).toBe(84); expect(count("gate", "gate-shut")).toBe(SEAT_DOORS.length - CUTTINGS.length);
    expect(count("cutting-first", "cutting-second")).toBe(44); expect(count(...ENDS)).toBe(88); expect(count("panel")).toBe(CUTTINGS.length * 9);
    for (const { front } of places) expect(Math.hypot(...front)).toBeCloseTo(1, 6);
  });
  it("lie beside a cutting that runs straight and square to its door", () => {
    for (const door of CUTTINGS) for (const x of [-PARAPET.inner, 0, PARAPET.inner]) for (const t of [0, .5, 1]) {
      const radius = door.radius + (cuttingEnd(door) - door.radius) * t, [right, , out] = seen(door, site.at(cuttingBay(door, radius, x), depthOf(radius), door.floor));
      expect(Math.abs(right - x), `${door.bay} ${t}`).toBeLessThan(.01); expect(out).toBeLessThan(.03);
    }
  });
  it("leave the people beside and behind a cutting their room", () => {
    const seats = colosseumSeating(map, b);
    for (const door of CUTTINGS) {
      const { deep, first } = slopeBeside(door);
      for (const { at } of seats) {
        const [x, y, z] = seen(door, at);
        if (Math.abs(z) > 8 || Math.abs(y - first) > 4) continue;
        // A person on a seat is half a metre wide, and their knees reach half a metre before them.
        if (z < .1 && z > -deep - .7) expect(Math.abs(x), `${door.serves} ${door.bay} ${z}`).toBeGreaterThan(PARAPET.outer + .15);
      }
    }
  });
  it("leave no row, step or floor inside a cutting, not even where it ends in the next bay", () => {
    const solid = citySolids(), inside: string[] = [];
    drawColosseumCavea(solid, site); drawColosseumPaved(solid, site);
    const faces = solid.faces.map(({ points }) => points.length > 3 ? points : [...points, points[2]!]);
    for (const door of CUTTINGS) {
      const { rise, first } = slopeBeside(door), { deep } = cuttings[CUTTINGS.indexOf(door)]!, end = deep * slopeBeside(door).deep;
      const [ox, , oz] = cuttings[CUTTINGS.indexOf(door)]!.at;
      for (const points of faces) {
        if (Math.hypot(points[0]![0]! - ox, points[0]![2]! - oz) * M > 12) continue;
        const own = points.map(([x = 0, y = 0, z = 0]) => seen(door, [x, y, z])); if (!own.some(([x, , z]) => Math.abs(x) < 5 && z < 2 && z > -8)) continue;
        const free = Array.from({ length: 81 }, (_, i) => [i % 9 / 8, Math.floor(i / 9) / 8] as const).every(([s, t]) => {
          const [x, y, z] = [0, 1, 2].map((k) => (own[0]![k]! * (1 - s) + own[1]![k]! * s) * (1 - t) + (own[3]![k]! * (1 - s) + own[2]![k]! * s) * t) as [number, number, number];
          return Math.abs(x) > PARAPET.inner - .02 || z > -.05 || z < -end + .02 || y < .05 || y > first - z * rise + PARAPET.high;
        });
        if (!free) inside.push(`${door.serves} ${door.bay}`);
      }
    }
    expect(inside).toEqual([]);
  });
  it("go through walls that stand on the edge of their floor, without a slit", () => {
    const solid = citySolids(); drawColosseumCavea(solid, site);
    for (const [radius, foot] of DOOR_WALLS) for (let bay = 0; bay < BAYS; bay++) {
      const [a, b] = [-.5, .5].map((half) => site.at(bay + half, depthOf(radius), foot)) as [Point3, Point3], long = Math.hypot(b[0] - a[0], b[2] - a[2]);
      for (const { points } of solid.faces) for (const [x = 0, y = 0, z = 0] of points) {
        const along = ((x - a[0]) * (b[0] - a[0]) + (z - a[2]) * (b[2] - a[2])) / long, off = ((x - a[0]) * (b[2] - a[2]) - (z - a[2]) * (b[0] - a[0])) / long;
        if (Math.abs(y - a[1]) * M < .001 && along > .001 && along < long - .001 && Math.abs(off) * M < .12) expect(Math.abs(off) * M, `${radius} ${bay}`).toBeLessThan(.001);
      }
    }
  });
  it("have plain fellows for far eyes, and floors of slabs in rings round them", () => {
    const plain = citySolids(), paved = citySolids();
    drawColosseumPlain(plain, site); drawColosseumPaved(paved, site);
    expect(plain.faces.length).toBeLessThan(8000); expect(paved.faces.length).toBeGreaterThan(4000);
    // A slab lies along its row: its near edge runs with the ring, within the bend of one bay.
    const slab = paved.faces.find(({ points }) => points.length === 4 && Math.hypot(points[1]![0]! - points[0]![0]!, points[1]![2]! - points[0]![2]!) * M < 2)!, [p, q] = slab.points as [number[], number[]];
    const [cx, , cz] = site.put(0, 0, 0), out = Math.hypot(p[0]! - cx, p[2]! - cz) - Math.hypot(q[0]! - cx, q[2]! - cz);
    expect(Math.abs(out) * M).toBeLessThan(.6);
  });
});
