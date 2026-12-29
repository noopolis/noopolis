import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, describe, it } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { cityMesh, selfLit, type TileSpan } from "../../../shared/three/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { signedArea } from "../layout/city-map-clip.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { PLATFORM_OVER_TRACK } from "../layout/city-map-levels.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { builtPlatform, stationFrame, stationPoint } from "./berlin-friedrichstrasse.ts";
import { FRIEDRICHSTRASSE_MODEL } from "./berlin-friedrichstrasse-model.ts";
import {
  calmLetters, drawUnlessModel, hallParts, hallPlatform, inBase, inHall, stationGlbDraws, stationReplacedKeys, underStationRoof,
} from "./berlin-station-models.ts";
import { FRAMES, shedFrame } from "./berlin-station-shed.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { boostSelfLitMesh } from "./station-departure-themes.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { analyzePlatformHole, localHolePoint } from "./city-platform-openings.ts";
import { drawRailViaducts } from "./city-rail-viaduct.ts";

const map = cityMap("berlin"), near = { center: stationPoint(0, 20, 2), w: 1280 };
const platforms = map.cover.filter((cover) => cover.kind === "platform" && hallPlatform(map.city, cover) === FRIEDRICHSTRASSE_MODEL);
const HALL_REACH = FRIEDRICHSTRASSE_MODEL.reach, KEYS = FRIEDRICHSTRASSE_MODEL.keys;
const replacedKeys = (city: typeof map): readonly number[] => stationReplacedKeys(city, FRIEDRICHSTRASSE_MODEL);

type Box = { min: number[]; max: number[] };
// The box of each part of the packed model: x along the station, y above the rails, z across it.
function modelBoxes(): Record<string, Box> {
  const raw = readFileSync(new URL("../../../shared/three/landmarks/berlin-friedrichstrasse-near.glb", import.meta.url));
  const { nodes, meshes, accessors } = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString("utf8")) as {
    nodes: { name: string; mesh?: number }[]; meshes: { primitives: { attributes: Record<string, number> }[] }[]; accessors: Box[];
  };
  return Object.fromEntries(nodes.filter(({ mesh }) => mesh !== undefined).map(({ name, mesh }) => [name, accessors[meshes[mesh!]!.primitives[0]!.attributes["POSITION"]!]!]));
}

