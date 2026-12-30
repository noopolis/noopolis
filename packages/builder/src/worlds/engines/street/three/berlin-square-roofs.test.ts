import { readFileSync } from "node:fs";
import { beforeAll, expect, it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { loadCityRoofFaces } from "#city-maps";
import { inFootprint, type Point2 } from "../../../shared/layout/index.ts";
import { cityMap, type CityMap } from "../layout/city-map-data.ts";
import { withRealRoofs } from "../layout/city-map-real-roofs.ts";
import { drawRoofModel } from "../layout/city-map-roof-draw.ts";
import { roofHeight } from "../layout/city-map-roof-model.ts";
import { facadeFloats, FacadeStyle, unpackFacade } from "../../../shared/three/index.ts";
import { Front, frontOf } from "../layout/surveyed-fronts.ts";
import { onSquare } from "./berlin-square-paving.ts";
import { drawBuildings, shellOf } from "./city-backdrop-buildings.ts";
import { BackdropSink, FacadeSink, triangulate, type Point3 } from "./city-backdrop-sink.ts";
import { STOREY } from "./city-backdrop-wall-pieces.ts";

const east = [3230, 3254, 3256, 3259, 3294, 3307], west = [3654, 3655, 3659];
const north = [3271, 3273, 3276, 3280], south = [3652];
type Side = { a: Point2; b: Point2; top: readonly [number, number] };

const houses = [...east, ...west, ...north, ...south];
let map: CityMap;
beforeAll(async () => {
  map = withRealRoofs(cityMap("berlin"), await loadCityRoofFaces("berlin"));
});

// Invert the square's rotation. Survey rows start at (east, south) in metres and run east at 1 m intervals.
const [e0, s0] = onSquare(0, 0), [e1, s1] = onSquare(1, 0);
function position(east: number, south: number): Point2 {
  const x = east - e0, z = south - s0, c = e1 - e0, s = s1 - s0;
  return [(c * x + s * z) / CITY_UNIT ** 2, (c * z - s * x) / CITY_UNIT ** 2];
}

it("limits roof area more than 2 m above the laser to 20 square metres per house", () => {
  // Berlin laser medians above 34.1 m in decimetres, continued east with the 1 m surface survey.
  // Stay 2 m inside the footprint. Omit mixed wall returns where the 3 by 3 m neighbourhood jumps over 4 m.
  const file = new URL("./berlin-square-heights.test.json", import.meta.url);
  const rows = JSON.parse(readFileSync(file, "utf8")) as Record<number, [number, number, ...number[]][]>;
  const { buildings } = map;
  for (const id of houses) {
    const house = buildings[id]!, roof = shellOf(house, house, "berlin").model!;
    let high = 0;
    expect(rows[id]!.length).toBeGreaterThan(0);
    for (const [east, south, ...heights] of rows[id]!) {
      for (const [i, dm] of heights.entries()) {
        const height = roofHeight(roof, ...position(east + i, south)) * CITY_UNIT;
        if (height > dm / 10 + 2) high++;
      }
    }
    expect.soft(high, String(id)).toBeLessThanOrEqual(20);
  }
});

it("steps from both slopes to a windowed court wall and the measured low roof", () => {
  // East coordinates of the street eave, ridge, inner eave and court along each section.
  for (const [id, south, outer, ridge, inner, court, level] of [
    [3294, -9, 107, 112, 116, 121, 10.8],
    [3659, -7, -48, -55, -61, -68, 13.3],
    [3655, -116, -48, -55, -61, -65, 12.5],
    [3655, -104, -48, -55, -61, -65, 8.4],
    [3655, -81, -48, -55, -61, -65, 12.7],
  ] as const) {
    const house = map.buildings[id]!, roof = shellOf(house, house, "berlin").model!;
    const height = (east: number): number => roofHeight(roof, ...position(east, south)) * CITY_UNIT;
    expect(height(ridge)).toBeGreaterThan(Math.max(height(outer), height(inner)) + 3);
    expect(height(inner) - height(court)).toBeGreaterThan(STOREY * CITY_UNIT);
    expect(Math.abs(height(court) - level)).toBeLessThan(.5);
  }
});

it("keeps windows on exposed street walls wider than five metres, including corner returns", () => {
  for (const id of houses) {
    const house = map.buildings[id]!, shell = shellOf(house, house, "berlin");
    const facades = new FacadeSink(2048), sink = new BackdropSink(2048, "berlin");
    const around = map.buildings.filter(b => b !== house && !b.hidden && Math.hypot(
      b.centre[0] - house.centre[0], b.centre[1] - house.centre[1]) < 120);
    drawBuildings(sink, { facades, red: new Map() }, [house], around,
      b => b.partOf === undefined ? b : map.buildings[b.partOf]!, {}, map);
    const d = facades.data, palace = frontOf(shell.front ?? 0) === Front.palace;
    let widest = 0;
    for (let i = 0; i < facades.floats; i += 3 * facadeFloats) {
      // The first two vertices of a wall panel span its foot, after clipping against neighbours.
      const j = i + facadeFloats;
      if (Math.abs(d[i + 1]! - shell.floor) > .001 || Math.abs(d[j + 1]! - shell.floor) > .001) continue;
      const width = Math.hypot(d[i]! - d[j]!, d[i + 2]! - d[j + 2]!) * CITY_UNIT;
      widest = Math.max(widest, width);
      if (width <= 5) continue;
      const { style, bay } = unpackFacade(d[i + 9]!);
      expect(style, String(id)).not.toBe(FacadeStyle.blank);
      // The palace shader treats a bay below 1.4 units as the blind cheek of a projection.
      if (palace) expect(bay, String(id)).toBeGreaterThanOrEqual(1.4);
    }
    expect(widest, String(id)).toBeGreaterThan(5);
  }
});

// A high edge must have a wall all the way up to it. Ignore planes hidden under a higher piece.
function supported(sides: Side[], x: number, z: number, y: number): boolean {
  return sides.some(({ a, b, top }) => {
    const dx = b[0] - a[0], dz = b[1] - a[1];
    const t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz)));
    return Math.hypot(x - a[0] - t * dx, z - a[1] - t * dz) < .02 && Math.abs(y - top[0] - t * (top[1] - top[0])) < .065;
  });
}

