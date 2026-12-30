import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { loadCityRoofFaces } from "#city-maps";
import type { Point2 } from "../../../shared/layout/index.ts";
import { facadeDetailedFragmentShader, facadeFragmentShader } from "../../../shared/three/index.ts";
import { cityMap, type CityMap } from "../layout/city-map-data.ts";
import { mapLandmark } from "../layout/city-map-landmarks.ts";
import { withRealRoofs } from "../layout/city-map-real-roofs.ts";
import { frontStyle } from "../layout/facade-bays.ts";
import { Front, frontOf, frontSeed, hasPart, Pane, paneOf, shaderHeight, withPane } from "../layout/surveyed-fronts.ts";
import { drawAltbauFront } from "./city-backdrop-altbau.ts";
import { pilasterRuns } from "./city-backdrop-palace.ts";
import { heightAt, shellOf } from "./city-backdrop-buildings.ts";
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

  it("meets the surveyed cornices and storeys on the four sides of the Gendarmenmarkt", () => {
    // At the nearest corner of each street wall, in metres above the pavement. Rear additions keep their own roofs.
    // Ring edges along the street. Measure recessed fronts too, not just the nearest corner.
    const fronts = [
      [3230, 21.3, 6, [6, 7]], [3254, 21.1, 6, [2]], [3256, 21.05, 6, [1, 2]],
      [3259, 20.55, 5, [7, 10, 11, 13, 14, 15]], [3294, 18.8, 5, [14, 15, 17]], [3307, 19.5, 5, [5, 6, 7]],
      [3654, 21.05, 6, [20, 29]], [3655, 19.3, 5, [0, 1, 2, 3]], [3659, 20.7, 6, [1, 2, 3, 4]],
      [3271, 20, 6, [0]], [3273, 20.7, 5, [2]], [3276, 20.45, 5, [2, 4]], [3280, 22.1, 6, [18, 19]],
      [3652, 20.7, 6, [20]],
    ] as const;
    for (const [index, eave, floors, edges] of fronts) {
      const house = roofed.buildings[index]!, shell = shellOf(house, house, "berlin"), ring = house.rings[0]!;
      for (const j of edges) {
        const [x, z] = ring[j]!, [u, v] = ring[(j + 1) % ring.length]!;
        const steps = Math.ceil(Math.hypot(u - x, v - z) * CITY_UNIT);
        for (let k = 0; k <= steps; k++) {
          const height = (heightAt(shell, x + (u - x) * k / steps, z + (v - z) * k / steps) - shell.floor) * CITY_UNIT;
          expect(Math.abs(height - eave), `${index} edge ${j} at ${k}/${steps}`).toBeLessThan(.3);
        }
      }
      // Three west and south houses already have a roof across one or two courts.
      const covered = index === 3655 ? 1 : index === 3652 || index === 3654 ? 2 : 0;
      expect(house.rings).toEqual(map.buildings[index]!.rings.filter((_, i) => i === 0 || i > covered));
      expect(map.buildings[index]!.grid).toBeUndefined();
      expect(shell.grid).toEqual(house.grid);
      const { ground, storey } = shell.grid!;
      expect(Math.abs((ground + (floors - 1) * storey) * CITY_UNIT - eave), String(index)).toBeLessThan(.16);
    }
    expect(frontOf(roofed.buildings[3294]!.front!)).toBe(Front.palace);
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

  it("gives a palace its cornice, and pilasters only where the photo has them", () => {
    const shafts = (front: number): number[] => dress(front, 30).parts.filter((p) => Math.abs(p[2] + 0.13) < 1e-6).map((p) => p[0]);
    expect(out(dress(Front.palace, 30).parts)).toBeCloseTo(0.32, 5);
    expect(shafts(Front.palace)).toEqual([]);
    const middle = shafts(Front.palace | Front.pilasters), whole = shafts(Front.palace | Front.colonnade);
    expect(middle.length).toBeGreaterThan(0);
    expect(Math.min(...middle)).toBeGreaterThan(8);
    expect(Math.max(...middle)).toBeLessThan(22);
    expect(Math.min(...whole)).toBeLessThan(0.1);
    expect(Math.max(...whole)).toBeGreaterThan(29.9);
    expect(Math.max(...dress(Front.palace | Front.railing, 30).parts.map((p) => p[1]))).toBeGreaterThan(9.3);
  });

  it("puts the pilasters on the part that stands out in the middle of a long front, not on a wing or in a yard", () => {
    const line = (x0: number, x1: number, z: number): ExposedEdge => ({ index: 0, a: [x0, z], b: [x1, z], length: x1 - x0 });
    const wing = line(0, 15, 0), part = line(15, 27, -0.6), far = line(27, 42, 0), yard = line(5, 40, 9);
    const runs = pilasterRuns([wing, part, far, yard], false, (e) => Math.round(e.length / 2));
    expect(runs).toEqual([{ edge: part, first: 0, last: 6 }]);
    expect(pilasterRuns([wing, part, far, yard], true, () => 1).map((r) => r.edge)).toEqual([wing, far, part]);
  });

  it("dresses no dome and no part on a roof, and goes on with the storeys on a part over a gateway", () => {
    const hall = roofed.buildings[4149]!, drum = roofed.buildings[8776]!, castle = roofed.buildings[5373]!;
    expect([drum.partOf, castle.front !== undefined]).toEqual([hall.index, true]);
    for (const [part, whole] of [[drum, hall], [roofed.buildings[8494]!, castle], [roofed.buildings[8499]!, castle]] as const) {
      expect(part.roof).toBe("dome");
      expect(shellOf(part, whole, "berlin").front, String(part.index)).toBeUndefined();
    }
    const over = shellOf({ ...castle, base: 2.4 }, castle, "berlin");
    expect(over.front).toBe(castle.front);
    expect(over.grid!.ground + 2.4).toBeCloseTo(castle.grid!.ground, 6);
    expect(shellOf({ ...castle, base: 6 }, castle, "berlin").front).toBeUndefined();
  });

  it("paints the houses the map lacks, and a part of a house as its house", () => {
    const added = roofed.buildings.slice(map.buildings.length).filter((b) => b.use !== "works" || b.paint);
    expect(added.length).toBeGreaterThan(1000);
    expect(added.filter((b) => !b.paint).map((b) => b.index)).toEqual([]);
    // The gables of the Deutscher Dom are of its stone, not of a church's red brick.
    const dom = roofed.buildings.find((b) => b.name === "Deutscher Dom")!, gable = roofed.buildings.find((b) => b.partOf === dom.index && b.paint)!;
    const [r, g] = shellOf(gable, dom, "berlin").wall;
    expect(r / g).toBeLessThan(1.2);
  });

  it("draws the Abgeordnetenhaus as a palace with round windows in a base of large stones", () => {
    const front = roofed.buildings[458]!.front!;
    expect(frontOf(front)).toBe(Front.palace);
    for (const part of [Front.arches, Front.stone, Front.pilasters]) expect(hasPart(front, part)).toBe(true);
    expect(hasPart(roofed.buildings[5366]!.front!, Front.rounds)).toBe(true);
    // Shops and arches together, which no other front has, tell the shader.
    expect(frontSeed(255, front)).toBe(15 + 32 * 15);
    expect(roofed.buildings.filter((b) => b.front && frontOf(b.front) !== Front.palace && hasPart(b.front, Front.shops) && hasPart(b.front, Front.arches))).toEqual([]);
    expect(facadeDetailedFragmentShader).toContain("frontPalace");
  });

  it("has a measured colour for every house, one for all parts of a building", () => {
    const file = path.resolve(import.meta.dirname, "../../../../../../registry/cities/berlin/house-colors.json");
    const { wall } = JSON.parse(readFileSync(file, "utf8")) as { wall: string }, bytes = Buffer.from(wall, "base64");
    const colour = (i: number): string => bytes.subarray(i * 3, i * 3 + 3).join();
    // A landmark (the Dom, the Rotes Rathaus) is a model with its own paint, its copper and its gilt too.
    const modelled = map.buildings.filter((b) => mapLandmark(map, map.buildings[b.partOf ?? b.index]!));
    expect(modelled.length).toBeGreaterThan(150);
    expect(modelled.filter((b) => colour(b.index) !== "0,0,0")).toEqual([]);
    const own = new Set(modelled), houses = map.buildings.filter((b) => !own.has(b) && !b.outline && !b.hidden && !b.shed && !["houseboat", "church", "ruin"].includes(b.use));
    expect(houses.filter((b) => colour(b.index) === "0,0,0")).toEqual([]);
    const parts = houses.filter((b) => b.partOf !== undefined && colour(b.partOf) !== "0,0,0");
    expect(parts.length).toBeGreaterThan(500);
    expect(parts.filter((b) => colour(b.index) !== colour(b.partOf!)).map((b) => b.index)).toEqual([]);
    // As different as they are in the pictures from the air: neither one grey nor all brown.
    const light = houses.map((b) => bytes[b.index * 3 + 1]!).sort((a, b) => a - b), at = (q: number): number => light[Math.floor(light.length * q)]!;
    expect(at(0.9) - at(0.1)).toBeGreaterThan(70);
    expect(houses.filter((b) => bytes[b.index * 3]! > 1.5 * bytes[b.index * 3 + 2]!).length / houses.length).toBeLessThan(0.12);
  });

  it("takes a church from its sunny side: light sandstone at the Gendarmenmarkt, brick where it is brick", () => {
    const file = path.resolve(import.meta.dirname, "../../../../../../registry/cities/berlin/house-colors.json");
    const { wall } = JSON.parse(readFileSync(file, "utf8")) as { wall: string }, bytes = Buffer.from(wall, "base64");
    const named = (name: string): number[] => { const { index } = map.buildings.find((b) => b.name === name)!; return [...bytes.subarray(index * 3, index * 3 + 3)]; };
    const luma = ([r, g, b]: number[]): number => 0.299 * r! + 0.587 * g! + 0.114 * b!;
    for (const pair of [["Französischer Dom", "Französische Friedrichstadtkirche"], ["Deutscher Dom", "Neue Kirche"]]) {
      expect(luma(named(pair[0]!))).toBeGreaterThan(165);
      expect(named(pair[0]!)).toEqual(named(pair[1]!));
    }
    expect(luma(named("Prinzessinnenpalais"))).toBeGreaterThan(180);
    // Brick for the shader: as red as its own rule for churches asks.
    const least = Number(/church \|\| frontPalace \? ([\d.]+)/.exec(facadeDetailedFragmentShader)![1]);
    const [r, g] = named("Friedrichswerdersche Kirche"), [stoneR, stoneG] = named("Deutscher Dom");
    expect(r! / g!).toBeGreaterThan(least);
    expect(stoneR! / stoneG!).toBeLessThan(least);
  });

  it("carries the window of a photo beside the kind and the parts of its front", () => {
    const pane = Pane.panes * 3 + Pane.wide * 5 + Pane.round + Pane.cornice, front = withPane(Front.plain | Front.shops, pane), house = altbau();
    expect([frontOf(front), hasPart(front, Front.shops), hasPart(front, Front.balconies), paneOf(front)]).toEqual([Front.plain, true, false, pane]);
    expect(frontSeed(3, front)).toBe(frontSeed(3, Front.plain | Front.shops));
    expect(shellOf({ ...house, front }, { ...house, front }, "berlin")).toHaveProperty("pane", pane);
    expect(shellOf({ ...house, front: Front.plain }, { ...house, front: Front.plain }, "berlin")).not.toHaveProperty("pane");
    expect(out(dress(front).parts)).toBeCloseTo(0.16, 5);
    expect(facadeDetailedFragmentShader).toContain("frontPanes");
    expect(facadeFragmentShader).not.toContain("frontPanes");
  });

  it("hangs balconies on the wall, the columns and the floors of the photo", () => {
    const hung = (floors: number, edgeIndex = 0): number[] => {
      const heights: number[] = [], building = { ...altbau(), balconies: [{ edge: edgeIndex, columns: 1, floors }] };
      const sink = { quad: (...a: unknown[]) => { for (const p of a.slice(0, 4) as P3[]) if (p[2] < -0.3) heights.push(p[1]); } } as unknown as BackdropSink;
      const shell = { ...shellOf(building, building, "berlin"), building, floor: 0, top: 11, area: 300, gable: undefined, front: Front.plain };
      drawAltbauFront(sink, "berlin", shell as unknown as Parameters<typeof drawAltbauFront>[2], edge, 9);
      return heights;
    };
    expect(hung(1).length).toBeGreaterThan(0);
    expect(hung(3).length).toBe(2 * hung(1).length);
    expect(Math.min(...hung(2)) - Math.min(...hung(1))).toBeCloseTo(1.3, 5);
    expect(hung(1, 4)).toEqual([]);
  });

  it("tells the shader of the Detailed look, and only that one", () => {
    expect(frontSeed(255, Front.slab | Front.shops)).toBe(31 + 32 * 5);
    expect(facadeDetailedFragmentShader).toContain("frontKnown=true");
    expect(facadeFragmentShader).not.toContain("frontKnown");
  });
});
