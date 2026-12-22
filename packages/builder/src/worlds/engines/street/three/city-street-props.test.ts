import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { pinLook } from "../../../core/index.ts";
import {
  amsterdamStreetMesh, amsterdamStreetSize, carBodyClearanceM, hasAmsterdamStreetAssets,
  pavingChunk, preloadAmsterdamStreetAssets, resolveStreetCar, STREET_CAR_IDS, STREET_CAR_SPECS,
  StreetCarLayer, type StreetCarPlacement,
} from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import {
  decodeStreetIndex, decodeStreetTile, STREET_ASSET_KINDS,
  type CityStreetIndexFile, type CityStreetTileFile,
} from "../layout/city-map-street.ts";
import {
  loadStreetIndex, provideStreetIndex, provideStreetTile, requestStreetTile, resetStreetTiles, streetIndex, streetTile,
} from "../layout/city-street-tiles.ts";
import {
  BUILDING_CLEAR_M, carAxes, carHitsBridge, carHitsBuilding, carHitsWater, carOverlapsCar, carPointClearanceM,
  OBSTACLE_CLEAR_M, TREE_TRUNK_RADIUS_M, WATER_EDGE_MARGIN_M,
} from "../layout/street-car-geometry.ts";
import { onWater } from "../layout/city-bridge-arches.ts";
import { canalFleet } from "../layout/city-canal-boats.ts";
import { poseAt } from "../layout/city-canal-routes.ts";
import { cityMap, type CityMap } from "../layout/city-map-data.ts";
import { streetFurniture } from "../view/street-opening.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { WALK_Y, WAY_Y } from "../layout/city-map-levels.ts";
import { drawAmsterdamStreetItems, streetCarGroundY } from "./city-street-props.ts";

const amsCityDir = fileURLToPath(new URL("../../../../../../registry/cities/amsterdam/", import.meta.url));

test("Default look never requests street.json, street tiles, street-props, or street-cars and keeps paving/bark untouched", async () => {
  const origFetch = globalThis.fetch;
  const requested: string[] = [];
  globalThis.fetch = ((input: RequestInfo | URL) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    requested.push(url);
    if (/street\.json|\/street\/|amsterdam-street-|street-cars\//.test(url)) {
      throw new Error(`Default look must not request Detailed street asset: ${url}`);
    }
    return Promise.resolve(new Response("{}", { status: 404 }));
  }) as typeof fetch;
  try {
    pinLook("current");
    resetStreetTiles();
    await preloadAmsterdamStreetAssets();
    await loadStreetIndex("amsterdam");
    assert.equal(requestStreetTile("amsterdam", 0, 0), false, "Default look never marks street tiles pending");
    assert.equal(streetIndex("amsterdam"), undefined, "Default look exposes no street index");
    assert.equal(streetTile("amsterdam", 0, 0), undefined, "Default look exposes no street tile");
    assert.equal(hasAmsterdamStreetAssets(), false, "Default look never loads Amsterdam street prop packs");
    // streetFurniture in Default look must not request Amsterdam street packs or street.json.
    await streetFurniture("amsterdam");
    const forbidden = requested.filter((u) => /street\.json|\/street\/|amsterdam-street-|street-cars\//.test(u));
    assert.deepEqual(forbidden, [], "zero Detailed street asset requests in Default look");
    // Default paving and non-Amsterdam cities keep original brick widths; Detailed Amsterdam uses 20x10 cm bricks.
    assert.ok(pavingChunk(false).includes("bool ams=false;"), "Default paving keeps original brick widths");
    assert.ok(pavingChunk(true).includes("bool ams=dutchBrick;"), "Detailed paving scopes 20x10 cm bricks to dutchBrick only");
  } finally {
    globalThis.fetch = origFetch;
    pinLook(null);
  }
});

