import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { cityMesh, type TileSpan, type TrafficInstance } from "../../../shared/three/index.ts";
import { findHauptbahnhof, hauptbahnhofFrame } from "../layout/berlin-landmark-hauptbahnhof-frame.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { hbfCurvePoint } from "./berlin-hbf-boards.ts";
import { clearOfOpenHall, HBF_CROWD, HBF_MODEL_DECK, hbfLampLit, hbfOpenAir, hbfReplacedKeys, hbfUnderStreet } from "./berlin-hbf-platforms.ts";
import { STATION_MODELS } from "./berlin-station-models.ts";
import { BackdropSink, GroundSink } from "./city-backdrop-sink.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { drawDetailFurniture } from "./city-detail-furniture.ts";
import { drawDetailRails } from "./city-detail-rails.ts";
import { LAYERS } from "./city-ground-layers.ts";
import { drawRailViaducts } from "./city-rail-viaduct.ts";

const map = cityMap("berlin"), index = new DetailIndex(map), frame = hauptbahnhofFrame(findHauptbahnhof(map)!);

/** How many of a tile's raised vertices stand inside the station model, left over once its spans are out. */
function leftInside(flats: Float32Array, spans: ReadonlyMap<number, TileSpan>): number {
  let left = 0;
  for (let v = 0; v < flats.length / 6; v++) {
    const [x, y, z] = flats.subarray(v * 6, v * 6 + 3) as unknown as [number, number, number];
    const [e, n] = frame.fromWorld(x, z), along = e * CITY_UNIT, across = n * CITY_UNIT - hbfCurvePoint(along, 0)[1];
    if (y < GROUND_Y + 5 / CITY_UNIT || along < -215 || along > 185 || Math.abs(across) > 34) continue;
    if (![...spans.values()].some(([from, to]) => v >= from && v < to)) left++;
  }
  return left;
}

