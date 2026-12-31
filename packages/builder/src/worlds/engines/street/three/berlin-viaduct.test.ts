import { afterEach, describe, expect, it } from "vitest";
import { setRenderLook } from "../../../core/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y, VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import { pointInRing, projectOnSegment } from "../layout/city-map-plane.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { BERLIN_HALLS, drawBerlinHall } from "./berlin-halls.ts";
import { stationFrame } from "./berlin-friedrichstrasse.ts";
import { FRAMES, shedFrame, shedHeight, shedLines } from "./berlin-station-shed.ts";
import { stationRoof } from "./berlin-station-roof.ts";
import { berlinViaduct } from "./berlin-viaduct.ts";
import { crossing } from "./berlin-viaduct-runs.ts";
import { sceneCamera } from "../../../shared/layout/index.ts";
import { MapTiles } from "../../../shared/three/index.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { BackdropSink, type Point3 } from "./city-backdrop-sink.ts";
import { DetailIndex } from "./city-detail-index.ts";
import { RAIL_VIADUCT_DECK_HALF, drawRailViaducts } from "./city-rail-viaduct.ts";

const map = cityMap("berlin"), index = new DetailIndex(map), elev = cityRailElevation(map);
const rails = map.rails.flatMap((rail, i) => rail.kind !== "metro" && elev.isElevatedRail(i) ? [i] : []);
const metresUp = (y: number): number => (y - GROUND_Y) * CITY_UNIT;

function drawn(): Point3[][] {
  const sink = new BackdropSink(1 << 20, "berlin");
  drawRailViaducts(sink, map, map.rails.map((_, i) => i), [], index);
  return triangles(sink);
}
function triangles(sink: BackdropSink): Point3[][] {
  const raw = sink.result(), at = (i: number): Point3 => [raw[i]!, raw[i + 1]!, raw[i + 2]!];
  return Array.from({ length: raw.length / 18 }, (_, i) => [at(i * 18), at(i * 18 + 6), at(i * 18 + 12)]);
}
const gap = ([x, z]: Point2, line: readonly Point2[]): number => Math.min(...line.slice(1).map((b, i) => projectOnSegment([x, z], line[i]!, b).distance));

