import assert from "node:assert/strict";
import { describe, it } from "vitest";
import type { StreetEdge } from "../../../shared/layout/index.ts";
import { buildCrowdWalkIndex, placeVisibleCrowd, type CrowdDistrict, type CrowdPlaceArea } from "./street-crowd-placement.ts";
import { crowdDistricts } from "./street-crowd-districts.ts";
import { districtKey } from "./street-crowd-keys.ts";

function sidewalk(ax: number, az: number, bx: number, bz: number): StreetEdge {
  return { from: [ax, 0.33, az], to: [bx, 0.33, bz], surface: "sidewalk", length: Math.hypot(bx - ax, bz - az) };
}
const street = (x0: number, x1: number, z: number, step = 10): StreetEdge[] =>
  Array.from({ length: (x1 - x0) / step }, (_, i) => sidewalk(x0 + i * step, z, x0 + (i + 1) * step, z));
const column = (x: number, z0: number, z1: number, step = 10): StreetEdge[] =>
  Array.from({ length: (z1 - z0) / step }, (_, i) => sidewalk(x, z0 + i * step, x, z0 + (i + 1) * step));
const ring = (x0: number, x1: number, z0: number, z1: number): CrowdDistrict["ring"] => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const links = (edges: readonly StreetEdge[], load: number): number[] => edges.flatMap((e) => [e.from[0], e.from[2], e.to[0], e.to[2], load]);

// The rest of the city: two streets and a cross street, with a square on the first.
const city = [...street(0, 100, 0), ...street(0, 100, 40), ...column(50, 0, 40), ...column(0, 40, 60)];
const square: CrowdPlaceArea = { id: "square", x: 20, y: 0.33, z: 0, halfW: 6, halfD: 6 };
// Two districts east of it, each with streets that join the city's streets at a junction on its edge.
const east: CrowdDistrict = { id: "east", ring: ring(100.5, 200, -10, 50) };
const south: CrowdDistrict = { id: "south", ring: ring(-10, 100, 60.5, 120) };
const eastStreets = [...street(100, 200, 0), ...street(100, 200, 40), ...column(150, 0, 40)];
const southStreets = [...column(0, 60, 120), ...street(0, 100, 100), ...column(50, 60, 100)];
const eastPlace: CrowdPlaceArea = { id: "east-square", x: 120, y: 0.33, z: 0, halfW: 6, halfD: 6 };

interface Walker { id: string; x: number; z: number; heading: number; group: string; moving: boolean }

/** Every walker the crowd draws over the whole map: the simulation's travellers include each district's own on its links. */
function draw(edges: readonly StreetEdge[], districts: readonly CrowdDistrict[], places: readonly CrowdPlaceArea[], travelling: number, walkLinks: number[], tick = 30): Walker[] {
  const index = buildCrowdWalkIndex(edges, places, undefined, undefined, [], districts);
  const out: Walker[] = [];
  placeVisibleCrowd({
    index, bounds: [-100, 400, -100, 400], crowd: { at: {}, travelling }, recordedMoving: 0, seed: "rome", renderTick: tick, residentScale: 0.7, walkLinks,
    emit: (at, group, id, moving) => out.push({ id, x: at[0]!, z: at[2]!, heading: at[3]!, group, moving }),
  });
  return out;
}
const inside = (w: Walker, r: CrowdDistrict["ring"]): boolean => w.x >= r[0]![0] && w.x <= r[1]![0] && w.z >= r[0]![1] && w.z <= r[2]![1];
const at = (walkers: readonly Walker[]): string[] => walkers.map((w) => `${w.id} ${w.x.toFixed(4)} ${w.z.toFixed(4)} ${w.heading.toFixed(4)} ${w.group} ${w.moving}`).sort();

