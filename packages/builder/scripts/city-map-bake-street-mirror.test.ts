// What of the street's boats and cars the canal mirrors, and the true thickness of its posts at every distance.
import { afterAll, beforeAll, expect, test } from "vitest";
import { pinLook } from "../src/worlds/core/index.ts";
import { eyeCamera } from "../src/worlds/shared/layout/index.ts";
import { amsterdamDistantMesh, amsterdamStreetMesh, preloadAmsterdamStreetAssets, StreetCarLayer, type StreetCarId } from "../src/worlds/shared/three/index.ts";
import { MapTile } from "../src/worlds/shared/three/map-tiles.ts";
import type { SceneLighting, TileDraw } from "../src/worlds/shared/three/scene-frame.ts";
import { TileProps } from "../src/worlds/shared/three/tile-props.ts";
import type { CityMap } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { BackdropSink } from "../src/worlds/engines/street/three/city-backdrop-sink.ts";
import { drawAmsterdamStreetItems } from "../src/worlds/engines/street/three/city-street-props.ts";

beforeAll(async () => { pinLook("detailed"); await preloadAmsterdamStreetAssets(); });
afterAll(() => { pinLook(null); });

// A canal along x from z 0 to 10, with the eye over its middle, looking along it.
const canal: [number, number][] = [[-200, 0], [200, 0], [200, 10], [-200, 10]];
const map = { city: "amsterdam", bounds: [-200, 200, -200, 200], hasTerrain: false, ways: [], cover: [], water: [[canal]], buildings: [], trees: [], furniture: [] } as unknown as CityMap;
const lighting = { gain: [1, 1, 1], glow: 0, sun: null } as unknown as SceneLighting;

function street(boatX: number, houseX: number, carX: number, carZ = -1.2): { tiles: TileDraw[]; sink: BackdropSink } {
  const sink = new BackdropSink(1024, "amsterdam");
  drawAmsterdamStreetItems(sink, map,
    [{ kind: "houseboat-barge", at: [houseX, 2], yaw: 0, lengthM: 18, widthM: 4.2, lit: true }], [{ kind: "boat-sloop-classic", at: [boatX, 8], yaw: 0 }],
    [{ kind: "car-saloon-a", at: [carX, carZ], yaw: Math.PI / 2 }], [], [{ kind: "street-lamp", at: [6, -2], yaw: 0 }]);
  return { sink, tiles: [{ tile: new MapTile(3, 0, 0, { flats: new Float32Array(), props: sink.props, cars: sink.cars }), flats: [], facades: [] }] };
}

test("the canal mirrors a houseboat, a moored boat and a car on its quay, with light models and few draws", () => {
  const { tiles, sink } = street(12, 14, 12), view = eyeCamera([0, 1, 5], -Math.PI / 2, 0, 60, 1280, 720), props = new TileProps();
  props.visible(tiles, view);
  const hulls = props.floating(0, 5, 62.5);
  expect(hulls.map((g) => g.getAttribute("position").count).sort()).toEqual([
    amsterdamStreetMesh("houseboat-barge", "far")!.length / 6, amsterdamStreetMesh("boat-sloop-classic", "mid", false)!.length / 6,
  ].sort());
  expect(props.floating(0, 5, 62.5)).toBe(hulls);

  expect(sink.cars[0]!.quay).toBe(true);
  const layer = new StreetCarLayer(), mirror: Parameters<StreetCarLayer["emit"]>[3] = [], models = (layer as unknown as { models: Map<string, unknown> }).models;
  models.set(`${sink.cars[0]!.id satisfies StreetCarId}:far`, { body: hulls[0], glass: null });
  expect(layer.mirror(tiles, view, lighting, mirror)).toBe(1);
  expect(mirror.flatMap((o) => "isInstancedMesh" in o && "count" in o ? [o.count] : [])).toEqual([1]);
  layer.dispose(); props.dispose();
});

test("the mirror leaves out small boats beyond 60 m and cars away from the water", () => {
  const { tiles, sink } = street(40, 45, 12, -9), view = eyeCamera([0, 1, 5], -Math.PI / 2, 0, 60, 1280, 720), props = new TileProps(), layer = new StreetCarLayer();
  props.visible(tiles, view);
  expect(props.floating(0, 5, 62.5)).toHaveLength(1);
  expect(props.floating(0, 5, 40)).toHaveLength(0);
  expect(sink.cars[0]!.quay).toBeUndefined();
  expect(layer.mirror(tiles, view, lighting, [])).toBe(0);
  layer.dispose(); props.dispose();
});

/** The least width of a post at a height, seen from any side, in metres: `inside` keeps the arm of the lamp out. */
function thickness(mesh: Float32Array, y: number, middle: number, reach = 0.12): number {
  const cut: [number, number][] = [];
  for (let i = 0; i < mesh.length; i += 18) for (let e = 0; e < 3; e++) {
    const a = i + e * 6, b = i + ((e + 1) % 3) * 6, ya = mesh[a + 1]!, yb = mesh[b + 1]!;
    if ((ya - y) * (yb - y) >= 0) continue;
    const w = (y - ya) / (yb - ya), x = mesh[a]! + (mesh[b]! - mesh[a]!) * w - middle, z = mesh[a + 2]! + (mesh[b + 2]! - mesh[a + 2]!) * w;
    if (Math.hypot(x, z) < reach) cut.push([x, z]);
  }
  return Math.min(...Array.from({ length: 12 }, (_, i) => {
    const c = Math.cos(i * Math.PI / 12), s = Math.sin(i * Math.PI / 12), across = cut.map(([x, z]) => x * c + z * s);
    return cut.length ? Math.max(...across) - Math.min(...across) : 0;
  }));
}

test("lamp and kerb posts keep their true thickness at every 25 cm of height in every model", () => {
  for (const [kind, middle, top] of [["street-lamp", 0.173, 3.35], ["street-bollard", 0, 0.75], ["quay-lantern", 0, 3.42]] as const) for (const lod of ["near", "mid", "far"] as const) {
    const mesh = amsterdamStreetMesh(kind, lod)!, thin = lod === "far" ? 0.05 : 0.035;
    for (let y = 0.1; y < top; y += 0.25) expect(thickness(mesh, y, middle, kind === "quay-lantern" ? 0.2 : 0.12), `${kind} ${lod} at ${y.toFixed(2)} m`).toBeGreaterThan(thin);
  }
});

test("a far lamp post spans a pixel beyond 80 m", () => {
  for (const [kind, middle, top] of [["street-lamp", 0.173, 3.35], ["quay-lantern", 0, 3.42]] as const) {
    const mesh = amsterdamDistantMesh(kind)!;
    for (let y = 1.1; y < top; y += 0.25) expect(thickness(mesh, y, middle, 0.2), `${kind} at ${y.toFixed(2)} m`).toBeGreaterThan(0.09);
  }
  expect(amsterdamDistantMesh("street-bollard")).toBeUndefined();
});