test("car yaw axis aligns with known street direction, wheels sit on real road/quay ground height, and StreetCarLayer frees materials on dispose", () => {
  const dirToCarYaw = (dx: number, dz: number): number => Math.atan2(-dx, dz);
  for (const [ux, uz] of [[1, 0], [0, 1], [-1, 0], [0.6, 0.8], [-0.8, 0.6]] as const) {
    const { fx, fz } = carAxes(dirToCarYaw(ux, uz));
    assert.ok(Math.hypot(fx - ux, fz - uz) < 1e-6, `car length axis (${fx.toFixed(3)},${fz.toFixed(3)}) aligns with street (${ux},${uz})`);
  }
  const roadMap = {
    city: "amsterdam", hasTerrain: false, cover: [], water: [], buildings: [], trees: [], furniture: [],
    ways: [{ kind: "street", width: 3, points: [[0, 0], [20, 0]] }],
  } as unknown as CityMap;
  assert.ok(Math.abs(streetCarGroundY(roadMap, 10, 0) - (WAY_Y + 0.007)) < 1e-5, "car on road sits at WAY_Y");
  assert.ok(Math.abs(streetCarGroundY(roadMap, 10, 12) - WALK_Y) < 1e-5, "car on quay sits at WALK_Y");

  // StreetCarLayer.dispose() frees all shared materials so city switching leaks zero materials.
  const layer = new StreetCarLayer({} as never);
  const internal = layer as unknown as { sharedMats: Map<string, { dispose: () => void }> };
  let disposed = 0;
  internal.sharedMats.set("paint:111:0", { dispose: () => { disposed++; } });
  internal.sharedMats.set("glass:0", { dispose: () => { disposed++; } });
  assert.equal(layer.sharedMaterialCount, 2);
  layer.dispose();
  assert.equal(layer.sharedMaterialCount, 0, "all shared materials released on dispose");
  assert.equal(disposed, 2, "each shared material had dispose() invoked");
});

test("Detailed look loads tiled street props, material flags, and real-world dimensions cleanly", async () => {
  pinLook("detailed");
  try {
    await preloadAmsterdamStreetAssets();
    assert.equal(hasAmsterdamStreetAssets(), true);
    const propKinds = STREET_ASSET_KINDS.filter((k) => !k.startsWith("car-") && !k.startsWith("van-"));
    for (const kind of propKinds) {
      const near = amsterdamStreetMesh(kind, "near", true);
      const mid = amsterdamStreetMesh(kind, "mid", true);
      const far = amsterdamStreetMesh(kind, "far", true);
      assert.ok(near && near.length >= 18, `${kind} near vertices`);
      assert.ok(mid && mid.length >= 18, `${kind} mid vertices`);
      assert.ok(far && far.length >= 18, `${kind} far vertices`);
      const sz = amsterdamStreetSize(kind);
      assert.ok(sz && sz[0] > 0 && sz[2] > 0, `${kind} real-world size`);
    }
    const lamp = amsterdamStreetMesh("street-lamp", "near", true)!;
    let lampGlow = 0;
    for (let i = 5; i < lamp.length; i += 6) if (lamp[i]! < 0 && lamp[i]! > -2.5) lampGlow++;
    assert.ok(lampGlow > 0, "street-lamp carries night glow vertices");

    const litBoat = amsterdamStreetMesh("houseboat-woonark", "near", true)!;
    const darkBoat = amsterdamStreetMesh("houseboat-woonark", "near", false)!;
    let litGlow = 0, darkGlow = 0, darkGlass = 0;
    for (let i = 5; i < litBoat.length; i += 6) if (litBoat[i]! < -2.5 && litBoat[i]! > -4.5) litGlow++;
    for (let i = 5; i < darkBoat.length; i += 6) {
      if (darkBoat[i]! < -2.5 && darkBoat[i]! > -4.5) darkGlow++;
      if (darkBoat[i]! < -6.5) darkGlass++;
    }
    assert.ok(litGlow > 0, "lit houseboat carries depth-lit warm night windows");
    assert.equal(darkGlow, 0, "unlit houseboat suppresses warm night glow");
    assert.ok(darkGlass > 0, "unlit houseboat keeps dark reflective window glass");

    // Verify drawAmsterdamStreetItems emits floating boats and dark parked PBR cars.
    const idxFile = JSON.parse(readFileSync(join(amsCityDir, "street.json"), "utf8")) as CityStreetIndexFile;
    provideStreetIndex("amsterdam", idxFile);
    const tileFile: CityStreetTileFile = {
      h: [[STREET_ASSET_KINDS.indexOf("houseboat-ship"), 1000, 2000, 1571, 1800, 420, 1]],
      b: [[STREET_ASSET_KINDS.indexOf("boat-sloop-classic"), 1500, 2000, 0]],
      c: [[STREET_ASSET_KINDS.indexOf("car-saloon-a"), 2000, 2000, 785]],
      k: [[STREET_ASSET_KINDS.indexOf("bike-omafiets"), 2200, 2000, 300]],
      f: [[STREET_ASSET_KINDS.indexOf("street-bollard"), 2400, 2000, 0]],
    };
    const decoded = provideStreetTile("amsterdam", 0, 0, tileFile);
    const sink = new BackdropSink(1024, "amsterdam");
    const fakeMap = { city: "amsterdam", hasTerrain: false, ways: [], cover: [], water: [], buildings: [], trees: [[25, -20]], furniture: [] } as unknown as CityMap;
    drawAmsterdamStreetItems(sink, fakeMap, decoded.houseboats, decoded.boats, decoded.cars, decoded.bikes, decoded.furniture, [0]);
    assert.equal(sink.props.length, 4);
    assert.equal(sink.cars.length, 1, "parked cars emit as shared PBR StreetCarPlacement");
    assert.equal(sink.cars[0]!.moving, false, "parked cars stay dark at night (moving=false)");
    assert.equal(sink.props[0]!.bob, true, "houseboat floats and bobs");
    assert.equal(sink.props[1]!.bob, true, "sloop floats and bobs");
  } finally {
    resetStreetTiles();
    pinLook(null);
  }
});

