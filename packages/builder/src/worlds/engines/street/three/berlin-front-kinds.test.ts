import { beforeAll, describe, expect, it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { loadCityRoofFaces } from "#city-maps";
import type { Point2 } from "../../../shared/layout/index.ts";
import { facadeDetailedFragmentShader, facadeFragmentShader } from "../../../shared/three/index.ts";
import { cityMap, type CityMap } from "../layout/city-map-data.ts";
import { withRealRoofs } from "../layout/city-map-real-roofs.ts";
import { frontStyle } from "../layout/facade-bays.ts";
import { Front, frontOf, frontSeed, hasPart, shaderHeight } from "../layout/surveyed-fronts.ts";
import { drawAltbauFront } from "./city-backdrop-altbau.ts";
import { shellOf } from "./city-backdrop-buildings.ts";
import { facadeWall } from "./city-backdrop-facades.ts";
import type { BackdropSink, FacadeSink } from "./city-backdrop-sink.ts";
import { piece } from "./city-backdrop-wall-pieces.ts";
import type { ExposedEdge } from "./city-backdrop-zakkyo.ts";

type P3 = readonly [number, number, number];
const edge: ExposedEdge[] = [{ index: 0, a: [0, 0], b: [12, 0], length: 12 }];
let map: CityMap, roofed: CityMap;
beforeAll(async () => {
  map = cityMap("berlin");
  roofed = withRealRoofs(map, await loadCityRoofFaces("berlin"));
});
const altbau = () => map.buildings.find((b) => !b.outline && !b.hidden && b.use === "house")!;

/** The points of the parts that stand out of a front, and of the walls drawn with them. */
function dress(front: number, length = 12): { parts: P3[]; walls: P3[] } {
  const parts: P3[] = [], walls: P3[] = [], building = altbau();
  const sink = { quad: (...a: unknown[]) => { for (const p of a.slice(0, 4)) parts.push(p as P3); } } as unknown as BackdropSink;
  const facades = { vertex: (x: number, y: number, z: number) => { walls.push([x, y, z]); } } as unknown as FacadeSink;
  const shell = { ...shellOf(building, building, "berlin"), building, floor: 0, top: 11, seed: frontSeed(3, front), area: 300, gable: undefined, front };
  drawAltbauFront(sink, "berlin", shell as unknown as Parameters<typeof drawAltbauFront>[2], length === 12 ? edge : [{ index: 0, a: [0, 0], b: [length, 0], length }], 9, facades);
  return { parts, walls };
}
const out = (points: readonly P3[]): number => Math.max(0, ...points.map((p) => -p[2]));

describe("Berlin fronts a street photo has shown", () => {
  it("puts the front of the photo on the house, and only with the surveyed file", () => {
    const old = roofed.buildings[1241]!, slab = roofed.buildings[1255]!;
    expect(frontOf(old.front!)).toBe(Front.old);
    expect(hasPart(old.front!, Front.shops) && hasPart(old.front!, Front.bays)).toBe(true);
    expect(frontOf(slab.front!)).toBe(Front.slab);
    expect(map.buildings.some((b) => b.front !== undefined)).toBe(false);
    expect(shellOf(old, old, "berlin").style).toBe(frontStyle(old.front!));
  });

  it("draws no balconies where the photo shows none", () => {
    for (const i of [1241, 1128, 1103]) expect(hasPart(roofed.buildings[i]!.front!, Front.balconies), String(i)).toBe(false);
    expect(out(dress(Front.old | Front.balconies).parts)).toBeCloseTo(0.4, 1);
    expect(out(dress(Front.old).parts)).toBeCloseTo(0.16, 5);
    expect(dress(Front.plain).parts).toEqual([]);
    expect(dress(Front.slab).parts).toEqual([]);
    expect(dress(Front.slab | Front.balconies).parts.length).toBeGreaterThan(0);
  });

  it("draws a bay window with walls of its own, between the ground floor and the eave", () => {
    const { walls } = dress(Front.old | Front.bays);
    expect(out(walls)).toBeCloseTo(0.36, 5);
    expect(Math.min(...walls.map((p) => p[1]))).toBeGreaterThan(1.4);
    expect(Math.max(...walls.map((p) => p[1]))).toBeLessThan(9);
    expect(dress(Front.old).walls).toEqual([]);
  });

  it("puts the storeys and window columns where the photo has them", () => {
    // The corner house in Linienstrasse: four storeys of plain windows 2.35 m apart, the ground floor 5.3 m high.
    const house = roofed.buildings[652]!, shell = shellOf(house, house, "berlin"), grid = shell.grid!, rows = new Map<number, number>(), bays: number[] = [];
    expect([grid.bay, grid.ground, grid.storey].map((n) => Math.round(n * CITY_UNIT * 10) / 10)).toEqual([2.4, 5.3, 3.9]);
    const facades = { vertex: (...v: number[]) => { rows.set(v[1]!, v[6]!); bays.push(v[5]!); } } as unknown as FacadeSink;
    const wall = facadeWall(shell.style, shell.seed, 14, shell.area, 1, true, grid.bay), a: Point2 = [0, 0], b: Point2 = [14, 0];
    for (const y of [grid.ground / 2, grid.ground, grid.ground + grid.storey]) piece(facades, shell, { a, wall, shade: 1, roof: [30, 30], color: shell.wall }, a, b, shell.floor, shell.floor, shell.floor + y, shell.floor + y);
    expect(rows.get(shell.floor)).toBeCloseTo(0, 6);
    expect(rows.get(shell.floor + grid.ground / 2)).toBeCloseTo(0.825, 6);
    expect(rows.get(shell.floor + grid.ground)).toBeCloseTo(1.65, 6);
    expect(rows.get(shell.floor + grid.ground + grid.storey)).toBeCloseTo(2.95, 6);
    expect(Math.max(...bays)).toBeCloseTo(Math.round(14 / grid.bay), 6);
    // Every other house keeps the storeys of the shader.
    expect(shaderHeight(undefined, 4.2)).toBe(4.2);
  });

  it("paints every wall of a house in the colour of its photo, also one too short for the colour map", () => {
    const corner = roofed.buildings[1059]!, shell = shellOf(corner, corner, "berlin");
    expect(shell.wall).toEqual(corner.paint);
    expect(facadeWall(shell.style, shell.seed, 0.4, shell.area, 1, !!shell.front).code).not.toBe(facadeWall(shell.style, shell.seed, 0.4, shell.area, 1, false).code);
    expect(map.buildings.some((b) => b.paint)).toBe(false);
  });

  it("puts the loggias of a slab at the end of the front where the photo has them", () => {
    const along = (front: number): number[] => dress(front, 10.8).parts.map((p) => p[0]);
    expect(Math.min(...along(Front.slab | Front.balconies))).toBeLessThan(0.1);
    expect(Math.max(...along(Front.slab | Front.balconies))).toBeLessThan(10);
    expect(Math.min(...along(Front.slab | Front.balconies | Front.last))).toBeGreaterThan(0.8);
    expect(Math.max(...along(Front.slab | Front.balconies | Front.last))).toBeGreaterThan(10.7);
    expect(hasPart(roofed.buildings[1255]!.front!, Front.last)).toBe(true);
  });

  it("tells the shader of the Detailed look, and only that one", () => {
    expect(frontSeed(255, Front.slab | Front.shops)).toBe(31 + 32 * 5);
    expect(facadeDetailedFragmentShader).toContain("frontKnown=true");
    expect(facadeFragmentShader).not.toContain("frontKnown");
  });
});
