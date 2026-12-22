import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pinLook } from "../../../core/index.ts";
import { amsterdamStreetMesh, preloadAmsterdamStreetAssets, preloadStreetKit, STOEP_M, STREET_CAR_SPECS, type TileProp } from "../../../shared/three/index.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { onWater } from "../layout/city-bridge-arches.ts";
import { canalFleet } from "../layout/city-canal-boats.ts";
import { poseAt } from "../layout/city-canal-routes.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { wayHalfWidth } from "../layout/city-map-way-width.ts";
import { freeLaneM, nearestRoad, postBlocksCar } from "../layout/street-car-geometry.ts";
import { STREET_ASSET_KINDS, type CityStreetIndexFile, type CityStreetTileFile } from "../layout/city-map-street.ts";
import { provideStreetIndex, provideStreetTile, resetStreetTiles, streetTile } from "../layout/city-street-tiles.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { drawParapets } from "./city-bridge-parapets.ts";
import { emitAmsterdamStreetProp, postHitsAmsterdamCar } from "./city-street-props.ts";
import { groundHeights } from "./street-ground-heights.ts";
import { BodyGrid, bodiesMeet, boxBody, placedBody, type PlacedBody } from "./street-prop-bodies.ts";

const cityDir = fileURLToPath(new URL("../../../../../../registry/cities/amsterdam/", import.meta.url));
// A box model of 2 x 1 x 0.4 m standing on its foot.
const block = (() => {
  const v: number[] = [], [x, y, z] = [1, 1, 0.2];
  const p = (a: number, b: number, c: number): number[] => [a * x, b * y, c * z, 0, 0, 0];
  for (const s of [-1, 1]) {
    v.push(...p(-1, 0, s), ...p(1, 0, s), ...p(1, 1, s), ...p(-1, 0, s), ...p(1, 1, s), ...p(-1, 1, s));
    v.push(...p(s, 0, -1), ...p(s, 0, 1), ...p(s, 1, 1), ...p(s, 0, -1), ...p(s, 1, 1), ...p(s, 1, -1));
  }
  return Float32Array.from(v);
})();
const stand = (x: number, z: number, yaw = 0, more: Partial<TileProp> = {}): TileProp =>
  ({ near: block, far: block, at: [x / CITY_UNIT, 0, z / CITY_UNIT], scale: 1 / CITY_UNIT, yaw, rigid: true, ...more });
const meet = (a: TileProp, b: TileProp): boolean => bodiesMeet(placedBody(a), placedBody(b));

describe("the bodies of street props", () => {
  it("meet only where the models touch, turned, leaned or lifted", () => {
    expect(meet(stand(0, 0), stand(0, 0.35))).toBe(true);
    expect(meet(stand(0, 0), stand(0, 0.45))).toBe(false);
    expect(meet(stand(0, 0), stand(0, 0.8, Math.PI / 2))).toBe(true);
    expect(meet(stand(0, 0), stand(0, 1.35, Math.PI / 2))).toBe(false);
    expect(meet(stand(0, 0, 0, { roll: 0.3 }), stand(0, 0.55))).toBe(true);
    expect(meet(stand(0, 0, 0, { roll: -0.3 }), stand(0, 0.55))).toBe(false);
    expect(meet(stand(0, 0), stand(0, 0, 0, { at: [0, 1.2 / CITY_UNIT, 0] }))).toBe(false);
  });
});

