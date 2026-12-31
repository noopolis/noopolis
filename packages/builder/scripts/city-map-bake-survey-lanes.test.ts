import { readFileSync } from "node:fs";
import { expect, test } from "vitest";
import { packSessionTrafficRoad } from "../src/worlds/engines/street/layout/city-traffic-codec.ts";
import { cityRoadNorms } from "../src/worlds/engines/street/layout/city-traffic-config.ts";
import type { BakedCityTrafficFile } from "../src/worlds/engines/street/layout/city-traffic-format.ts";
import { lineIndex } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import { decodeSurveyIndex, decodeSurveyTile, HUNG, type CitySurveyIndexFile, type CitySurveyTileFile, type SurveyUse } from "../src/worlds/engines/street/layout/city-map-survey.ts";
import { roadLaneOffset } from "../src/worlds/engines/street/layout/street-road-curves.ts";
import { buildRoadRoutes } from "../src/worlds/engines/street/layout/street-traffic-routes.ts";
import type { Point2 } from "../src/worlds/shared/layout/index.ts";
import { AreaIndex } from "./city-map-bake-survey-geometry.ts";
import { CAR_ROOM, carLanes, moveBeside, partLanes } from "./city-map-bake-survey-lanes.ts";
import { footprintSpots, ringRound, type Placed } from "./city-map-bake-survey-objects.ts";
import { shiftRoads } from "./city-map-bake-survey-shift.ts";

const link = (from: number, to: number, oneway: boolean, half: number) => ({ from, to, section: "rm/1", classes: ["r"], lanes: 2, oneway, half });
const node = (index: number, x: number, z: number) => ({ index, at: [x, 0, z], heading: 0 });

test("the bake knows the lane that cars drive, on a one-way street too", () => {
  const nodes = [node(0, 0, 0), node(1, 60, 0), node(2, 0, 40), node(3, 60, 40)];
  const pieces = carLanes("berlin", { scale: .7, nodes, links: [link(0, 1, true, 1.3), link(2, 3, false, 1.3)] }, (p) => p);
  const across = (z: number): number[] => [...new Set(pieces.flat().filter((p) => Math.abs(p[1] - z) < 5).map((p) => +(p[1] - z).toFixed(3)))];
  expect(roadLaneOffset(1.3, 2, true, .7)).toBeCloseTo(.546);
  expect(across(0)).toEqual([.55]);
  expect(across(40)).toEqual([+roadLaneOffset(1.3, 2, false, .7).toFixed(2)]);
});

// A lane along x at z 0, a pavement from z 3 on with a cycle lane before it.
const ground = { inWay: ([, z]: Point2, room: number) => Math.abs(z) < CAR_ROOM + room, free: ([, z]: Point2, room: number) => z - room > 3 };
const lamp = (at: Point2): Placed => ({ kind: "lamp-arm", at, yaw: 0, detail: 0 });

test("a lamp in a lane moves to the nearest free place beside it, with its sign and its bin", () => {
  const at: Point2 = [5, .2], far = lamp([5, 6]);
  const { clear, inLane } = partLanes([lamp(at), { kind: "sign", at, yaw: 0, detail: HUNG + 3 }, { kind: "bin", at: [5, .47], yaw: 0, detail: 1 }, far], ground);
  expect(clear).toEqual([far]);
  const { moved: [{ group } = { group: [] }], left } = moveBeside(inLane, ground);
  expect(left).toEqual([]);
  const [post, sign, bin] = group.map((item) => item.at);
  expect(post![1]).toBeGreaterThan(3.13);
  expect(post![1]).toBeLessThan(3.5);
  expect(sign).toBe(post);
  expect([bin![0] - post![0], bin![1] - post![1]].map((n) => +n.toFixed(2))).toEqual([0, .27]);
});

test("what has no free place near is left out, and a row of bollards does not end in a heap", () => {
  expect(moveBeside([[lamp([5, 0])]], { ...ground, free: () => false }).left).toHaveLength(1);
  const row = [0, .3, .6, .9].map((x): Placed[] => [{ kind: "bollard", at: [x, 0], yaw: 0, detail: 0 }]), { moved } = moveBeside(row, ground);
  const spots = moved.map(({ group }) => group[0]!.at);
  expect(spots).toHaveLength(4);
  spots.forEach((a, i) => spots.slice(i + 1).forEach((b) => expect(Math.hypot(a[0] - b[0], a[1] - b[1])).toBeGreaterThanOrEqual(1)));
});

