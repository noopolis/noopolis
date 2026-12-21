import { describe, expect, it } from "vitest";
import { loadCityPageFiles } from "#city-maps";
import { cityMap, decodeCityMap, type CityMap, type MapRings } from "./city-map-data.ts";
import { COVER_KINDS } from "./city-map-format.ts";
import { isPaged, loadCityOverview } from "./city-paged.ts";
import { pointInRing } from "./city-map-plane.ts";
import { cityById, cityIds } from "./city-registry.ts";
import { signedArea } from "./city-map-clip.ts";
import { ringsOffWater } from "./city-map-squares.ts";
import type { Point2 } from "./street-path-types.ts";

const STEP = 0.25;
const inside = (rings: MapRings, x: number, z: number): boolean =>
  pointInRing([x, z], rings[0] ?? []) && !rings.slice(1).some((hole) => pointInRing([x, z], hole));

/** Square area over mapped water, sampled every quarter unit, with the largest spot's square. */
function squaresOverWater(map: CityMap): { area: number; worst: { name: string; at: [number, number]; area: number } } {
  const water = map.water.map((rings) => ({ rings, box: boxOf(rings[0] ?? []) }));
  let area = 0, worst = { name: "", at: [0, 0] as [number, number], area: 0 };
  for (const square of map.cover) {
    if (square.kind !== "square") continue;
    const [l, r, n, f] = square.box, near = water.filter(({ box }) => box[0] <= r && box[1] >= l && box[2] <= f && box[3] >= n);
    if (!near.length) continue;
    let here = 0, sx = 0, sz = 0;
    for (let x = l + STEP / 2; x < r; x += STEP)
      for (let z = n + STEP / 2; z < f; z += STEP)
        if (inside(square.rings, x, z) && near.some(({ rings }) => inside(rings, x, z))) { here += STEP * STEP; sx += x; sz += z; }
    area += here;
    if (here > worst.area) worst = { name: square.name ?? "", at: [sx / (here / STEP / STEP), sz / (here / STEP / STEP)], area: here };
  }
  return { area, worst };
}

function boxOf(ring: readonly (readonly [number, number])[]): [number, number, number, number] {
  return [Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0])), Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[1]))];
}

const rect = (l: number, r: number, n: number, f: number): Point2[] => [[l, n], [r, n], [r, f], [l, f]];
const bank = (rings: Point2[][]) => ({ rings, box: boxOf(rings[0]!) });
// Land left: each piece's outline less its holes.
const land = (pieces: MapRings[]): number => pieces.reduce((sum, [outer, ...holes]) =>
  sum + Math.abs(signedArea(outer!)) - holes.reduce((h, hole) => h + Math.abs(signedArea(hole)), 0), 0);

describe("ringsOffWater", () => {
  const square = [rect(0, 10, 0, 10)];
  it("cuts a square in two where a canal crosses it", () => {
    const pieces = ringsOffWater(square, [bank([rect(4, 6, -5, 15)])]);
    expect(pieces).toHaveLength(2);
    expect(land(pieces)).toBeCloseTo(80, 4);
  });
  it("trims a square drawn out over a river's bank, and leaves one clear of the water whole", () => {
    expect(land(ringsOffWater(square, [bank([rect(7, 20, -5, 15)])]))).toBeCloseTo(70, 4);
    expect(ringsOffWater(square, [bank([rect(20, 30, 0, 10)])])).toEqual([square]);
  });
  it("opens a hole for a pond inside a square and keeps an island in the water", () => {
    const pond = ringsOffWater(square, [bank([rect(3, 5, 3, 5)])]);
    expect(pond).toHaveLength(1);
    expect(land(pond)).toBeCloseTo(96, 4);
    expect(land(ringsOffWater(square, [bank([rect(-5, 15, -5, 15), rect(2, 4, 2, 4)])]))).toBeCloseTo(4, 4);
  });
});

async function* squareMaps(id: string) {
  if (!isPaged(cityById(id))) {
    yield cityMap(id);
    return;
  }
  const overview = await loadCityOverview(id);
  expect(overview.pages.size).toBeGreaterThan(0);
  for (const key of overview.pages.keys()) {
    const files = await loadCityPageFiles(id, key);
    if (files.map.water.rings.length && files.map.cover.kind.includes(COVER_KINDS.indexOf("square")))
      yield decodeCityMap(id, files, "kept");
  }
}

describe("city squares", () => {
  for (const city of cityIds())
    it(`${city}: no square paves the water`, async () => {
      let area = 0, worst;
      for await (const map of squareMaps(city)) {
        const page = squaresOverWater(map);
        area += page.area;
        if (!worst || page.worst.area > worst.area) worst = page.worst;
      }
      console.log("SQW", city, area.toFixed(2), JSON.stringify(worst));
      expect(area, `${city}, worst at ${JSON.stringify(worst)}`).toBeLessThanOrEqual(0.5);
    }, 300_000);
});