describe("districts keep their own crowd", () => {
  const coreLinks = links(city.slice(0, 20), 4);
  const eastLinks = links(eastStreets.slice(0, 6), 5);
  const southLinks = links(southStreets.slice(0, 6), 3);
  const lone = draw(city, [], [square], 240, coreLinks);

  it("draws a city with no district as it always did", () => {
    const again = buildCrowdWalkIndex(city, [square]);
    assert.equal(again.districts, undefined);
    assert.ok(lone.length > 100);
    assert.deepEqual(at(draw(city, [], [square], 240, coreLinks)), at(lone));
  });

  it("leaves every walker, path and heading of the rest of the city identical when a district is added", () => {
    // The simulation's travellers rise by the walkers it puts on the new district's links: the rest of the city's do not change.
    const withEast = draw([...city, ...eastStreets], [east], [square, eastPlace], 240 + 30, [...coreLinks, ...eastLinks]);
    assert.deepEqual(at(withEast.filter((w) => !inside(w, east.ring))), at(lone), "no walker outside the district moved, appeared or went");
    const added = withEast.filter((w) => inside(w, east.ring));
    assert.ok(added.length > 25, "the district draws its own crowd");
    assert.ok(added.every((w) => w.id.startsWith("crowd.east:")), "its walkers are keyed by the district's id");
  });

  it("keeps each district's walkers the same when another is added, and in whatever order they are listed", () => {
    const both = draw([...city, ...eastStreets, ...southStreets], [east, south], [square, eastPlace], 240 + 30 + 18, [...coreLinks, ...eastLinks, ...southLinks]);
    const swapped = draw([...city, ...southStreets, ...eastStreets], [south, east], [square, eastPlace], 240 + 30 + 18, [...coreLinks, ...southLinks, ...eastLinks]);
    assert.deepEqual(at(swapped), at(both), "district order and edge order change nothing");
    const east1 = draw([...city, ...eastStreets], [east], [square, eastPlace], 240 + 30, [...coreLinks, ...eastLinks]);
    assert.deepEqual(at(both.filter((w) => inside(w, east.ring))), at(east1.filter((w) => inside(w, east.ring))), "the first district's walkers are the same with or without the second");
    assert.deepEqual(at(both.filter((w) => !inside(w, east.ring) && !inside(w, south.ring))), at(lone));
  });

  it("does not let a district's busy square or streets weigh, number or seed the rest of the city's paths", () => {
    const plain = buildCrowdWalkIndex(city, [square], undefined, undefined, [[20, 0.33, 0]]);
    const added = buildCrowdWalkIndex([...city, ...eastStreets], [square, eastPlace], undefined, undefined, [[20, 0.33, 0], [120, 0.33, 0]], [east]);
    const core = added.polylines.slice(0, added.districts!.coreCount);
    assert.deepEqual(core.map((p) => [p.index, p.weight, p.length]), plain.polylines.map((p) => [p.index, p.weight, p.length]));
    assert.equal(added.totalWeight, plain.totalWeight);
    assert.ok(added.districts!.parts[0]!.weight > 0);
    assert.deepEqual(added.districts!.placeDistrict, [-1, 0]);
  });

  it("keys a district path by its id and shape, and tells paths that share their ends apart", () => {
    const taken = new Set<string>();
    const pts = [[100, 0.33, 0], [110, 0.33, 0]];
    const a = districtKey("east", pts, taken), b = districtKey("east", pts, taken);
    assert.notEqual(a.key, b.key);
    assert.notEqual(a.seed, b.seed);
    assert.equal(districtKey("east", pts, new Set()).seed, a.seed, "the same shape in the same district always seeds the same");
    assert.notEqual(districtKey("south", pts, new Set()).seed, a.seed);
  });
});

describe("which cities keep district crowds", () => {
  it("does so only for a city that declares an outer district, whatever its map shows", () => {
    assert.deepEqual(crowdDistricts({ mapCity: "rome" }).map((d) => d.id), ["caelian-district", "esquiline-b-district", "esquiline-district", "quirinal-district"]);
    for (const id of ["pompeii", "athens", "amsterdam"]) assert.deepEqual(crowdDistricts({ mapCity: id }), [], id);
    assert.deepEqual(crowdDistricts({}), []);
  });
});
