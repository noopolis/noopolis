import { expect, test } from "vitest";
import { bridgeArches, archLift } from "../layout/city-bridge-arches.ts";
import { waterLevel } from "../layout/city-canal-level.ts";
import { Obstacles } from "../layout/city-canal-routes.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT, WAY_BRIDGE } from "../layout/city-map-format.ts";
import { BRIDGE_Y } from "../layout/city-map-levels.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { deckWidth } from "../layout/city-map-way-width.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { drawBridgeStructures } from "./city-bridge-structures.ts";

const map = cityMap("amsterdam"), water = waterLevel(map.city);
function heights(ways: number[]): number[] {
  const sink = new BackdropSink();
  drawBridgeStructures(sink, map, ways);
  return Array.from(sink.result().filter((_, i) => i % 6 === 1));
}

test("the Keizersbrug piers stand in the canal, clear of the street, and block boat traffic", () => {
  const index = map.ways.findIndex(w => w.name === "Keizersbrug");
  expect(map.ways[index]?.piers).toHaveLength(2);
  // No width on the road itself. The perpendicular section through the OSM deck is about 8.5 metres.
  expect(deckWidth(map.ways[index]!) * CITY_UNIT).toBeCloseTo(8.5, 1);
  const y = heights([index]);
  expect(Math.min(...y)).toBeLessThan(water);
  expect(Math.max(...y)).toBeLessThan(BRIDGE_Y);
  const steps = Obstacles.of(map);
  let result = steps.next();
  while (!result.done) result = steps.next();
  for (const [x, z] of [[313.84, 91.42], [316.47, 95.26]] as const) {
    expect(map.buildingsNear(x, z)).toEqual([]);
    expect(result.value.open(x, z)).toBe(false);
  }
});

test("fixed spans have no elevated machinery and every measured way has its mapped width", () => {
  const fixed: number[] = [];
  for (const [i, way] of map.ways.entries()) {
    if (!(way.flags & WAY_BRIDGE)) continue;
    if (way.width) expect(deckWidth(way)).toBe(way.width);
    if (way.bridge?.bowstring) {
      // The truss rises at the two rims. Its ties must stay outside the travel lane.
      const sink = new BackdropSink();
      drawBridgeStructures(sink, map, [i]);
      const vertices = sink.result();
      let clearance = Infinity;
      for (let j = 0; j < vertices.length; j += 6) {
        if (vertices[j + 1]! <= BRIDGE_Y + 1.1 / CITY_UNIT) continue;
        const distances = way.points.slice(1).map((b, n) =>
          projectOnSegment([vertices[j]!, vertices[j + 2]!], way.points[n]!, b).distance);
        clearance = Math.min(clearance, ...distances);
      }
      expect(clearance).toBeLessThan(Infinity);
      expect(clearance).toBeGreaterThan(deckWidth(way) / 2 - .1);
    } else if (!way.bridge?.movable) fixed.push(i);
  }
  for (const way of map.ways) for (const pier of way.piers ?? []) {
    const footprint = new Set(pier.map(String));
    const [x, z] = pier[0]!;
    expect(map.buildingsNear(x, z).some(b => b.rings[0]?.every(p => footprint.has(String(p))))).toBe(false);
  }
  const y = heights(fixed);
  expect(y.length).toBeGreaterThan(100);
  expect(Math.max(...y)).toBeLessThan(BRIDGE_Y + 1.1 / CITY_UNIT);
});

test("only the middle of the eight metre wide Magere Brug carries the double balance beams", () => {
  const spans = map.ways.filter(w => w.bridge?.name === "Magere Brug");
  expect(spans).toHaveLength(3);
  for (const span of spans) expect(deckWidth(span) * CITY_UNIT).toBeCloseTo(8);
  const moving = spans.filter(w => w.bridge?.overhead === "double");
  expect(moving).toHaveLength(1);
  const index = map.ways.indexOf(moving[0]!);
  expect(Math.max(...heights([index]))).toBeGreaterThan(BRIDGE_Y + 4 / CITY_UNIT);
  const arch = bridgeArches(map, water).find(a => a.way === index)!;
  expect(archLift(arch, 0)).toEqual(archLift(arch, .5));
});

test("an overhead lift clears the sidewalk as well as the tagged cycle lane", () => {
  for (const name of ["Pelikaanbrug", "Nijlpaardenbrug"]) {
    const index = map.ways.findIndex(w => w.bridge?.name === name && w.bridge.movable);
    const way = map.ways[index]!, [left, right] = way.bridge!.edges!;
    expect(right! - left!).toBeGreaterThan(deckWidth(way));
    expect(way.bridge!.overhead).toBe("single");
    expect(Math.max(...heights([index]))).toBeGreaterThan(BRIDGE_Y + 4 / CITY_UNIT);
  }
});