describe("Friedrichstraße's baked inside", () => {
  afterEach(() => pinLook("current"));

  it("comes only to the Detailed look, and only near the station", () => {
    for (const look of ["current", "pixel"] as const) {
      pinLook(look);
      assert.deepEqual(stationGlbDraws(map, near), []);
      const sink = new BackdropSink(), spans = new Map<number, TileSpan>();
      drawUnlessModel(spans, sink, FRIEDRICHSTRASSE_MODEL, () => sink.triangle([0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 1, 1]));
      assert.equal(spans.size, 0);
      for (const cover of platforms) assert.deepEqual([builtPlatform(cover), hallParts(map.city, cover)], [cover, [{ cover, inside: undefined }]]);
      assert.equal(inHall(map.city, [stationPoint(0, 20, 0)[0], stationPoint(0, 20, 0)[2]]), undefined);
    }
    pinLook("detailed");
    assert.equal(stationGlbDraws(map, near).length, 1);
    assert.deepEqual(stationGlbDraws(map, { ...near, center: stationPoint(900, 0, 0) }), []);
    assert.deepEqual(stationGlbDraws(cityMap("paris"), near), []);
  });

  it("takes the place of just the part of each platform that lies in the hall", () => {
    pinLook("detailed");
    assert.equal(platforms.length, 3);
    for (const cover of platforms.map(builtPlatform)) {
      const parts = hallParts(map.city, cover), whole = Math.abs(signedArea(cover.rings[0]!));
      const sum = parts.reduce((total, part) => total + Math.abs(signedArea(part.cover.rings[0]!)), 0);
      assert.ok(Math.abs(sum - whole) < whole * 1e-6, `${sum} of ${whole}`);
      for (const { cover: { rings }, inside } of parts) for (const [u] of rings[0]!.map(stationFrame)) {
        assert.equal(u > HALL_REACH.west - 1e-6 && u < HALL_REACH.east + 1e-6, !!inside || Math.abs(u - HALL_REACH.west) < 1e-6 || Math.abs(u - HALL_REACH.east) < 1e-6);
      }
    }
  });

  it("notes what it replaces in the tile, pieces that touch as one", () => {
    pinLook("detailed");
    const sink = new BackdropSink(), spans = new Map<number, TileSpan>(), triangle = (): void => sink.triangle([0, 0, 0], [1, 0, 0], [0, 0, 1], [1, 1, 1]);
    for (const replaced of [true, true, false, true]) drawUnlessModel(spans, sink, replaced ? FRIEDRICHSTRASSE_MODEL : undefined, triangle);
    assert.deepEqual([...spans], [[KEYS[0], [0, 6, 0, 0]], [KEYS[1], [9, 12, 0, 0]]]);
  });

  it("has the middle stair of platforms 4 and 3 at its real length, open to the east", () => {
    pinLook("detailed");
    const frames = platforms.map(builtPlatform).filter(({ name }) => name === "Berlin Friedrichstraße").flatMap(({ rings }) => rings.slice(1).map((ring) => analyzePlatformHole(ring)!));
    const stair = frames.find(({ center }) => { const [u, v] = stationFrame(center); return Math.abs(u + 16.8) < 1 && v < 32; })!;
    assert.ok(Math.abs(stair.length * CITY_UNIT - 16.4) < 0.1);
    const [x, , z] = localHolePoint(stair, stair.entrySign, 0, 0), open: Point2 = stationFrame([x, z]);
    assert.ok(open[0] > stationFrame(stair.center)[0]);
  });

  it("stands on the mapped platforms and rails, inside the measured frames", () => {
    const boxes = modelBoxes(), box = (part: string): Box => boxes["Fried_" + part]!;
    const floor = PLATFORM_OVER_TRACK * CITY_UNIT;
    for (const part of ["slabs", "edge"]) assert.ok(box(part).max[1]! > floor && box(part).max[1]! < floor + 0.03, `${part} at ${box(part).max[1]}, platform at ${floor}`);
    assert.ok(Math.abs(box("railtop").max[1]!) < 0.01);
    const elevation = cityRailElevation(map), across = map.rails.flatMap(({ kind, points }, i) => kind !== "rail" || !elevation.isElevatedRail(i) ? [] :
      points.slice(1).flatMap((q, k) => {
        const a = stationFrame(points[k]!), b = stationFrame(q), t = a[0] / (a[0] - b[0]);
        return t >= 0 && t <= 1 ? [a[1] + (b[1] - a[1]) * t] : [];
      })).filter((v) => v > -5 && v < 55);
    // The outer rails: half the gauge and half a rail head beyond the middle of tracks 6 and 1.
    assert.ok(box("railtop").max[2]! >= Math.max(...across) + 0.7 && box("railtop").min[2]! <= Math.min(...across) - 0.7);
    const ends = [0, FRAMES - 1].map((i) => shedFrame(i)), us = ends.flat().map(([u]) => u);
    assert.ok(box("steel").min[0]! > Math.min(...us) - 0.5 && box("steel").max[0]! < Math.max(...us) + 0.5);
  });

  it("lights what stands under its roof", () => {
    assert.equal(underStationRoof(map.city, stationPoint(0, 25, 1)), true);
    assert.equal(underStationRoof(map.city, stationPoint(0, 25, -5)), false);
    assert.equal(underStationRoof(map.city, stationPoint(0, 70, 1)), false);
  });

  it("keeps the brightest letters of its signs white, and leaves the shared sign as it was", () => {
    const sign = cityMesh();
    sign.box(0, 0, 0, 1, 1, 1, selfLit("#ffffff"));
    const before = boostSelfLitMesh(sign, 2.3).vertices.slice(), calm = calmLetters(sign);
    // Under -4.5 the shader reads car paint, not a lit letter.
    assert.ok(before[5]! < -4.5 && calm.vertices[5]! > -4.5);
    assert.ok(Math.abs(calm.vertices[3]! - (-3 - calm.vertices[5]!)) < 1e-6 && calm.vertices[3] === calm.vertices[4]);
    assert.deepEqual(sign.vertices, before);
    assert.equal(calmLetters(sign), calm);
  });

  it("stands on its own ground floor: the mapped one and the walls below the tracks go while it is there", () => {
    const [own] = replacedKeys(map).filter((key) => key < 2 ** 30), centre = stationFrame(map.buildings[own!]!.centre);
    assert.ok(Math.abs(centre[0]) < 40 && centre[1] > 0 && centre[1] < 50);
    assert.deepEqual(replacedKeys(cityMap("paris")).filter((key) => key < 2 ** 30), []);
    const under = (u: number, v: number): boolean => { const [x, , z] = stationPoint(u, v, 0); return !!inBase(map.city, [x, z]); };
    pinLook("current");
    assert.equal(under(0, 25), false);
    pinLook("detailed");
    assert.deepEqual([under(0, 25), under(20, 27), under(-90, 5), under(75, 5), under(0, 60)], [true, true, false, false, false]);
  });

  it("keeps the city's decks and walls out of its stair openings", () => {
    pinLook("detailed");
    const sink = new BackdropSink(1 << 20, "berlin"), spans = new Map<number, TileSpan>();
    const rails = map.rails.flatMap(({ points }, i) => points.some((p) => { const [u, v] = stationFrame(p); return Math.abs(u) < 120 && v > -10 && v < 60; }) ? [i] : []);
    drawRailViaducts(sink, map, rails, [], new DetailIndex(map), spans);
    const drawn = sink.result(), hidden = KEYS.flatMap((key) => (spans.has(key) ? [spans.get(key)!] : []));
    assert.ok(hidden.length, "the model stands in for something");
    const holes = platforms.flatMap((cover) => builtPlatform(cover).rings.slice(1)), inside: string[] = [];
    for (let t = 0; t < drawn.length / 18; t++) {
      if (hidden.some(([from, to]) => t * 3 >= from && t * 3 < to)) continue;
      const [a, b, c] = [0, 1, 2].map((k) => drawn.subarray(t * 18 + k * 6, t * 18 + k * 6 + 3)) as [Float32Array, Float32Array, Float32Array];
      for (let i = 0; i <= 24; i++) for (let j = 0; j <= 24 - i; j++) {
        const at = [0, 1, 2].map((k) => a[k]! + (b[k]! - a[k]!) * i / 24 + (c[k]! - a[k]!) * j / 24), p: Point2 = [at[0]!, at[2]!];
        if ((at[1]! - stationPoint(0, 0, 0)[1]) * CITY_UNIT > -7 && holes.some((ring) => pointInRing(p, ring))) inside.push(stationFrame(p).map(Math.round).join());
      }
    }
    assert.deepEqual([...new Set(inside)], []);
  });
});