test("full-area Amsterdam street geometry audit: 0 cars over water, 0 cutting buildings, 0 on bridges, 0 hitting obstacles", () => {
  const map = cityMap("amsterdam");
  const indexRaw = readFileSync(join(amsCityDir, "street.json"), "utf8");
  assert.ok(indexRaw.length <= 45 * 1024, `street.json index (${Math.round(indexRaw.length / 1024)} KB) <= 45 KB`);
  const indexFile = JSON.parse(indexRaw) as CityStreetIndexFile;
  assert.equal(indexFile.version, 2, "tiled centimetre-quantized v2 street index");
  const index = decodeStreetIndex(indexFile);
  assert.ok(index.tiles.size >= 40, "Amsterdam street data split across detail tiles");

  const tileDir = join(amsCityDir, "street");
  const files = readdirSync(tileDir).filter((f) => f.endsWith(".json"));
  assert.equal(files.length, index.tiles.size, "every indexed tile file exists on disk");

  // Bucket buildings and obstacles for fast exact full-area verification across thousands of cars.
  const bldgCell = 16;
  const bldgBuckets = new Map<string, (typeof map.buildings)[number][]>();
  for (const b of map.buildings) {
    if (b.hidden || b.use === "houseboat") continue;
    const [l, r, n, f] = b.box;
    for (let ix = Math.floor(l / bldgCell); ix <= Math.floor(r / bldgCell); ix++)
      for (let iz = Math.floor(n / bldgCell); iz <= Math.floor(f / bldgCell); iz++) {
        const k = `${ix}_${iz}`; let list = bldgBuckets.get(k);
        if (!list) bldgBuckets.set(k, (list = []));
        list.push(b);
      }
  }
  const obsCell = 8;
  const obsBuckets = new Map<string, [number, number, number][]>();
  const addObs = (x: number, z: number, reqM: number): void => {
    const k = `${Math.floor(x / obsCell)}_${Math.floor(z / obsCell)}`;
    let list = obsBuckets.get(k);
    if (!list) obsBuckets.set(k, (list = []));
    list.push([x, z, reqM]);
  };
  for (const [tx, tz] of map.trees) addObs(tx, tz, TREE_TRUNK_RADIUS_M + OBSTACLE_CLEAR_M);
  for (const f of map.furniture) {
    if (f.kind === "lamp" || f.kind === "signals" || f.kind === "bollard") addObs(f.at[0], f.at[1], OBSTACLE_CLEAR_M);
  }

  const treeBuckets = new Map<string, [number, number][]>();
  for (const [tx, tz] of map.trees) {
    const k = `${Math.floor(tx / 4)}_${Math.floor(tz / 4)}`;
    let list = treeBuckets.get(k);
    if (!list) treeBuckets.set(k, (list = []));
    list.push([tx, tz]);
  }
  let totalHb = 0, totalBoats = 0, totalCars = 0, totalBikes = 0, totalFurn = 0;
  let waterFaults = 0, buildingFaults = 0, bridgeFaults = 0, obstacleFaults = 0;
  let overlapFaults = 0, dup40Faults = 0, hbDryFaults = 0, bikeTreeFaults = 0;
  const allBoats: { at: readonly [number, number] }[] = [];
  const allCars: { id: string; x: number; z: number; yaw: number; l: number; w: number }[] = [];
  const carBuckets = new Map<string, (typeof allCars)[number][]>();

  for (const slot of index.tiles) {
    const [col = 0, row = 0] = slot.split("_").map(Number);
    const tileFile = JSON.parse(readFileSync(join(tileDir, `${slot}.json`), "utf8")) as CityStreetTileFile;
    const tile = decodeStreetTile(tileFile, index.origin, index.tileSize, col, row, index.unit);
    totalHb += tile.houseboats.length;
    totalBoats += tile.boats.length;
    totalBikes += tile.bikes.length;
    totalFurn += tile.furniture.length;
    for (const h of tile.houseboats) if (!onWater(map, h.at[0], h.at[1])) hbDryFaults++;
    for (const b of tile.boats) allBoats.push(b);
    for (const bk of tile.bikes) {
      const ix = Math.floor(bk.at[0] / 4), iz = Math.floor(bk.at[1] / 4);
      let hitTree = false;
      for (let dx = -1; dx <= 1 && !hitTree; dx++) for (let dz = -1; dz <= 1 && !hitTree; dz++)
        for (const [tx, tz] of treeBuckets.get(`${ix + dx}_${iz + dz}`) ?? [])
          if (Math.hypot(bk.at[0] - tx, bk.at[1] - tz) * CITY_UNIT < 0.72) { hitTree = true; break; }
      if (hitTree) bikeTreeFaults++;
    }

    const placedInTile: StreetCarPlacement[] = [];
    for (const car of tile.cars) {
      totalCars++;
      const { id, paintHex } = resolveStreetCar(car.kind, car.at[0], car.at[1], placedInTile, CITY_UNIT);
      const spec = STREET_CAR_SPECS[id];
      placedInTile.push({ id, at: [car.at[0], 0.33, car.at[1]], yaw: car.yaw, paintHex, scale: 1 / CITY_UNIT, moving: false });
      const rec = { id, x: car.at[0], z: car.at[1], yaw: car.yaw, l: spec.lengthM, w: spec.widthM };
      allCars.push(rec);
      const ck = `${Math.floor(rec.x / 6)}_${Math.floor(rec.z / 6)}`;
      let cList = carBuckets.get(ck);
      if (!cList) carBuckets.set(ck, (cList = []));
      cList.push(rec);

      if (carHitsWater(map, car.at[0], car.at[1], car.yaw, spec.lengthM, spec.widthM, WATER_EDGE_MARGIN_M)) waterFaults++;
      if (carHitsBridge(map, car.at[0], car.at[1], car.yaw, spec.lengthM, spec.widthM, 0.25)) bridgeFaults++;

      const nearB: (typeof map.buildings)[number][] = [];
      const seenB = new Set<number>();
      const bx = Math.floor(car.at[0] / bldgCell), bz = Math.floor(car.at[1] / bldgCell);
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        for (const b of bldgBuckets.get(`${bx + dx}_${bz + dz}`) ?? []) if (!seenB.has(b.index)) { seenB.add(b.index); nearB.push(b); }
      }
      if (carHitsBuilding(nearB, car.at[0], car.at[1], car.yaw, spec.lengthM, spec.widthM, BUILDING_CLEAR_M)) buildingFaults++;

      let hitObs = false;
      const ox = Math.floor(car.at[0] / obsCell), oz = Math.floor(car.at[1] / obsCell);
      for (let dx = -1; dx <= 1 && !hitObs; dx++) for (let dz = -1; dz <= 1 && !hitObs; dz++) {
        for (const [px, pz, reqM] of obsBuckets.get(`${ox + dx}_${oz + dz}`) ?? []) {
          if (carPointClearanceM(car.at[0], car.at[1], car.yaw, spec.lengthM, spec.widthM, px, pz, CITY_UNIT) < reqM) {
            hitObs = true;
            break;
          }
        }
      }
      if (hitObs) obstacleFaults++;
    }
  }
  // Global cross-tile car-car overlap and >= 40 m same-type spacing audit.
  const idBuckets = new Map<string, (typeof allCars)[number][]>();
  for (const c of allCars) {
    const ix = Math.floor(c.x / 6), iz = Math.floor(c.z / 6);
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++)
      for (const o of carBuckets.get(`${ix + dx}_${iz + dz}`) ?? [])
        if (o !== c && o.x >= c.x && carOverlapsCar(c.x, c.z, c.yaw, c.l, c.w, o.x, o.z, o.yaw, o.l, o.w, 0.05, CITY_UNIT)) overlapFaults++;
    let same = idBuckets.get(c.id);
    if (!same) idBuckets.set(c.id, (same = []));
    for (const o of same) if (Math.hypot(c.x - o.x, c.z - o.z) * CITY_UNIT < 40) dup40Faults++;
    same.push(c);
  }

  assert.ok(totalHb >= 650, `BAG houseboats (${totalHb}) >= 650`);
  assert.ok(totalBoats >= 2000, `moored boats (${totalBoats}) >= 2000`);
  assert.ok(totalCars >= 2500, `clean parked cars (${totalCars}) >= 2500`);
  assert.ok(totalBikes >= 12000, `bridge & quay bikes (${totalBikes}) >= 12000`);
  assert.ok(totalFurn >= 5000, `BGT furniture (${totalFurn}) >= 5000`);
  assert.equal(waterFaults, 0, `0 cars overhanging water (all 4 wheels >= 0.25 m from quay edge), got ${waterFaults}`);
  assert.equal(buildingFaults, 0, `0 cars cutting or within 0.30 m of building outlines, got ${buildingFaults}`);
  assert.equal(bridgeFaults, 0, `0 parked cars on bridge decks, got ${bridgeFaults}`);
  assert.equal(obstacleFaults, 0, `0 cars within 0.30 m of trees, lamps, posts, or bollards, got ${obstacleFaults}`);
  assert.equal(overlapFaults, 0, `0 overlapping parked cars, got ${overlapFaults}`);
  assert.equal(dup40Faults, 0, `0 same-model car pairs within 40 m across all tiles, got ${dup40Faults}`);
  assert.equal(hbDryFaults, 0, `0 BAG houseboats outside map.water, got ${hbDryFaults}`);
  assert.equal(bikeTreeFaults, 0, `0 bikes inside tree trunks, got ${bikeTreeFaults}`);

  const fleet = canalFleet(map);
  let overlaps = 0;
  for (const route of fleet.routes) {
    const clear = route.hull.beam * 0.5;
    for (let s = 0; s < route.total; s += 2.0) {
      const p = poseAt(route, s);
      for (const b of allBoats) {
        if (Math.abs(b.at[0] - p.at[0]) < clear && Math.abs(b.at[1] - p.at[1]) < clear &&
          Math.hypot(b.at[0] - p.at[0], b.at[1] - p.at[1]) < clear) overlaps++;
      }
    }
  }
  assert.equal(overlaps, 0, "moored canal boats stay clear of moving canal boat routes");
});

