import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { afterEach, describe, it } from "vitest";
import { pinLook } from "../../../core/index.ts";
import type { TileSpan } from "../../../shared/three/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { PLATFORM_OVER_TRACK, VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { ALEXANDERPLATZ_MODEL as MODEL } from "./berlin-alexanderplatz-model.ts";
import { FRIEDRICHSTRASSE_MODEL } from "./berlin-friedrichstrasse-model.ts";
import { hallParts, inBase, inHall, stationGlbDraws, stationReplacedKeys, stationsReplacedKeys, underStationRoof } from "./berlin-station-models.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { drawRailViaducts } from "./city-rail-viaduct.ts";

const map = cityMap("berlin"), near = { center: MODEL.point(0, 0, 2), w: 1280 };
const platforms = map.cover.filter((cover) => cover.kind === "platform" && MODEL.platform(cover));
const ground = (u: number, v: number): Point2 => { const [x, , z] = MODEL.point(u, v, 0); return [x, z]; };

type Box = { min: number[]; max: number[] };
// The box of each part of the packed model: x along the station, y above the rails, z across it.
function modelBoxes(): Record<string, Box> {
  const raw = readFileSync(new URL("../../../shared/three/landmarks/berlin-alexanderplatz-near.glb", import.meta.url));
  const { nodes, meshes, accessors } = JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString("utf8")) as {
    nodes: { name: string; mesh?: number }[]; meshes: { primitives: { attributes: Record<string, number> }[] }[]; accessors: Box[];
  };
  return Object.fromEntries(nodes.filter(({ mesh }) => mesh !== undefined).map(({ name, mesh }) => [name, accessors[meshes[mesh!]!.primitives[0]!.attributes["POSITION"]!]!]));
}

describe("Alexanderplatz's baked hall", () => {
  afterEach(() => pinLook("current"));

  it("comes only to the Detailed look, and only near the station", () => {
    for (const look of ["current", "pixel"] as const) {
      pinLook(look);
      assert.deepEqual(stationGlbDraws(map, near), []);
      assert.deepEqual(stationsReplacedKeys(map, () => true), []);
      for (const cover of platforms) assert.deepEqual(hallParts(map.city, cover), [{ cover, inside: undefined }]);
      assert.equal(inHall(map.city, ground(0, 0)), undefined);
    }
    pinLook("detailed");
    assert.deepEqual(stationGlbDraws(map, near).map(({ id }) => id), [MODEL.file]);
    assert.deepEqual(stationGlbDraws(map, { ...near, center: MODEL.point(900, 0, 0) }).filter(({ id }) => id === MODEL.file), []);
  });

  it("takes the place of its own two platforms, tracks and mapped buildings, and of nothing of the other station", () => {
    pinLook("detailed");
    assert.equal(platforms.length, 2);
    for (const cover of platforms) assert.equal(hallParts(map.city, cover)[0]!.inside, MODEL);
    const own = stationReplacedKeys(map, MODEL), other = stationReplacedKeys(map, FRIEDRICHSTRASSE_MODEL);
    assert.deepEqual(own.filter((key) => other.includes(key)), []);
    const names = own.filter((key) => key < 2 ** 30).map((key) => map.buildings[key]!);
    assert.ok(names.some(({ name }) => name === "Bahnhof Alexanderplatz"));
    for (const { centre } of names) assert.ok(Math.abs(MODEL.frame(centre)[0]) < 95 && Math.abs(MODEL.frame(centre)[1]) < 20);
    assert.deepEqual(stationsReplacedKeys(map, (owner) => owner === MODEL.owner), own);
    assert.deepEqual([inBase(map.city, ground(0, 0)), inBase(map.city, ground(-90, 0)), inBase(map.city, ground(0, 25))], [MODEL, undefined, undefined]);
  });

  it("stands on the mapped platforms and rails, between the measured walls", () => {
    const boxes = modelBoxes(), box = (part: string): Box => boxes["Alex_" + part]!, floor = PLATFORM_OVER_TRACK * CITY_UNIT;
    for (const part of ["slabs", "edge"]) assert.ok(box(part).max[1]! > floor && box(part).max[1]! < floor + 0.03, `${part} at ${box(part).max[1]}, platform at ${floor}`);
    assert.ok(Math.abs(box("railtop").max[1]!) < 0.01);
    const elevation = cityRailElevation(map), across = map.rails.flatMap(({ kind, points }, i) => kind !== "rail" || !elevation.isElevatedRail(i) ? [] :
      points.slice(1).flatMap((q, k) => {
        const a = MODEL.frame(points[k]!), b = MODEL.frame(q), t = a[0] / (a[0] - b[0]);
        return t >= 0 && t <= 1 ? [a[1] + (b[1] - a[1]) * t] : [];
      })).filter((v) => Math.abs(v) < 20);
    assert.equal(across.length, 4);
    assert.ok(box("railtop").max[2]! >= Math.max(...across) + 0.7 && box("railtop").min[2]! <= Math.min(...across) - 0.7);
    assert.ok(box("sideglass").min[2]! > -20 && box("sideglass").max[2]! < 19 && box("sideglass").max[0]! - box("sideglass").min[0]! > 160);
  });

  it("lights what stands under its roof", () => {
    assert.deepEqual([[0, 0, 1], [0, 0, -5], [0, 30, 1], [-90, 0, 1]].map(([u, v, h]) => underStationRoof(map.city, MODEL.point(u!, v!, h!))), [true, false, false, false]);
  });

  it("keeps the city's decks and walls out of its stair openings", () => {
    pinLook("detailed");
    const sink = new BackdropSink(1 << 20, "berlin"), spans = new Map<number, TileSpan>();
    const rails = map.rails.flatMap(({ points }, i) => points.some((p) => { const [u, v] = MODEL.frame(p); return Math.abs(u) < 140 && Math.abs(v) < 30; }) ? [i] : []);
    drawRailViaducts(sink, map, rails, [], new DetailIndex(map), spans);
    const drawn = sink.result(), hidden = MODEL.keys.flatMap((key) => (spans.has(key) ? [spans.get(key)!] : []));
    assert.ok(hidden.length, "the model stands in for something");
    const holes = platforms.flatMap((cover) => cover.rings.slice(1)), inside: string[] = [];
    for (let t = 0; t < drawn.length / 18; t++) {
      if (hidden.some(([from, to]) => t * 3 >= from && t * 3 < to)) continue;
      const [a, b, c] = [0, 1, 2].map((k) => drawn.subarray(t * 18 + k * 6, t * 18 + k * 6 + 3)) as [Float32Array, Float32Array, Float32Array];
      for (let i = 0; i <= 24; i++) for (let j = 0; j <= 24 - i; j++) {
        const at = [0, 1, 2].map((k) => a[k]! + (b[k]! - a[k]!) * i / 24 + (c[k]! - a[k]!) * j / 24), p: Point2 = [at[0]!, at[2]!];
        if ((at[1]! - VIADUCT_TRACK_Y) * CITY_UNIT > -7 && holes.some((ring) => pointInRing(p, ring))) inside.push(MODEL.frame(p).map(Math.round).join());
      }
    }
    assert.deepEqual([...new Set(inside)], []);
  });
});