describe("Berlin's elevated railway in the detailed look", () => {
  afterEach(() => { setRenderLook("current"); });

  it("opens a bridge over every street the railway crosses", () => {
    setRenderLook("detailed");
    const sites = berlinViaduct(map, RAIL_VIADUCT_DECK_HALF)!, closed = new Set<string>();
    for (const i of rails) {
      const line = map.rails[i]!.points;
      for (let k = 0; k + 1 < line.length; k++) for (const way of map.ways) {
        if (!["main", "street", "busway"].includes(way.kind) || way.layer < 0) continue;
        for (let j = 0; j + 1 < way.points.length; j++) {
          const hit = crossing(line[k]!, line[k + 1]!, way.points[j]!, way.points[j + 1]!);
          if (!hit) continue;
          const [a, b] = [line[k]!, line[k + 1]!], at: Point2 = [a[0] + (b[0] - a[0]) * hit[0], a[1] + (b[1] - a[1]) * hit[0]];
          if (metresUp(elev.railYAt(i, at[0], at[1])) < 6.5 || elev.inLandmarkDeck(at[0], at[1])) continue;
          if (!sites.some(({ ring }) => pointInRing(at, ring as Point2[]))) closed.add(`${way.name} ${at.map((v) => v.toFixed(0))}`);
        }
      }
    }
    expect([...closed]).toEqual([]);
  });

  it("leaves the way under every steel bridge free, but for its columns and piers", () => {
    setRenderLook("detailed");
    const all = drawn(), sites = berlinViaduct(map, RAIL_VIADUCT_DECK_HALF)!.filter(({ bridge }) => !bridge.arch);
    expect(sites.length).toBe(22);
    for (const { bridge } of sites) {
      const [al, ar, br, bl] = bridge.ring, mix = (a: Point2, b: Point2, t: number): Point2 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const inner = [mix(al, bl, 0.06), mix(ar, br, 0.06), mix(ar, br, 0.94), mix(al, bl, 0.94)];
      const posts = bridge.columns?.flat() ?? [], low = GROUND_Y + Math.min(5.75, bridge.clear) / CITY_UNIT;
      for (const points of all) {
        const x = (points[0]![0] + points[1]![0] + points[2]![0]) / 3, z = (points[0]![2] + points[1]![2] + points[2]![2]) / 3;
        if (!pointInRing([x, z], inner) || Math.min(...points.map((p) => p[1])) > low - 0.001) continue;
        const free = Math.min(...posts.map(([px, pz]) => Math.hypot(px - x, pz - z)), ...(bridge.piers ?? []).map((pier) => gap([x, z], pier)));
        expect(free, `${bridge.name} at ${x.toFixed(1)}, ${z.toFixed(1)}`).toBeLessThan(0.7);
      }
    }
  });

  it("keeps columns off the tram tracks and everything out of the trains' way", () => {
    setRenderLook("detailed");
    const sites = berlinViaduct(map, RAIL_VIADUCT_DECK_HALF)!, trams = map.rails.filter(({ kind }) => kind === "tram");
    for (const { bridge } of sites) for (const post of bridge.columns?.flat() ?? []) {
      expect(Math.min(...trams.map(({ points }) => gap(post, points))) * CITY_UNIT, bridge.name).toBeGreaterThan(1.5);
    }
    const tracks = rails.map((i) => map.rails[i]!.points);
    const near = new Set<string>();
    for (const [x, y, z] of drawn().flat()) {
      if (y < VIADUCT_TRACK_Y + 0.02 || Math.abs(elev.trackYAt(x, z) - VIADUCT_TRACK_Y) > 0.01) continue;
      if (Math.min(...tracks.map((line) => gap([x, z], line))) * CITY_UNIT < 1.7) near.add(`${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
    expect([...near]).toEqual([]);
  });

  it("lets no railing through a platform's floor", () => {
    setRenderLook("detailed");
    const raised = map.cover.flatMap((cover) => {
      const y = cover.kind === "platform" ? elev.platformYAt(cover) : undefined;
      // The main station draws its own platforms.
      return y === undefined || cover.name === "Berlin Hauptbahnhof" ? [] : [{ y, box: cover.box, ring: cover.rings[0]! }];
    });
    const through = new Set<string>();
    for (const [x, y, z] of drawn().flat()) for (const { y: floor, box, ring } of raised) {
      if (x < box[0] || x > box[1] || z < box[2] || z > box[3] || y < floor - 0.05 || !pointInRing([x, z], ring)) continue;
      through.add(`${x.toFixed(0)}, ${z.toFixed(0)}`);
    }
    expect([...through]).toEqual([]);
  });

  it("changes nothing in the other looks", () => {
    for (const look of ["current", "pixel"] as const) {
      setRenderLook(look);
      expect(berlinViaduct(map, RAIL_VIADUCT_DECK_HALF)).toBeUndefined();
      const sink = new BackdropSink(1 << 10, "berlin");
      for (const cover of map.cover) drawBerlinHall(sink, map, cover);
      expect(sink.floats).toBe(0);
    }
  });

  it("lays the roof of Friedrichstraße over the hall's own shell", () => {
    for (const regional of [false, true]) {
      const sink = new BackdropSink(1 << 16, "berlin");
      stationRoof(sink, regional);
      const ridge = shedHeight(1, regional), eaves = shedHeight(0, regional), n = regional ? 1 : 0;
      // The halls end in a slant: between the two inner corners there is roof all the way across.
      const west = Math.max(...shedFrame(0).slice(n, n + 2).map(([u]) => u)), east = Math.min(...shedFrame(FRAMES - 1).slice(n, n + 2).map(([u]) => u));
      for (const points of triangles(sink)) {
        const [x, y, z] = [0, 1, 2].map((i) => (points[0]![i]! + points[1]![i]! + points[2]![i]!) / 3) as [number, number, number], [u, v] = stationFrame([x, z]);
        if (u < west || u > east || v > shedLines(u)[n + 1]! - 0.5 || (y - VIADUCT_TRACK_Y) * CITY_UNIT < eaves) continue;
        const half = (shedLines(u)[n + 1]! - shedLines(u)[n]!) / 2, fraction = 1 - Math.abs(v - shedLines(u)[n]! - half) / half;
        expect((y - VIADUCT_TRACK_Y) * CITY_UNIT, `${u.toFixed(1)}, ${v.toFixed(1)}`).toBeGreaterThan(shedHeight(fraction, regional) + 0.02);
      }
      const heights = triangles(sink).flat().flatMap(([x, y, z]) => {
        const [u, v] = stationFrame([x, z]);
        return u > west + 0.05 && u < east - 0.05 && v > shedLines(u)[n]! + 0.05 && v < shedLines(u)[n + 1]! - 0.05 ? [(y - VIADUCT_TRACK_Y) * CITY_UNIT] : [];
      });
      expect(Math.min(...heights)).toBeGreaterThan(eaves + 0.05);
      expect(Math.max(...heights)).toBeLessThan(ridge + 0.7);
    }
  });

  it("draws the halls of Alexanderplatz and Hackescher Markt once, high over the trains", () => {
    setRenderLook("detailed");
    for (const { platform, walls, vault } of BERLIN_HALLS) {
      const hall = map.cover.filter(({ kind, name }) => kind === "platform" && name === platform).map((cover) => {
        const sink = new BackdropSink(1 << 16, "berlin");
        drawBerlinHall(sink, map, cover);
        return sink;
      }).filter((sink) => sink.floats);
      expect(hall.length, platform).toBe(1);
      const between = [...walls[0], ...[...walls[1]].reverse()];
      for (const points of triangles(hall[0]!)) {
        const at: Point2 = [(points[0]![0] + points[1]![0] + points[2]![0]) / 3, (points[0]![2] + points[1]![2] + points[2]![2]) / 3];
        if (!pointInRing(at, between) || gap(at, walls[0]) < 0.3 || gap(at, walls[1]) < 0.3) continue;
        expect((Math.min(...points.map((p) => p[1])) - VIADUCT_TRACK_Y) * CITY_UNIT, platform).toBeGreaterThan(Math.min(6.1, vault[0]![1] - 0.5));
      }
    }
  });

  it("keeps automatic Berlin overview viaduct triangles at Current level and refines near tiles at HOUSES_FROM", () => {
    const prevSearch = globalThis.location, prevStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, "location", { value: { search: "" }, configurable: true });
    Object.defineProperty(globalThis, "localStorage", { value: { getItem: () => null, setItem() {}, removeItem() {} }, configurable: true });
    try {
      setRenderLook("current"); // clears memoryFallback so empty storage leaves chosenLook() === null -> automatic "detailed"
      const bd = cityBackdrop(map, new Set()), mt = new MapTiles(bd.tiles, { slice: 10000 });
      const farCam = sceneCamera(map.core ?? map.bounds, 24, { yaw: 0, tilt: 0.72, zoom: 0.16, orbitPan: { x: 0, y: 0 } }, 390, 844);
      let far = mt.frame(farCam, 10000, undefined, false, 3_500_000, true);
      for (let i = 0; i < 12 && mt.pending; i++) far = mt.frame(farCam, 10000, undefined, false, 3_500_000, true);
      const farFlats = far.tiles.filter((t) => t.level !== 1).reduce((s, t) => s + t.flats / 3, 0);
      expect(farFlats).toBeLessThan(60_000);
      const nearCam = sceneCamera([90, 140, -210, -170], 24, { yaw: 0, tilt: 0.65, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1280, 800);
      let near = mt.frame(nearCam, 10000, undefined, true, 3_500_000, true);
      for (let i = 0; i < 12; i++) near = mt.frame(nearCam, 10000, undefined, true, 3_500_000, true);
      const nearViaduct = near.tiles.filter((t) => t.castsShadow);
      expect(nearViaduct.length).toBeGreaterThan(0);
      expect(nearViaduct.reduce((s, t) => s + t.flats / 3, 0)).toBeGreaterThan(15_000);
    } finally {
      Object.defineProperty(globalThis, "location", { value: prevSearch, configurable: true });
      Object.defineProperty(globalThis, "localStorage", { value: prevStorage, configurable: true });
    }
  });
});
