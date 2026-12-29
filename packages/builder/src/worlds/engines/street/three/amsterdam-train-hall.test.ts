import { afterEach, describe, expect, it } from "vitest";
import { setRenderLook } from "../../../core/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y, RAILWAY_PLATFORM_Y, TRACK_Y } from "../layout/city-map-levels.ts";
import { pointInRing, projectOnSegment } from "../layout/city-map-plane.ts";
import { shedFrames } from "../layout/city-map-sheds.ts";
import { amsterdamStationPaving, drawAmsterdamStationPlatform } from "./amsterdam-station-platform.ts";
import { inAmsterdamHall, underAmsterdamHall } from "./amsterdam-train-hall.ts";
import { BackdropSink, GroundSink } from "./city-backdrop-sink.ts";
import { LAYERS } from "./city-ground-layers.ts";
import { trainShedBodies } from "./city-train-sheds.ts";

const map = cityMap("amsterdam"), sheds = shedFrames(map);
const tracks = map.rails.filter(({ kind }) => kind === "rail").map(({ points }) => points);
const gap = (p: Point2, line: readonly Point2[]): number => Math.min(...line.slice(1).map((b, i) => projectOnSegment(p, line[i]!, b).distance));
const toTrack = (p: Point2): number => Math.min(...tracks.map((line) => gap(p, line))) * CITY_UNIT;

function vertices(): [number, number, number][] {
  return trainShedBodies(map).flatMap(({ mesh, at }) => mesh.faces.flatMap(({ points }) =>
    points.map((p): [number, number, number] => [p[0]! + at[0]!, p[1]! + at[1]!, p[2]! + at[2]!])));
}

describe("the roofs of Amsterdam Centraal in the detailed look", () => {
  afterEach(() => { setRenderLook("current"); });

  it("cover every track they covered before, from end to end", () => {
    const plain = vertices();
    setRenderLook("detailed");
    const own = vertices();
    for (const { u, from, to, building } of sheds) {
      const along = (list: typeof own): number[] => list.flatMap(([x, y, z]) => y > GROUND_Y + 4 && pointInRing([x, z], building.rings[0]!) ? [x * u[0] + z * u[1]] : []);
      for (const list of [along(plain), along(own)]) {
        expect(Math.min(...list), building.name).toBeLessThan(from + 2);
        expect(Math.max(...list), building.name).toBeGreaterThan(to - 2);
      }
    }
  });

  it("stand clear of every train: whatever reaches down does so on a platform", () => {
    setRenderLook("detailed");
    const low = vertices().filter(([, y]) => y > TRACK_Y && y < TRACK_Y + 5.2 / CITY_UNIT);
    expect(low.length).toBeGreaterThan(200);
    const near = new Set(low.flatMap(([x, , z]) => toTrack([x, z]) < 1.8 ? [`${x.toFixed(0)}, ${z.toFixed(0)}`] : []));
    expect([...near]).toEqual([]);
  });

  it("draw the signal house, the valley and the promenade themselves, in this look only", () => {
    const inside = (): string[] => map.buildings.filter((b) => inAmsterdamHall(map, b)).map((b) => b.name ?? b.use);
    expect(inside()).toEqual([]);
    setRenderLook("detailed");
    expect(inside().sort()).toEqual(["Amsterdam Centraal IJboulevard", "Seinwachtershuis", "works"]);
  });

  it("leave out the map's fences below the platforms, and no other", () => {
    const left = (): number => map.barriers.filter(({ points }) => underAmsterdamHall(map, points)).length;
    expect(left()).toBe(0);
    setRenderLook("detailed");
    expect(left()).toBeGreaterThan(8);
    expect(left()).toBeLessThan(20);
  });

  it("pave the platforms by the tracks, with a railing round every opening", () => {
    setRenderLook("detailed");
    let platforms = 0, railed = 0;
    for (const cover of map.cover) {
      const sink = new BackdropSink(1 << 14, "amsterdam");
      if (!drawAmsterdamStationPlatform(sink, map, cover, RAILWAY_PLATFORM_Y)) continue;
      platforms++;
      const ground = new GroundSink(LAYERS, 1 << 10);
      amsterdamStationPaving(ground, map, cover, RAILWAY_PLATFORM_Y);
      expect(ground.result().ground.length, cover.name).toBeGreaterThan(0);
      const raw = sink.result();
      let high = -Infinity;
      for (let i = 0; i < raw.length; i += 6) {
        high = Math.max(high, raw[i + 1]!);
        if (raw[i + 1]! > RAILWAY_PLATFORM_Y + 0.05) expect(toTrack([raw[i]!, raw[i + 2]!]), cover.name).toBeGreaterThan(1.6);
      }
      if (high > RAILWAY_PLATFORM_Y + 1 / CITY_UNIT) railed++;
    }
    expect(platforms).toBe(21);
    expect(railed).toBeGreaterThan(14);
  });

  it("leave the other looks as they were", () => {
    const sink = new BackdropSink(1 << 10, "amsterdam"), ground = new GroundSink(LAYERS, 1 << 10);
    for (const look of ["current", "pixel"] as const) {
      setRenderLook(look);
      for (const cover of map.cover) {
        expect(drawAmsterdamStationPlatform(sink, map, cover, RAILWAY_PLATFORM_Y)).toBe(false);
        amsterdamStationPaving(ground, map, cover, RAILWAY_PLATFORM_Y);
      }
    }
    expect([sink.floats, ground.result().ground.length]).toEqual([0, 0]);
  });
});