describe("Berlin Hauptbahnhof mapped tracks and platforms under the station model", () => {
  it("knows span keys in Berlin only, clear of every building", () => {
    assert.ok(hbfReplacedKeys(map).length > 0 && hbfReplacedKeys(map).every((key) => key > map.buildings.length));
    assert.deepEqual(hbfReplacedKeys(cityMap("amsterdam")), []);
  });

  it("keeps every viaduct and platform piece inside the model in spans the view can leave out, in every look", () => {
    const covers = map.cover.flatMap((cover, i) => (cover.kind === "platform" ? [i] : []));
    try {
      for (const look of ["current", "detailed"] as const) {
        pinLook(look);
        const sink = new BackdropSink(1 << 16, map.city), spans = new Map<number, TileSpan>();
        drawRailViaducts(sink, map, map.rails.map((_, i) => i), covers, index, spans);
        const flats = sink.result();
        assert.ok(leftInside(flats, new Map()) > 0, "the map draws there without the model");
        assert.equal(leftInside(flats, spans), 0, look);
        const taken = [...spans.values()].reduce((sum, [from, to]) => sum + to - from, 0);
        assert.ok(taken < flats.length / 12, "most of the city's viaducts stay");
        for (const keys of [hbfReplacedKeys(map), ...STATION_MODELS.map((model) => model.keys)]) assert.ok(keys.some((key) => !spans.has(key)), "keys are left over");
      }
    } finally { pinLook(null); }
  });

  it("leaves no gap where the map draws neither its own deck nor the model's", () => {
    const elev = cityRailElevation(map);
    for (const [n, line] of index.railLines.entries()) {
      if (!elev.isElevatedRail(index.railMapIndices[n]!)) continue;
      for (const [x, z] of line.points) {
        if (!elev.inLandmarkDeck(x, z)) continue;
        const s = frame.fromWorld(x, z)[0] * CITY_UNIT;
        assert.ok(s >= HBF_MODEL_DECK.west && s <= HBF_MODEL_DECK.east, `track ends in the air at ${s.toFixed(1)} m`);
      }
    }
  });

  it("keeps the close-up tracks and platforms in such spans too", () => {
    const sink = new BackdropSink(1 << 16, map.city), spans = new Map<number, TileSpan>();
    const rails = index.railLines.map((line, n) => ({ line: n, segments: line.points.slice(1).map((_, i) => i) }));
    drawDetailRails(sink, index, { ...index.items(0, 0), rails, platforms: map.cover.filter((cover) => cover.kind === "platform") }, spans);
    const flats = sink.result();
    assert.ok(leftInside(flats, new Map()) > 0);
    assert.equal(leftInside(flats, spans), 0);
  });

  it("leaves out the mapped benches and bins that would stand in the model's hall, and no others", () => {
    const local = (x: number, z: number): [number, number] => { const [s, t] = frame.fromWorld(x, z); return [s * CITY_UNIT, t * CITY_UNIT]; };
    const inHall = (x: number, z: number): boolean => { const [s, t] = local(x, z); return Math.abs(s) < 26 && t > -80 && t < 60; };
    const items = map.furniture.filter(({ kind, at }) => kind !== "crossing" && kind !== "signals" && Math.hypot(...local(at[0], at[1])) < 300);
    assert.ok(items.filter(({ at }) => inHall(at[0], at[1])).length > 8, "the map has furniture there");
    const keys = new Set(hbfReplacedKeys(map));
    let kept = 0;
    for (const item of items) {
      const sink = new BackdropSink(1 << 12, map.city), spans = new Map<number, TileSpan>();
      drawDetailFurniture(sink, new GroundSink(LAYERS, 1 << 10), index, { ...index.items(0, 0), quays: [], barriers: [], furniture: [item] }, spans);
      const taken = [...spans.values()].reduce((sum, [from, to]) => sum + to - from, 0);
      const left = sink.floats / 6 - taken + sink.props.filter((p) => p.building === undefined || !keys.has(p.building)).length;
      if (inHall(item.at[0], item.at[1])) assert.equal(left, 0, `a ${item.kind} stands in the hall`);
      else if (left) kept++;
    }
    assert.ok(kept > 20, "the streets around keep theirs");
  });

  it("lights trains by the station's lamps after dark, under its roof and in the detailed look only", () => {
    const car = (s: number): TrafficInstance => {
      const [x, z] = frame.toWorld(s / CITY_UNIT, hbfCurvePoint(s, 0)[1] / CITY_UNIT);
      return { id: "car " + s, mode: "train", model: "train", at: [x, GROUND_Y + 4, z], heading: 0, turn: [1, 0], scale: 1, step: 0, ink: [1, 1, 1], mesh: cityMesh() };
    };
    const cars = [car(0), car(140), car(190)], lit = (glow: number) => hbfLampLit(map, cars, glow).map((c) => c.roomLight ?? 0);
    try {
      pinLook("detailed");
      assert.deepEqual(lit(1), [4, 4, 0]);
      assert.deepEqual(lit(0), [0, 0, 0]);
      pinLook("current");
      assert.deepEqual(lit(1), [0, 0, 0]);
    } finally { pinLook(null); }
  });

  it("hides the street's walkers and traffic over the open lower platforms and their tunnels, but not the people down there", () => {
    const frame = hauptbahnhofFrame(findHauptbahnhof(map)!);
    const at = (s: number, t: number, y = GROUND_Y): number[] => [frame.centre[0] + (frame.ew[0] * s + frame.ns[0] * t) / CITY_UNIT, y,
      frame.centre[1] + (frame.ew[1] * s + frame.ns[1] * t) / CITY_UNIT];
    try {
      pinLook("detailed");
      const hidden = hbfUnderStreet(map, "hauptbahnhof", 0)!;
      const over = (id: string, s: number, t: number): boolean => hidden(id, at(s, t)[0]!, at(s, t)[2]!);
      assert.deepEqual([over("walker.1", 0, 0), over("walker.1", 20, 110), over("walker.1", -20, -110), over(HBF_CROWD + 1, 0, 0), over("walker.1", 60, 0), over("walker.1", 0, 130)],
        [true, true, true, false, false, false]);
      const bus = { at: at(0, 100) }, far = { at: at(90, 100) }, metro = { at: at(0, 100), underground: true }, below = { at: at(0, 100, GROUND_Y - 4) };
      assert.deepEqual(clearOfOpenHall([bus, far, metro, below], hidden), [far, metro, below]);
      assert.equal(hbfUnderStreet(map, "hauptbahnhof", 1), undefined);
      assert.equal(hbfUnderStreet(map, undefined, undefined), undefined);
      pinLook("current");
      assert.equal(hbfUnderStreet(map, "hauptbahnhof", 0), undefined);
    } finally { pinLook(null); }
  });

  it("keeps the street's birds out of the open lower platforms in the detailed look only", () => {
    try {
      pinLook("detailed");
      assert.equal(hbfOpenAir(map, "hauptbahnhof", 0), undefined);
      assert.equal(hbfOpenAir(map, "hauptbahnhof", 1), map);
      assert.equal(hbfOpenAir(map, undefined, undefined), map);
      pinLook("current");
      assert.equal(hbfOpenAir(map, "hauptbahnhof", 0), map);
    } finally { pinLook(null); }
  });
});
