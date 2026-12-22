import assert from "node:assert/strict";
import { statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import {
  amsterdamStreetMesh, amsterdamStreetSize, carBodyClearanceM, hasAmsterdamStreetAssets,
  preloadAmsterdamStreetAssets, STREET_CAR_IDS,
} from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { STREET_ASSET_KINDS, decodeStreet, type CityStreetFile } from "../layout/city-map-street.ts";
import { canalFleet } from "../layout/city-canal-boats.ts";
import { poseAt } from "../layout/city-canal-routes.ts";
import { cityMap, type CityMap } from "../layout/city-map-data.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { drawAmsterdamStreetItems } from "./city-street-props.ts";

test("amsterdam street asset packs load all 31 street kinds with near/mid/far LODs and material flags", async () => {
  await preloadAmsterdamStreetAssets();
  assert.equal(hasAmsterdamStreetAssets(), true);
  for (const kind of STREET_ASSET_KINDS) {
    const near = amsterdamStreetMesh(kind, "near", true);
    const mid = amsterdamStreetMesh(kind, "mid", true);
    const far = amsterdamStreetMesh(kind, "far", true);
    assert.ok(near && near.length >= 18, `${kind} near vertices`);
    assert.ok(mid && mid.length >= 18, `${kind} mid vertices`);
    assert.ok(far && far.length >= 18, `${kind} far vertices`);
    const sz = amsterdamStreetSize(kind);
    assert.ok(sz && sz[0] > 0 && sz[2] > 0, `${kind} real-world size`);
  }
  // Lamp emits lampFlag=1 (-2..0); lit houseboat emits recessed warm room lampFlag=2 (-4.5..-2.5);
  // unlit houseboat emits dark sky-reflecting glass lampFlag=5 (<-6.5), zero warm glow.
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

  // Cars carry clearcoat paint (lampFlag=4: -6.5..-4.5) and reflective glass (lampFlag=5: <-6.5).
  const car = amsterdamStreetMesh("car-saloon-c", "near", true)!;
  let clearcoat = 0, carGlass = 0;
  for (let i = 5; i < car.length; i += 6) {
    if (car[i]! < -4.5 && car[i]! > -6.5) clearcoat++;
    if (car[i]! < -6.5) carGlass++;
  }
  assert.ok(clearcoat > 0, "car carries sky-mirror clearcoat paint");
  assert.ok(carGlass > 0, "car carries dark reflective glass");
});

test("decodeStreet and drawAmsterdamStreetItems emit floating boats and rigid street vehicles", async () => {
  await preloadAmsterdamStreetAssets();
  const file: CityStreetFile = {
    version: 1, unit: 2.4, quant: 100, sources: ["test"],
    houseboats: [[STREET_ASSET_KINDS.indexOf("houseboat-ship"), 1000, -2000, 1571, 1800, 420, 1]],
    boats: [[STREET_ASSET_KINDS.indexOf("boat-sloop-classic"), 1500, -2000, 0]],
    cars: [[STREET_ASSET_KINDS.indexOf("car-saloon-a"), 2000, -2000, 785]],
    bikes: [[STREET_ASSET_KINDS.indexOf("bike-omafiets"), 2200, -2000, 300]],
    furniture: [[STREET_ASSET_KINDS.indexOf("street-bollard"), 2400, -2000, 0]],
  };
  const decoded = decodeStreet(file);
  assert.equal(decoded.houseboats[0]!.lengthM, 18);
  assert.equal(decoded.houseboats[0]!.lit, true);

  const sink = new BackdropSink(1024, "amsterdam");
  const fakeMap = { city: "amsterdam", hasTerrain: false, ways: [], cover: [], trees: [[25, -20]], furniture: [] } as unknown as CityMap;
  drawAmsterdamStreetItems(sink, fakeMap, decoded.houseboats, decoded.boats, decoded.cars, decoded.bikes, decoded.furniture, [0]);
  assert.equal(sink.props.length, 4);
  assert.equal(sink.cars.length, 1, "parked cars emit as shared PBR StreetCarPlacement");
  assert.equal(sink.cars[0]!.moving, false, "parked cars stay dark at night (moving=false)");
  assert.equal(sink.props[0]!.bob, true, "houseboat floats and bobs");
  assert.ok((sink.props[0]!.lengthScale ?? 0) > 0.5, "houseboat fits length independently of cabin height");
  assert.equal(sink.props[1]!.bob, true, "sloop floats and bobs");
  assert.ok(sink.cars[0]!.paintHex > 0, "parked car resolves realistic paint colour");
  assert.ok(sink.props[0]!.mid, "emits middle LOD");
  assert.ok(sink.floats > 0, "draws tree pit around street tree");

  // Guard real-world dimensions of previously tricky models.
  assert.ok(amsterdamStreetSize("boat-sloop-open")![0] >= 5.0, "open sloop keeps full 5.4 m hull");
  assert.ok(amsterdamStreetSize("car-suv-a")![0] >= 4.2, "SUV keeps full 4.4 m body");
  assert.ok(amsterdamStreetSize("street-bollard")![2] >= 0.7 && amsterdamStreetSize("street-bollard")![2] <= 1.0, "bollard height");
});

test("baked Amsterdam street.json loads real placements and keeps moored boats clear of moving canal routes", () => {
  const map = cityMap("amsterdam");
  const st = map.street;
  assert.ok(st, "Amsterdam map decodes street.json");
  assert.ok(st.houseboats.length >= 900, "BAG houseboats");
  assert.ok(st.boats.length >= 2000, "moored canal boats");
  assert.ok(st.cars.length >= 6000, "BGT parked cars");
  assert.ok(st.bikes.length >= 12000, "bridge & quay bikes");
  assert.ok(st.furniture.length >= 5000, "BGT street lamps");

  const fleet = canalFleet(map);
  let overlaps = 0;
  for (const route of fleet.routes) {
    const clear = route.hull.beam * 0.5;
    for (let s = 0; s < route.total; s += 2.0) {
      const p = poseAt(route, s);
      for (const b of st.boats) {
        if (Math.abs(b.at[0] - p.at[0]) < clear && Math.abs(b.at[1] - p.at[1]) < clear &&
          Math.hypot(b.at[0] - p.at[0], b.at[1] - p.at[1]) < clear) overlaps++;
      }
    }
  }
  assert.equal(overlaps, 0, "moored canal boats stay clear of moving canal boat routes");
});

test("all 10 shared street cars stay under 400 KB near and keep >= 0.40 m clearance from trees and bollards", async () => {
  await preloadAmsterdamStreetAssets();
  assert.equal(STREET_CAR_IDS.length, 10, "10 shared European street vehicle models");
  const carsDir = fileURLToPath(new URL("../../../shared/three/street-cars/", import.meta.url));
  for (const id of STREET_CAR_IDS) {
    const nearBytes = statSync(`${carsDir}${id}-near.glb`).size;
    const midBytes = statSync(`${carsDir}${id}-mid.glb`).size;
    const farBytes = statSync(`${carsDir}${id}-far.glb`).size;
    assert.ok(nearBytes <= 400 * 1024, `${id}-near.glb (${Math.round(nearBytes / 1024)} KB) <= 400 KB`);
    assert.ok(midBytes < nearBytes && farBytes < midBytes, `${id} LOD sizes shrink strictly`);
  }

  // Verify bollard within 0.40 m of a car body is suppressed, cars clear trees >= 0.40 m, and no equal car repeats within 40 m.
  const sink = new BackdropSink(1024, "amsterdam");
  const fakeMap = { city: "amsterdam", hasTerrain: false, ways: [], cover: [], trees: [[10, 10]], furniture: [] } as unknown as CityMap;
  const rowCars = [0, 2.5, 5.0, 7.5, 10.0, 12.5, 15.0].map((d) => ({ kind: "car-city-a" as const, at: [10, 10 + d] as [number, number], yaw: 0 }));
  drawAmsterdamStreetItems(
    sink,
    fakeMap,
    [],
    [],
    rowCars,
    [],
    [{ kind: "street-bollard", at: [10, 10], yaw: 0 }],
    [0],
  );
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
  // Verify total size of all 10 shared car GLBs stays strictly <= 5 MB.
  let totalBytes = 0;
  for (const id of STREET_CAR_IDS) {
    for (const lod of ["near", "mid", "far"]) totalBytes += statSync(`${carsDir}${id}-${lod}.glb`).size;
  }
  assert.ok(totalBytes <= 5 * 1024 * 1024, `total 10-car fleet ${(totalBytes / 1024 / 1024).toFixed(2)} MB <= 5 MB`);
});
