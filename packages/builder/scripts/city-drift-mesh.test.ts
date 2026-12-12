import { expect, test } from "vitest";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import type { MapBuilding } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { GROUND_Y } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import { BackdropSink, FacadeSink } from "../src/worlds/engines/street/three/city-backdrop-sink.ts";
import { drawBuildings, dressedShells } from "../src/worlds/engines/street/three/city-backdrop-buildings.ts";
import { coverage, inspectMesh, reference } from "./city-drift-mesh.ts";
import { inspectWalls } from "./city-drift-walls.ts";

const house: MapBuilding = { index: 1, use: "house", roof: "flat", base: 0, top: 5, year: 0,
  centre: [2, 1], box: [0, 4, 0, 2], rings: [[[0, 0], [4, 0], [4, 2], [0, 2]]] };
const color = [1, 1, 1] as const;
const empty = new Float32Array();

test("a roof ray takes the upper slope and compares against an independent survey, including its holes", () => {
  const sink = new BackdropSink(128);
  sink.polygon(house.rings, GROUND_Y + 2, color);
  sink.polygon(house.rings, GROUND_Y + 5, color);
  const { roof, slopes } = inspectMesh(house, sink.result(), empty);
  const ref = reference({ covered: 1, named: [], osm: [34], chosen: [{ box: house.box, ids: ["A"], ring: house.rings[0]!,
    faces: [[[0, 0, 4], [4, 0, 4], [4, 2, 4], [0, 2, 4]]], holes: [[[[1, 0.5, 4], [1, 1.5, 4], [3, 1.5, 4], [3, 0.5, 4]]]] }] });
  expect(ref.height(2, 1)).toBe(-Infinity);
  expect(coverage(house, roof, slopes, ref).maeM).toBeCloseTo(CITY_UNIT);
  expect(coverage(house, roof, slopes).maeM).toBeNull();
  expect(coverage(house, roof, slopes, ref, [roof, () => 10]).samples).toBe(0);
  expect(coverage(house, roof, slopes, ref, [roof, () => 1]).maeM).toBeCloseTo(CITY_UNIT);
});

test("an uncovered strip, an overrun and an unclosed interior step are distinct", () => {
  const sink = new BackdropSink(128);
  sink.polygon([[[-1, 0], [2, 0], [2, 2], [-1, 2]]], 4, color);
  sink.polygon([[[2, 0], [3, 0], [3, 2], [2, 2]]], 5, color);
  const { roof, slopes, metrics } = inspectMesh(house, sink.result(), empty);
  const area = coverage(house, roof, slopes);
  expect(area.uncovered).toBeCloseTo(0.25, 1);
  expect(area.outside).toBeCloseTo(0.25, 1);
  expect(metrics.openM).toBeGreaterThan(4);
  sink.quad([2, 4, 0], [2, 4, 2], [2, 5, 2], [2, 5, 0], color);
  expect(inspectMesh(house, sink.result(), empty).metrics.openM).toBeLessThan(metrics.openM);
});

test("collapsed triangles, reversed slopes and edges with three incident faces are counted", () => {
  const sink = new BackdropSink(128);
  sink.triangle([0, 5, 0], [0, 5, 0], [2, 5, 1], color);
  for (let i = 0; i < 3; i++) sink.triangle([0, 5, 0], [2, 5, 1], [4, 5, 0], color);
  const result = inspectMesh(house, sink.result(), empty).metrics;
  expect(result.roofDegenerate).toBe(1);
  expect(result.inverted).toBe(3);
  expect(result.nonManifold).toBe(3);
});

test("moving actual facade vertices detects gaps, protrusions, misplaced bays and missing red doors", () => {
  const sink = new BackdropSink(128), facades = new FacadeSink(256);
  drawBuildings(sink, { facades, red: new Map() }, [house], [], () => undefined);
  const { drawn, party } = dressedShells([house], [], () => undefined);
  const data = facades.result(), { roof } = inspectMesh(house, sink.result(), data);
  const check = () => inspectWalls(drawn[0]!, data, roof, party, []);
  expect(check()).toMatchObject({ clipped: 0, offWall: 0, missingRed: 0 });
  expect(check().shortM + check().throughM).toBeLessThan(0.001);
  expect(inspectWalls(drawn[0]!, data, roof, party, [{ id: "win.1.0.0", building: 1, edge: 0, column: 0, bay: 1,
    x: 0.5, z: 0, nx: 0, nz: -1, ax: 1, az: 0, osm: 56, sill: 0.38, head: 1.72, half: 0.36, floor: 0.3,
    drawn: false, pose: "phone" }]).missingRed).toBe(1);
  for (let i = 1; i < data.length; i += 10) if (data[i]! > 2) data[i] = data[i]! - 1;
  expect(check().shortM).toBeCloseTo(CITY_UNIT);
  for (let i = 1; i < data.length; i += 10) if (data[i]! > 2) data[i] = data[i]! + 2;
  expect(check().throughM).toBeCloseTo(CITY_UNIT);
  data[2] = 1;
  expect(check().offWall).toBeGreaterThan(0);
});

test("a narrow corner panel belongs to its closest wall even when both pass the distance check", () => {
  const sink = new BackdropSink(128), facades = new FacadeSink(256);
  drawBuildings(sink, { facades, red: new Map() }, [house], [], () => undefined);
  const { drawn, party } = dressedShells([house], [], () => undefined);
  const data = facades.result().slice(60, 120);
  // Keep the first 0.0001 units of the second wall and its matching facade coordinates.
  for (let i = 0; i < data.length; i += 10) {
    data[i + 2] = data[i + 2]! * 0.00005;
    data[i + 6] = data[i + 6]! * 0.00005;
  }
  const check = () => inspectWalls(drawn[0]!, data, () => GROUND_Y + 5, party, []).offWall;
  expect(check()).toBe(0);
  data[6] = 1;
  expect(check()).toBe(1);
});

test("opposite sides of a retraced footprint edge each get their own panels", () => {
  const spur: MapBuilding = { ...house, rings: [[[0, 0], [4, 0], [4, 2], [2, 2], [2, 1.5], [2, 2], [0, 2]]] };
  const sink = new BackdropSink(128), facades = new FacadeSink(256);
  drawBuildings(sink, { facades, red: new Map() }, [spur], [], () => undefined);
  const { drawn, party } = dressedShells([spur], [], () => undefined);
  const result = inspectWalls(drawn[0]!, facades.result(), () => GROUND_Y + 5, party, []);
  expect(result.shortM).toBeLessThan(0.001);
  expect(result.offWall).toBe(0);
});