// The survey knows a road from z -1 to 2 with its pavement before it; the other half, up to z 6, was filled in and reaches under that pavement.
test("a lane stays on a road that was filled in, and still keeps off the pavement that lies over it", () => {
  const strip = (from: number, to: number): Point2[][] => [[[0, from], [80, from], [80, to], [0, to]]], covered = new AreaIndex<SurveyUse>(), filled = new AreaIndex<true>();
  covered.add(strip(-1, 2), "road");
  covered.add(strip(-4, -1), "walk");
  filled.add(strip(-2, 6), true);
  const drawn = (z: number): number => { const { at, shift } = shiftRoads([[[0, z], [80, z]]], covered, filled).find((s) => Math.abs(s.at[0] - 40) < 1)!; return at[1] + shift[1]; };
  expect([drawn(.5), drawn(3.5)].map((z) => +z.toFixed(2))).toEqual([.5, 3.5]);
  expect(drawn(-.8)).toBeGreaterThan(-.05);
});

// Eight lamps of these tiles stood within half a metre of the line that cars drive.
test("no lamp or post of Berlin's tiles with lamps in a lane stays in it", () => {
  const home = new URL("../../registry/cities/berlin/", import.meta.url), json = <T>(file: string): T => JSON.parse(readFileSync(new URL(file, home), "utf8")) as T;
  const index = decodeSurveyIndex(json<CitySurveyIndexFile>("street.json")), traffic = json<BakedCityTrafficFile>("traffic.json"), { unit, tileSize: size, origin } = index;
  const metres = ([x, z]: Point2): Point2 => [(x - origin[0]) * unit, (z - origin[1]) * unit];
  const covered = new AreaIndex<SurveyUse>(), standing: Placed[] = [], names = ["9_7", "30_17", "12_6", "9_8", "6_25", "8_8"].map((name) => name.split("_").map(Number) as unknown as Point2);
  const round = new Set(names.flatMap(([c, r]) => [-1, 0, 1].flatMap((i) => [-1, 0, 1].map((j) => `${c + i}_${r + j}`))));
  for (const [column = 0, row = 0] of [...round].map((name) => name.split("_").map(Number))) {
    if (!index.tiles.has(column + "_" + row)) continue;
    const tile = decodeSurveyTile(json<CitySurveyTileFile>(`street/${column}_${row}.json`), index, column, row), at = new Map<string, Point2>();
    for (const { rings, use } of tile.areas) covered.add(rings.map((ring) => ring.map(metres)), use);
    if (!names.some(([c, r]) => c === column && r === row)) continue;
    for (const { kind, at: point, yaw, detail } of tile.objects) {
      const known = at.get(point.join()) ?? metres(point);
      at.set(point.join(), known);
      if (kind !== "name") standing.push({ kind, at: known, yaw, detail });
    }
  }
  const near = (pieces: readonly [Point2, Point2][]) => {
    const here = pieces.filter(([[x, z]]) => names.some(([c, r]) => Math.abs(x / unit / size - c - .5) < 1 && Math.abs(z / unit / size - r - .5) < 1)), samples = shiftRoads(here, covered);
    return lineIndex(samples.flatMap((s, i) => s.near.filter((k) => k > i).map((k) => [s, samples[k]!].map(({ at, shift }): Point2 => [at[0] + shift[0], at[1] + shift[1]]))), 12);
  };
  const lanes = near(carLanes("berlin", traffic, metres)), inWay = (p: Point2, room: number): boolean => !!lanes.near(p, CAR_ROOM + room);
  const free = (p: Point2, room: number): boolean => [p, ...ringRound(p, room)].every((q) => !!covered.at(q) && !covered.at(q, (use) => ["road", "parking", "tram", "cycle"].includes(use)));
  const { clear, inLane } = partLanes(standing, { inWay }), { moved, left } = moveBeside(inLane, { inWay, free }), after = [...clear, ...moved.flatMap(({ group }) => group)];
  // What a session really drives there, built as the session builds it.
  const { kerbRadiusU, mergeTaperRatio } = cityRoadNorms("berlin"), road = packSessionTrafficRoad({ ...traffic, cityId: "berlin", signals: [] }, traffic.scale, kerbRadiusU, mergeTaperRatio);
  const driven = near(buildRoadRoutes(road, "right").routes.flatMap(({ points }) => Array.from({ length: points.length / 2 - 1 }, (_, i): [Point2, Point2] =>
    [metres([points[2 * i]!, points[2 * i + 1]!]), metres([points[2 * i + 2]!, points[2 * i + 3]!])])));
  const lamps = (all: readonly Placed[]): number => all.filter(({ kind }) => kind.startsWith("lamp-")).length;
  expect(after.flatMap(footprintSpots).filter(({ at, room }) => driven.near(at, CAR_ROOM + room)).map(({ of }) => of)).toEqual([]);
  expect(left).toEqual([]);
  expect(lamps(after)).toBe(lamps(standing));
});