test("all 10 shared street cars stay under 400 KB near, <= 5 MB total, and spread without duplicates within 40 m", async () => {
  pinLook("detailed");
  try {
    await preloadAmsterdamStreetAssets();
    assert.equal(STREET_CAR_IDS.length, 10, "10 shared European street vehicle models");
    const carsDir = fileURLToPath(new URL("../../../shared/three/street-cars/", import.meta.url));
    const neutralNodeRe = /^(car_mesh(\.\d+)?|street_car|root|Scene)?$/;
    let totalBytes = 0;
    for (const id of STREET_CAR_IDS) {
      const nearBytes = statSync(`${carsDir}${id}-near.glb`).size;
      const midBytes = statSync(`${carsDir}${id}-mid.glb`).size;
      const farBytes = statSync(`${carsDir}${id}-far.glb`).size;
      assert.ok(nearBytes <= 400 * 1024, `${id}-near.glb (${Math.round(nearBytes / 1024)} KB) <= 400 KB`);
      assert.ok(midBytes < nearBytes && farBytes < midBytes, `${id} LOD sizes shrink strictly`);
      for (const lod of ["near", "mid", "far"] as const) {
        const buf = readFileSync(`${carsDir}${id}-${lod}.glb`);
        const doc = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString("utf8")) as {
          nodes?: { name?: string }[]; meshes?: { name?: string }[];
        };
        for (const n of [...(doc.nodes ?? []), ...(doc.meshes ?? [])]) {
          assert.ok(neutralNodeRe.test(n.name ?? ""), `${id}-${lod}.glb uses neutral node/mesh name, got "${n.name}"`);
        }
      }
      totalBytes += nearBytes + midBytes + farBytes;
    }
    assert.ok(totalBytes <= 5 * 1024 * 1024, `total 10-car fleet ${(totalBytes / 1024 / 1024).toFixed(2)} MB <= 5 MB`);

    const sink = new BackdropSink(1024, "amsterdam");
    const fakeMap = { city: "amsterdam", hasTerrain: false, ways: [], cover: [], water: [], buildings: [], trees: [[10, 10]], furniture: [] } as unknown as CityMap;
    const rowCars = [0, 2.5, 5.0, 7.5, 10.0, 12.5, 15.0].map((d) => ({ kind: "car-city-a" as const, at: [10, 10 + d] as [number, number], yaw: 0 }));
    drawAmsterdamStreetItems(sink, fakeMap, [], [], rowCars, [], [{ kind: "street-bollard", at: [10, 10], yaw: 0 }], [0]);
    assert.ok(sink.cars.length >= 6, "emits full parked row");
    for (let i = 0; i < sink.cars.length; i++) {
      const a = sink.cars[i]!;
      assert.equal(a.moving, false, "parked car lamps remain off");
      const treeGapM = carBodyClearanceM(a.at[0], a.at[2], a.yaw, a.id, 10, 10, CITY_UNIT) - 0.34;
      assert.ok(treeGapM >= 0.40, `tree trunk gap ${treeGapM.toFixed(2)} m >= 0.40 m`);
      for (let j = i + 1; j < sink.cars.length; j++) {
        const b = sink.cars[j]!;
        const distM = Math.hypot(a.at[0] - b.at[0], a.at[2] - b.at[2]) * CITY_UNIT;
        if (distM < 40) assert.notEqual(a.id, b.id, `no duplicate ${a.id} within ${distM.toFixed(1)} m (< 40 m)`);
      }
    }
    for (const p of sink.props) {
      for (const car of sink.cars) {
        const gapM = carBodyClearanceM(car.at[0], car.at[2], car.yaw, car.id, p.at[0], p.at[2], CITY_UNIT);
        assert.ok(gapM >= 0.40, `prop clearance ${gapM.toFixed(2)} m >= 0.40 m`);
      }
    }
  } finally {
    pinLook(null);
  }
});