it("closes every roof over the square with slopes or windowed setback walls", () => {
  const { buildings } = map;
  const blank: number[] = [], loose: number[] = [];
  for (const id of houses) {
    const building = buildings[id]!, model = shellOf(building, building, "berlin").model!;
    const slopes: Point3[][] = [], sides: Side[] = [];
    drawRoofModel(model, building.rings, 0, {
      slope(a, b, c) { slopes.push([a, b, c]); },
      side(a, b, low, top) {
        const left = top[0] - low[0], right = top[1] - low[1];
        // raisedSide fits windows only when both ends can take a full storey.
        if (Math.max(left, right) * CITY_UNIT > 1 && Math.min(left, right) < STOREY) blank.push(id);
        sides.push({ a, b, top });
      },
    }, triangulate);
    if (id === 3280 || id === 3259) {
      const survey = id === 3280 ? 28.4 : 24;
      expect(sides.length).toBeGreaterThan(0);
      for (const { top } of sides) for (const h of top) expect(h * CITY_UNIT).toBeCloseTo(survey, 1);
    }
    for (const face of slopes) for (const [j, a] of face.entries()) {
      const b = face[(j + 1) % 3]!, c = face[(j + 2) % 3]!;
      const dx = b[0] - a[0], dz = b[2] - a[2], length = Math.hypot(dx, dz);
      if (length < .01) continue;
      const out = Math.sign(dx * (c[2] - a[2]) - dz * (c[0] - a[0])) * .004 / length;
      const count = Math.ceil(length * CITY_UNIT);
      for (let k = 0; k < count; k++) {
        const t = (k + .5) / count, x = a[0] + t * dx, z = a[2] + t * dz, y = a[1] + t * (b[1] - a[1]);
        const across: Point2 = [x + dz * out, z - dx * out];
        if (roofHeight(model, ...across) >= y - .07 || !inFootprint(across, building.rings)) continue;
        if (!supported(sides, x, z, y)) loose.push(id);
      }
    }
  }
  expect([...new Set(blank)]).toEqual([]);
  expect([...new Set(loose)]).toEqual([]);
});

it("meets the curved nave of the French church at one eave without dropping to the porch roof", () => {
  const church = map.buildings[3261]!, roof = shellOf(church, church, "berlin").model!;
  const ring = church.rings[0]!, heights: number[] = [];
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length]!;
    for (let j = 0; j < 10; j++) {
      const x = a[0] + (b[0] - a[0]) * j / 10, z = a[1] + (b[1] - a[1]) * j / 10;
      const [east, south] = onSquare(x, z);
      if (east < -2 || (east < 0 && south > -89 && south < -83)) continue;
      heights.push(roofHeight(roof, x, z) * CITY_UNIT);
    }
  }
  expect(Math.min(...heights)).toBeGreaterThan(12.45);
  expect(Math.max(...heights)).toBeLessThan(13.15);
  expect(roofHeight(roof, ...position(12, -86)) * CITY_UNIT).toBeGreaterThan(23);
  expect(roofHeight(roof, ...position(-5, -86)) * CITY_UNIT).toBeLessThan(5);
});

it("keeps the square's pitched clay roofs in a muted red brown range", () => {
  for (const id of [3259, 3261, 3273, 3276, 3294, 3655, 3659]) {
    const building = map.buildings[id]!;
    const roof = shellOf(building, building, "berlin").model!;
    const tiles = roof.pieces.filter(piece => piece.paint?.cover === 1);
    expect(tiles.length, String(id)).toBeGreaterThan(0);
    for (const tile of tiles) {
      const [red, green, blue] = tile.paint!.color;
      expect(red).toBeLessThan(.36);
      expect(red - green).toBeGreaterThan(.035);
      expect(red - green).toBeLessThan(.13);
      expect(green - blue).toBeGreaterThan(0);
      expect(green - blue).toBeLessThan(.05);
    }
  }
});
