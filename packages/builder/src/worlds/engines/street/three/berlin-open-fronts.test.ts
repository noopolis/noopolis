import { beforeAll, describe, expect, it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { loadCityRoofFaces } from "#city-maps";
import { CUT, wallShade, facadeDetailedFragmentShader, facadeFragmentShader } from "../../../shared/three/index.ts";
import { cityMap, type CityMap, type MapBuilding } from "../layout/city-map-data.ts";
import { withRealRoofs } from "../layout/city-map-real-roofs.ts";
import { Front, frontOf, Stucco } from "../layout/surveyed-fronts.ts";
import { drawBuildings, shellOf } from "./city-backdrop-buildings.ts";
import { BackdropSink, FacadeSink } from "./city-backdrop-sink.ts";

// The three new houses beside the Friedrichswerder church, and the south passage over Oberwallstrasse.
const BOXES = 3599, BOWS = 3600, ROWS = 3601, PASSAGE = 5039;
let roofed: CityMap;
beforeAll(async () => { roofed = withRealRoofs(cityMap("berlin"), await loadCityRoofFaces("berlin")); });

type Point = readonly [number, number, number];
interface Triangle { points: Point[]; style: number; face: number[][]; tag: number }
function drawn(house: MapBuilding): { walls: Triangle[]; solids: Point[] } {
  const flat = new BackdropSink(), facades = new FacadeSink();
  drawBuildings(flat, { facades, red: new Map() }, [house], [], (b) => b, {}, roofed);
  const f = [...facades.result()], s = [...flat.result()], walls: Triangle[] = [];
  for (let i = 0; i < f.length; i += 30) {
    const at = [0, 10, 20].map((o) => f.slice(i + o, i + o + 10));
    walls.push({ points: at.map((v) => [v[0]!, v[1]!, v[2]!]), style: Math.floor(at[0]![9]! / 128) % 8, face: at.map((v) => v.slice(6, 9)), tag: Math.floor(at[0]![3]! / 2) });
  }
  return { walls, solids: Array.from({ length: s.length / 6 }, (_, i) => [s[i * 6]!, s[i * 6 + 1]!, s[i * 6 + 2]!]) };
}
const area = ([a, b, c]: Point[]): number => {
  const u = b!.map((v, i) => v - a![i]!), w = c!.map((v, i) => v - a![i]!);
  return Math.hypot(u[1]! * w[2]! - u[2]! * w[1]!, u[2]! * w[0]! - u[0]! * w[2]!, u[0]! * w[1]! - u[1]! * w[0]!) / 2;
};
/** How far a point is behind the ring of a house's walls (or in front of it), in metres. */
function behind(house: MapBuilding, [x, , z]: Point): number {
  const ring = house.rings[0]!;
  return Math.min(...ring.map(([ax, az], i) => {
    const [bx, bz] = ring[(i + 1) % ring.length]!, l2 = (bx - ax) ** 2 + (bz - az) ** 2 || 1;
    const t = Math.min(1, Math.max(0, ((x - ax) * (bx - ax) + (z - az) * (bz - az)) / l2));
    return Math.hypot(ax + (bx - ax) * t - x, az + (bz - az) * t - z);
  })) * CITY_UNIT;
}

describe("the new houses beside the Friedrichswerder church", () => {
  it("are mostly wall, with windows in it", () => {
    for (const i of [BOXES, BOWS, ROWS]) {
      const house = roofed.buildings[i]!, { walls } = drawn(house);
      expect(frontOf(house.front!), String(i)).toBe(Front.open);
      // Upright on the line of the front, against the holes: everything set back is an opening.
      const upright = walls.filter((t) => Math.abs(t.points[0]![1] - t.points[1]![1]) + Math.abs(t.points[1]![1] - t.points[2]![1]) > 0.01);
      const front = upright.filter((t) => t.points.every((p) => behind(house, p) < 0.05)).reduce((n, t) => n + area(t.points), 0);
      const glass = walls.filter((t) => t.style === 7).reduce((n, t) => n + area(t.points), 0);
      expect(glass, String(i)).toBeGreaterThan(0);
      expect(front, String(i)).toBeGreaterThan(glass);
    }
  });

  it("have loggias deeper than a metre, and round balconies that stand out", () => {
    const deepest = (i: number): number => Math.max(...drawn(roofed.buildings[i]!).walls.flatMap((t) => t.points.map((p) => behind(roofed.buildings[i]!, p))));
    for (const i of [BOXES, BOWS, ROWS]) expect(deepest(i), String(i)).toBeGreaterThan(1);
    const { solids } = drawn(roofed.buildings[BOWS]!), floor = shellOf(roofed.buildings[BOWS]!, roofed.buildings[BOWS]!, "berlin").floor;
    expect(solids.filter((p) => p[1] > floor + 2 && behind(roofed.buildings[BOWS]!, p) > 0.7).length).toBeGreaterThan(100);
  });

  it("have loggias in the shade: the shader reads it beside the colour, which is the house's own everywhere", () => {
    for (const i of [BOXES, BOWS, ROWS]) {
      const house = roofed.buildings[i]!, deep = drawn(house).walls.filter((t) => t.style === 0 && t.tag >= 128 && t.points.every((p) => behind(house, p) > 0.9));
      expect(deep.length, String(i)).toBeGreaterThan(4);
      for (const t of deep) expect(t.tag, String(i)).toBeLessThan(128 + wallShade(0.8));
    }
    expect(facadeDetailedFragmentShader).toContain("wallAlbedo*=(finishKind-");
    // Every number the wall's vertices carry in this way is still exact in a 32 bit float beside the red of its colour.
    expect(Math.fround(2 * (128 + wallShade(1)) + 0.5)).toBe(2 * (128 + wallShade(1)) + 0.5);
  });

  it("have rails of glass, not of the colour the shader gives to the solid parts of a house", () => {
    // Over 0.56 in each channel a part keeps its own colour (shared/three/house-colors.test.ts).
    for (const i of [BOXES, BOWS, ROWS]) {
      const flat = new BackdropSink();
      drawBuildings(flat, { facades: new FacadeSink(), red: new Map() }, [roofed.buildings[i]!], [], (b) => b, {}, roofed);
      const v = [...flat.result()], blue = Array.from({ length: v.length / 6 }, (_, k) => v.slice(k * 6 + 3, k * 6 + 6)).filter(([r, , b]) => b! - r! > 0.1);
      expect(blue.length, String(i)).toBeGreaterThan(20);
      for (const ink of blue) expect(Math.min(...ink), String(i)).toBeGreaterThan(0.56);
    }
  });

  it("have nothing over their eave, and nothing in the street", () => {
    for (const i of [BOXES, BOWS, ROWS]) {
      const house = roofed.buildings[i]!;
      for (const t of drawn(house).walls) for (const p of t.points) {
        expect(p[1], String(i)).toBeLessThanOrEqual(house.top + 0.5);
        expect(Number.isFinite(p[0] + p[2])).toBe(true);
      }
    }
  });
});

describe("the south passage over Oberwallstrasse", () => {
  it("is of cut stone, with the stones of its ring fanned out", () => {
    const house = roofed.buildings[PASSAGE]!, cut = drawn(house).walls.filter((t) => t.tag >= 128);
    expect(house.stucco).toBe(Stucco.ashlar);
    expect(cut.length).toBeGreaterThan(200);
    for (const t of cut) expect([t.tag, t.style]).toEqual([128 + Stucco.ashlar, 0]);
    // On the ring the shader counts stones along the curve: more courses than fit into its height.
    const ring = cut.filter((t) => t.face.every(([along]) => Math.abs(along! - CUT.wide / 4) < 1e-6));
    expect(Math.max(...ring.flatMap((t) => t.face.map(([, up]) => up!)))).toBeGreaterThan(CUT.foot + 20 * CUT.high);
    // The other passages stay as they are.
    for (const b of roofed.buildings) if (b.arch && b.index !== PASSAGE) expect(b.stucco ?? 0, String(b.index)).toBeLessThan(Stucco.ashlar);
  });

  it("has its joints in the Detailed look only", () => {
    expect(facadeDetailedFragmentShader).toContain("bool rough=up<");
    expect(facadeFragmentShader).not.toContain("bool rough=up<");
  });
});