describe("every bicycle, parked car and moored boat of Amsterdam", () => {
  beforeAll(async () => {
    pinLook("detailed");
    await Promise.all([preloadStreetKit(), preloadAmsterdamStreetAssets()]);
    provideStreetIndex("amsterdam", JSON.parse(readFileSync(join(cityDir, "street.json"), "utf8")) as CityStreetIndexFile);
    for (const file of readdirSync(join(cityDir, "street"))) {
      const [column = 0, row = 0] = file.replace(".json", "").split("_").map(Number);
      provideStreetTile("amsterdam", column, row, JSON.parse(readFileSync(join(cityDir, "street", file), "utf8")) as CityStreetTileFile);
    }
  });
  afterAll(() => { resetStreetTiles(); pinLook(null); });

  const { faults, count } = { faults: {} as Record<string, number>, count: { bikes: 0, bakedBikes: 0, cars: 0, houseboats: 0, boats: 0 } };
  const fault = (what: string): void => { faults[what] = (faults[what] ?? 0) + 1; };

  // The city is drawn once, as the near level draws it; each test below reads one kind of fault from it.
  beforeAll(() => {
    const map = cityMap("amsterdam"), { tiles } = cityBackdrop(map, new Set()), near = tiles.levels.at(-1)!;
    // Reading the ground builds every near tile, so what stands on each is kept from that one pass.
    const stood = new Map<string, Pick<ReturnType<typeof near.build>, "cars" | "props">>();
    const build: typeof near.build = (column, row) => {
      const built = near.build(column, row);
      stood.set(`${column}_${row}`, { cars: built.cars ?? [], props: built.props ?? [] });
      return built;
    };
    const ground = groundHeights({ ...tiles, levels: [...tiles.levels.slice(0, -1), { ...near, build }] });
    const bikeMeshes = new Set(STREET_ASSET_KINDS.filter((kind) => kind.startsWith("bike-")).map((kind) => amsterdamStreetMesh(kind, "near")));
    const hullMeshes = new Map(STREET_ASSET_KINDS.filter((kind) => /^(house)?boat-/.test(kind)).flatMap((kind) =>
      [true, false].map((lit) => [amsterdamStreetMesh(kind, "near", lit), kind.startsWith("house")] as const)));
    const hulls = new BodyGrid(16), boats: [TileProp, PlacedBody][] = [];
    const cars = new BodyGrid(), others = new BodyGrid(), bikes: [TileProp, PlacedBody][] = [];
    // The stone strip before a house is ground too: what stands on it stands on its top.
    const stoep = amsterdamStreetMesh("quay-stoep", "near"), slabs: TileProp[] = [];
    const drawn = (x: number, z: number): number | undefined => {
      const slab = slabs.find(({ at, yaw }) => {
        const dx = (x - at[0]) * CITY_UNIT, dz = (z - at[2]) * CITY_UNIT, l = dx * Math.cos(yaw) + dz * Math.sin(yaw), w = dz * Math.cos(yaw) - dx * Math.sin(yaw);
        return Math.abs(l) <= 1 && w <= 0 && w >= -1.7;
      });
      return slab ? slab.at[1] + STOEP_M / CITY_UNIT : ground(x, z);
    };
    /** How far a wheel `along` and `across` metres from the middle hangs above the drawn ground, in metres. */
    const air = (at: readonly [number, number, number], fx: number, fz: number, along: number, across: number): number =>
      (at[1] - (drawn(at[0] + (fx * along - fz * across) / CITY_UNIT, at[2] + (fz * along + fx * across) / CITY_UNIT) ?? -Infinity)) * CITY_UNIT;
    const parked: Point2[] = [], posts: Point2[] = [], post = amsterdamStreetMesh("street-bollard", "near"), cargo = amsterdamStreetMesh("bike-cargo", "near");
    const lanes = map.ways.filter((w) => w.bridge && ["main", "busway", "street", "service"].includes(w.kind));
    const inLane = (x: number, z: number): number => Math.max(0, ...lanes.flatMap((w) => w.points.slice(1).map((b, i) =>
      (wayHalfWidth(w) - projectOnSegment([x, z], w.points[i]!, b).distance) * CITY_UNIT)));
    const parapets = new BackdropSink(1024, map.city);
    drawParapets(parapets, map.ways, map.city, map, map.cover);
    for (const prop of parapets.props) others.add(placedBody(prop));
    for (const [x, z] of map.trees) others.add(boxBody([x, z], 0, 0.68, 0.68, 0, 3));
    for (const { props = [] } of stood.values()) slabs.push(...props.filter((prop) => prop.near === stoep));
    for (const [tile, built] of stood) {
      const [column = 0, row = 0] = tile.split("_").map(Number);
      for (const car of built.cars ?? []) {
        const { lengthM, widthM } = STREET_CAR_SPECS[car.id], fx = -Math.sin(car.yaw), fz = Math.cos(car.yaw);
        cars.add(boxBody([car.at[0], car.at[2]], Math.atan2(fz, fx), lengthM, widthM, 0.6, 1.8));
        const wheels = [-0.31, 0.31].flatMap((l) => [-0.42, 0.42].map((w) => air(car.at, fx, fz, lengthM * l, widthM * w)));
        if (wheels.some((gap) => Math.abs(gap) > 0.02)) fault("car wheel off the ground");
        const road = nearestRoad(map, car.at[0], car.at[2]);
        if (road && road.distance < road.half && freeLaneM(map, car.at[0], car.at[2], car.yaw, lengthM, widthM) < 2) fault("car blocks the lane");
        parked.push([car.at[0], car.at[2]]);
        count.cars++;
      }
      for (const prop of built.props ?? []) {
        if (prop.near === stoep) continue;
        const body = placedBody(prop);
        (prop.bob ? hulls : others).add(body);
        const house = hullMeshes.get(prop.near);
        if (house !== undefined) { boats.push([prop, body]); count[house ? "houseboats" : "boats"]++; }
        if (prop.near === post) posts.push([prop.at[0], prop.at[2]]);
        if (!bikeMeshes.has(prop.near)) continue;
        const reach = [-0.85, 0, 0.85].map((l) => inLane(prop.at[0] + Math.cos(prop.yaw) * l / CITY_UNIT, prop.at[2] + Math.sin(prop.yaw) * l / CITY_UNIT));
        if (Math.max(...reach) > 0.3) fault("bike in the lane of a bridge");
        bikes.push([prop, body]);
        const wheels = (prop.near === cargo ? [-0.8, 0.89] : [-0.56, 0.56]).map((l) => air(prop.at, Math.cos(prop.yaw), Math.sin(prop.yaw), l, 0));
        if (wheels.some((gap) => gap > 0.5)) fault("bike over water");
        else if (wheels.some((gap) => Math.abs(gap) > 0.02)) fault("bike wheel off the ground");
      }
      count.bakedBikes += streetTile("amsterdam", column, row)?.bikes.length ?? 0;
    }
    for (const [x, z] of parked) if (posts.some(([px, pz]) => Math.abs(px - x) < 5 && Math.abs(pz - z) < 5 && postBlocksCar(map, x, z, px, pz))) fault("car behind a post");
    // The kerb posts of the city ask the same question before they are drawn: try the far end of every way out.
    for (const [x, z] of parked) {
      const road = nearestRoad(map, x, z);
      if (road && road.distance > road.half && !postHitsAmsterdamCar(parapets, map, x + (road.at[0] - x) * 0.95, z + (road.at[1] - z) * 0.95)) fault("car behind a post");
    }
    for (const [, body] of bikes) {
      if (cars.meets(body)) fault("bike in a car");
      if (others.meets(body)) fault("bike in another body");
    }
    count.bikes = bikes.length;
    // The moving boats sweep their whole routes.
    const passing = new BodyGrid(16);
    for (const route of canalFleet(map).routes) for (let s = 0; s < route.total; s += 1) {
      const p = poseAt(route, s);
      passing.add(boxBody(p.at, p.heading, route.hull.length * CITY_UNIT, route.hull.beam * CITY_UNIT, -9, 20));
    }
    for (const [prop, body] of boats) {
      if (hulls.meets(body)) fault("boat in another hull");
      if (passing.meets(body)) fault("boat in the way of a moving boat");
      const c = Math.cos(prop.yaw), s = Math.sin(prop.yaw), dry = ([u, v]: readonly [number, number], b: PlacedBody["boxes"][number]): boolean => {
        const x = b.x + b.hx * u, z = b.z + b.hz * v;
        return !onWater(map, prop.at[0] + (x * c - z * s) / CITY_UNIT, prop.at[2] + (x * s + z * c) / CITY_UNIT);
      };
      if (body.boxes.some((b) => ([[-1, -1], [-1, 1], [1, -1], [1, 1]] as const).some((corner) => dry(corner, b)))) fault("boat over the quay");
    }
  }, 240_000);

  it("hangs no bicycle over the water beside a bridge", () => { expect(faults["bike over water"] ?? 0).toBe(0); });
  it("stands every wheel of every parked car on the drawn ground", () => { expect(faults["car wheel off the ground"] ?? 0).toBe(0); });
  it("stands no bicycle inside a car", () => { expect(faults["bike in a car"] ?? 0).toBe(0); });
  it("keeps bicycles out of the driving lanes of bridges", () => { expect(faults["bike in the lane of a bridge"] ?? 0).toBe(0); });
  it("leaves every parked car a way out between the posts", () => { expect(faults["car behind a post"] ?? 0).toBe(0); });
  it("leaves two metres free beside a car on a carriageway", () => { expect(faults["car blocks the lane"] ?? 0).toBe(0); });
  it("moors every boat clear of every other hull", () => { expect(faults["boat in another hull"] ?? 0).toBe(0); });
  it("moors no boat in the way of a moving one", () => { expect(faults["boat in the way of a moving boat"] ?? 0).toBe(0); });
  it("keeps every hull off the quay", () => { expect(faults["boat over the quay"] ?? 0).toBe(0); });
  it("stands every bicycle on the ground and clear of every rail, rack, post, tree and other bicycle", () => {
    expect(faults).toEqual({});
  });
  it("keeps the post under a street lamp at every distance", () => {
    const sink = new BackdropSink(1, "amsterdam");
    expect(emitAmsterdamStreetProp(sink, "street-lamp", 0, 0, 0, 0)).toBe(true);
    const { near, mid = near, far } = sink.props[0]!;
    for (const mesh of [near, mid, far]) {
      const ys = Array.from({ length: mesh.length / 6 }, (_, i) => mesh[i * 6 + 1]!), middle = Math.max(...ys) * 0.5;
      expect(ys.some((_, i) => i % 3 === 0 && Math.min(...ys.slice(i, i + 3)) < middle && Math.max(...ys.slice(i, i + 3)) > middle)).toBe(true);
    }
  });
  it("draws every baked bicycle and keeps the streets full", () => {
    expect(count.bikes).toBe(count.bakedBikes);
    expect(count.bikes).toBeGreaterThan(12_000);
    expect(count.cars).toBeGreaterThan(2_300);
    expect(count.boats).toBeGreaterThan(2_000);
    expect(count.houseboats).toBeGreaterThan(700);
  });
});
