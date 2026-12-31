// The stop furniture of a whole city and the people who wait there stand beside its buses and trams, never in their way.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, test } from "vitest";
import { CITY_UNIT, validateSociety, type Society } from "@noopolis/model";
import { citySolids, VEHICLE_SIZES } from "../../../shared/layout/index.ts";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { amsterdamSociety, berlinSociety, florenceSociety, parisSociety } from "../../../../simulation/cities/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import { cityMap, type CityMap } from "./city-map-data.ts";
import { WAY_TUNNEL } from "./city-map-format.ts";
import { cityMapLayout } from "./city-map-layout.ts";
import { RESIDENT_SCALE, WALK_Y } from "./city-map-levels.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { decodeStreetTile, type CityStreetIndexFile, type CityStreetTileFile } from "./city-map-street.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { wayHalfWidth } from "./city-map-way-width.ts";
import {
  STOP_BARRIER_CLEARANCE, STOP_CROSSING_CLEARANCE, STOP_CYCLEWAY_CLEARANCE, STOP_DOOR_CLEARANCE, SEEN_UNDER,
  STOP_MAX_BOARDING_REACH, STOP_TREE_CLEARANCE, stopClearanceIndex,
} from "./city-stop-clearance.ts";
import {
  cityParkedCarObstacles, recordedPosesUseOldStops, resolveRealTransitStops, stopSolverFingerprint,
  type RealTransitPlacement,
} from "./city-stop-real.ts";
import { inTheWay, unpackVehicles, STOP_VEHICLE_CLEARANCE, type PassingVehicle } from "./city-stop-vehicle.ts";
import { vehiclesPassingStops } from "./city-stop-ways.ts";
import { resolveCityTransit } from "./city-transit-hubs.ts";
import { boxOverlap } from "./street-box-overlap.ts";
import { furnishPlacedStop } from "./street-transit-furniture.ts";
import type { Point2 } from "./street-path-types.ts";

/** The stops where a bus or a tram drives through the shelter, the sign or the waiting person. */
function drivenThrough(placement: RealTransitPlacement, vehicles: readonly PassingVehicle[]): string[] {
  return placement.stops.filter(({ mode, placement: { box, walkAt } }) => {
    if (mode !== "bus" && mode !== "tram") return false;
    const [x, z] = box.center, [fx, fz] = box.facing, points = [walkAt, box.center];
    for (const u of [-1, -.5, 0, .5, 1]) for (const v of [box.frontV, -box.backV])
      points.push([x + fx * v + fz * box.halfU * u, z + fz * v - fx * box.halfU * u]);
    return vehicles.some((vehicle) => points.some(([px, pz]) => inTheWay(vehicle, px, pz, -STOP_VEHICLE_CLEARANCE)));
  }).map(({ key }) => key);
}

const cloneMap = (orig: CityMap, patch: Partial<CityMap>): CityMap =>
  Object.assign(Object.create(Object.getPrototypeOf(orig) as object), orig, patch) as CityMap;

const CITIES: readonly [string, () => Society, number][] = [["florence", florenceSociety, 10], ["amsterdam", amsterdamSociety, 3], ["berlin", berlinSociety, 3], ["paris", parisSociety, 1]];
const BAKED_CITIES = ["amsterdam", "amsterdam-ndsm", "berlin", "berlin-zehlendorf", "buenos-aires-almagro", "florence", "new-york", "paris", "tokyo"] as const;

describe("stops beside the buses and trams", () => {
  for (const [city, make, before] of CITIES) test(`${city}: no bus or tram drives through a shelter, a sign or a waiting person`, () => {
    const map = cityMap(city), network = resolveCityTransit(make());
    assert.ok(network);
    const vehicles = [...unpackVehicles(vehiclesPassingStops(map, network, RESIDENT_SCALE))];
    const now = resolveRealTransitStops(map, network, RESIDENT_SCALE), old = resolveRealTransitStops(map, network, RESIDENT_SCALE, true);
    assert.deepEqual(drivenThrough(now, vehicles), []);
    assert.equal(now.stops.length, old.stops.length, "every stop still has its place");
    for (const { key, placement: { center, ride } } of now.stops)
      assert.ok(Math.hypot(center[0] - ride[0], center[1] - ride[1]) <= STOP_MAX_BOARDING_REACH, `${key} is near its stop`);
    assert.ok(drivenThrough(old, vehicles).length >= before, `${city}: ${drivenThrough(old, vehicles).join(", ")}`);
  });

  test("paris: a bus whose heading still trails in the bend at Rue du Bac keeps clear of the stop pole", () => {
    const map = cityMap("paris"), network = resolveCityTransit(parisSociety());
    assert.ok(network);
    const h = -3.0687658796793, { length, width } = VEHICLE_SIZES.bus;
    const bus: PassingVehicle = {
      x: -1627.7608627760812 / CITY_UNIT, z: -252.35999999998867 / CITY_UNIT, c: Math.cos(h), s: Math.sin(h),
      long: length / 2 / CITY_UNIT, wide: width / 2 / CITY_UNIT,
    };
    assert.deepEqual(drivenThrough(resolveRealTransitStops(map, network, RESIDENT_SCALE, false, true), [bus]), []);
  });

  test("florence: where the buses fill the street the sign hangs on a house wall at the stop, clear of the buses", () => {
    const map = cityMap("florence"), network = resolveCityTransit(florenceSociety());
    assert.ok(network);
    const hung = resolveRealTransitStops(map, network, RESIDENT_SCALE).stops.filter(({ placement }) => placement.form === "wall");
    assert.deepEqual(hung.map(({ hubId }) => hubId).sort(), ["hub-agnolo", "hub-malborghetto", "hub-olio-duomo", "hub-oriuolo-duomo", "hub-pucci-duomo"]);
    const vehicles = [...unpackVehicles(vehiclesPassingStops(map, network, RESIDENT_SCALE))], index = stopClearanceIndex(map);
    for (const { hubId, placement: { center: [x, z], facing: [fx, fz], ride, walkAt, box } } of hung) {
      const far = Math.hypot(ride[0] - x, ride[1] - z);
      // At the stop, not down the street, but for two whose people find room only further on: there it hangs beside them.
      assert.ok(far < (hubId === "hub-pucci-duomo" ? 5.7 : hubId === "hub-olio-duomo" ? 3 : 1.7), `${hubId} ${(far * CITY_UNIT).toFixed(1)} m`);
      assert.ok(index.inGroundBuilding(x - fx * .05, z - fz * .05) && !index.inGroundBuilding(x + fx * .05, z + fz * .05), "flat on the wall, facing the street");
      assert.ok(!vehicles.some((vehicle) => inTheWay(vehicle, x + fx * box.frontV, z + fz * box.frontV, .05 - STOP_VEHICLE_CLEARANCE)), "a hand clear of the buses");
      assert.ok(!vehicles.some((vehicle) => inTheWay(vehicle, walkAt[0], walkAt[1], -.05)), "its people stand where there is room");
      const mesh = citySolids();
      furnishPlacedStop(mesh, [x, z], [fx, fz], [walkAt[0], WALK_Y, walkAt[1]], [ride[0], WALK_Y, ride[1]], "bus", "wall", RESIDENT_SCALE, "@stop/hung");
      const lowest = Math.min(...mesh.faces.flatMap(({ points }) => points.map((point) => point[1] ?? 0)));
      assert.ok((lowest - WALK_Y) * CITY_UNIT > 2.35, `2.4 m up, over the heads (${((lowest - WALK_Y) * CITY_UNIT).toFixed(2)} m)`);
    }
  });

  for (const city of BAKED_CITIES) test(`${city}: people wait within 4 m of their sign, on its side of the way`, () => {
    const map = cityMap(city), network = resolveCityTransit(registryDocument("society/" + city));
    assert.ok(network);
    const vehicles = [...unpackVehicles(vehiclesPassingStops(map, network, RESIDENT_SCALE))], index = stopClearanceIndex(map);
    const onRoad = (x: number, z: number): boolean => { const road = index.nearestRoad(x, z); return !!road && road.dist < road.half; };
    const apart = resolveRealTransitStops(map, network, RESIDENT_SCALE).stops.flatMap(({ key, placement: { center: [x, z], walkAt: [px, pz] } }) => {
      const far = Math.hypot(px - x, pz - z) * CITY_UNIT;
      const across = Array.from({ length: 49 }, (_, i): Point2 => [x + (px - x) * (i + 1) / 50, z + (pz - z) * (i + 1) / 50])
        .some((at) => onRoad(...at) || vehicles.some((v) => inTheWay(v, ...at, -STOP_VEHICLE_CLEARANCE)));
      return far > 4 || across ? [`${key} ${far.toFixed(1)} m${across ? ", across the way" : ""}`] : [];
    });
    assert.deepEqual(apart, []);
  });

  for (const [city, make] of CITIES) test(`${city}: nobody waits behind a house, as in a closed courtyard, out of sight of the stop`, () => {
    const map = cityMap(city), network = resolveCityTransit(make()), index = stopClearanceIndex(map);
    assert.ok(network);
    const hidden = resolveRealTransitStops(map, network, RESIDENT_SCALE).stops.filter(({ mode }) => mode === "bus" || mode === "tram").flatMap(({ key, placement: { ride, walkAt } }) => {
      const far = Math.hypot(ride[0] - walkAt[0], ride[1] - walkAt[1]), steps = Math.max(1, Math.ceil(far / .1));
      let inside = 0;
      for (let i = 1; i < steps; i++) if (index.inGroundBuilding(walkAt[0] + (ride[0] - walkAt[0]) * i / steps, walkAt[1] + (ride[1] - walkAt[1]) * i / steps, SEEN_UNDER)) inside++;
      // The corner of a house may stand between them.
      return inside * far / steps * CITY_UNIT > 2.7 ? [`${key} ${(inside * far / steps * CITY_UNIT).toFixed(1)} m of houses`] : [];
    });
    assert.deepEqual(hidden, []);
  });

  test("berlin: the surveyed streets were baked with the stops as they stand now", () => {
    const survey = JSON.parse(readFileSync(new URL("../../../../../../registry/cities/berlin/street.json", import.meta.url), "utf8")) as { stops: string[] };
    const now = new Set(resolveRealTransitStops(cityMap("berlin"), resolveCityTransit(berlinSociety())!, RESIDENT_SCALE).stops.map(({ key }) => key));
    assert.ok(survey.stops.length > 60);
    assert.deepEqual(survey.stops.filter((key) => !now.has(key)), [], "a stop drawn twice: bake the survey again (city-map-bake-survey.ts)");
  });

  test("baked stop placements reproduce fresh solving identically for every real-transit city", () => {
    for (const city of BAKED_CITIES) {
      const map = cityMap(city), network = resolveCityTransit(registryDocument("society/" + city));
      assert.ok(network?.placedStops, `${city} has baked placedStops in transit.json`);
      const baked = resolveRealTransitStops(map, network, RESIDENT_SCALE);
      const fresh = resolveRealTransitStops(map, network, RESIDENT_SCALE, false, true);
      assert.deepEqual(baked.stops, JSON.parse(JSON.stringify(fresh.stops)), `${city}: baked stops match fresh solving`);
      assert.deepEqual(baked.stopPoses, fresh.stopPoses, `${city}: baked stopPoses match fresh solving`);
      assert.deepEqual(baked.stationEntrances, fresh.stationEntrances, `${city}: baked stationEntrances match fresh solving`);
    }
  });

  test("baked stop fingerprint invalidates and re-solves identically when any solver input mutates", () => {
    const map = cityMap("florence"), net = resolveCityTransit(florenceSociety())!;
    const parked = cityParkedCarObstacles("florence");
    const baseFp = stopSolverFingerprint(map, net, RESIDENT_SCALE, parked);
    const target = resolveRealTransitStops(map, net, RESIDENT_SCALE).stops.find((s) => s.mode === "bus" && s.placement.form !== "wall")!;
    const [sx, sz] = target.placement.center;

    const verify = (label: string, m: CityMap, n = net, doors: readonly Point2[] = [], extraCars: readonly number[] = []): void => {
      const nextFp = stopSolverFingerprint(m, n, RESIDENT_SCALE, [...parked, ...extraCars], doors);
      assert.notEqual(nextFp, baseFp, `${label}: fingerprint must change`);
      const auto = resolveRealTransitStops(m, n, RESIDENT_SCALE, false, false, doors, extraCars);
      const fresh = resolveRealTransitStops(m, n, RESIDENT_SCALE, false, true, doors, extraCars);
      assert.deepEqual(auto.stops, fresh.stops, `${label}: fallback matches fresh solve`);
    };

    // 1. Moved road vertex (same ways.length).
    const roadWays = map.ways.map((w) => ({ ...w, points: w.points.map((p): Point2 => [p[0], p[1]]) }));
    const wi = roadWays.findIndex((w) => w.kind === "main" && w.points.length >= 2);
    roadWays[wi]!.points[0] = [sx, sz];
    verify("road-vertex", cloneMap(map, { ways: roadWays }));

    // 2. Moved cycleway vertex.
    const cycWays = map.ways.map((w) => ({ ...w, points: w.points.map((p): Point2 => [p[0], p[1]]) }));
    const ci = cycWays.findIndex((w) => w.kind === "cycleway" && w.points.length >= 2);
    cycWays[ci]!.points[0] = [cycWays[ci]!.points[0]![0] + 0.5, cycWays[ci]!.points[0]![1]];
    verify("cycleway-vertex", cloneMap(map, { ways: cycWays }));

    // 3. Moved rail vertex.
    const rails = map.rails.map((r) => ({ ...r, points: r.points.map((p): Point2 => [p[0], p[1]]) }));
    const ri = rails.findIndex((r) => r.kind === "tram" && r.points.length >= 2);
    rails[ri]!.points[0] = [rails[ri]!.points[0]![0] + 0.5, rails[ri]!.points[0]![1]];
    verify("rail-vertex", cloneMap(map, { rails }));

    // 4. Moved barrier/guardrail vertex.
    const barriers = map.barriers.map((b) => ({ ...b, points: b.points.map((p): Point2 => [p[0], p[1]]) }));
    const bi = barriers.findIndex((b) => b.kind !== "kerb" && b.points.length >= 2);
    barriers[bi]!.points[0] = [sx, sz];
    verify("barrier-vertex", cloneMap(map, { barriers }));

    // 5. Moved tree coordinate.
    const trees: Point2[] = map.trees.map((t): Point2 => [t[0], t[1]]);
    trees[0] = [sx, sz];
    verify("tree", cloneMap(map, { trees }));

    // 6. Moved crossing coordinate.
    const furniture = map.furniture.map((f) => ({ ...f, at: [f.at[0], f.at[1]] as Point2 }));
    const fi = furniture.findIndex((f) => f.kind === "crossing");
    furniture[fi]!.at = [sx, sz];
    verify("crossing", cloneMap(map, { furniture }));

    // 7. Moved transit stop coordinate.
    const mutNet = { ...net, lines: net.lines.map((l) => ({ ...l, stops: l.stops.map((s) => ({ ...s, at: [s.at[0], s.at[1]] as [number, number] })) })) };
    mutNet.lines[0]!.stops[0]!.at = [mutNet.lines[0]!.stops[0]!.at[0] + 0.3, mutNet.lines[0]!.stops[0]!.at[1]];
    verify("transit-stop", map, mutNet);

    // 8. Added building door on a stop.
    verify("door", map, net, [[sx, sz]]);

    // 9. Added parked car on a stop.
    verify("parked-car", map, net, [], [sx, sz, 0, 0.9, 0.4]);

    // 10. Changed bus width in VEHICLE_SIZES.
    const busSize = VEHICLE_SIZES.bus as { width: number };
    const origWidth = busSize.width;
    try {
      busSize.width = origWidth + 1.0;
      verify("bus-width", cloneMap(map, {}));
    } finally {
      busSize.width = origWidth;
    }
  });

  test("an old recording saved on main uses one matching old stop list for signs, shelters, people and buses", () => {
    const project = validateSociety(florenceSociety());
    const legacy = prepareSession(project, false, undefined, true);
    const current = prepareSession(project, false, undefined, false);
    const map = cityMap("florence"), net = resolveCityTransit(project)!;
    assert.equal(recordedPosesUseOldStops(map, net, RESIDENT_SCALE, legacy.input?.settings.transitStopPoses), true);
    assert.equal(recordedPosesUseOldStops(map, net, RESIDENT_SCALE, current.input?.settings.transitStopPoses), false);

    const oldScene = cityMapScene(project, true, false, undefined, true, true);
    const oldStops = resolveRealTransitStops(map, net, RESIDENT_SCALE, true);
    for (const st of oldStops.stops) {
      const drawn = oldScene.transit?.stations.get(st.key);
      assert.ok(drawn, `old scene draws ${st.key}`);
      assert.ok(Math.hypot(drawn.walk[0] - st.placement.walkAt[0], drawn.walk[2] - st.placement.walkAt[1]) < 1e-4, `${st.key} walk matches`);
    }
    for (const [serviceId, poses] of Object.entries(legacy.input?.settings.transitStopPoses ?? {})) {
      const drawnLine = oldScene.transit?.stopPoses?.get(serviceId);
      assert.ok(drawnLine, `old scene has ${serviceId}`);
      for (const [stopId, pose] of Object.entries(poses)) {
        const drawnPose = drawnLine.get(stopId);
        assert.ok(drawnPose, `old scene has ${serviceId}/${stopId}`);
        assert.ok(Math.hypot(drawnPose[0] - pose[0]!, drawnPose[2] - pose[2]!) < 1e-3, `${serviceId}/${stopId} matches old recording`);
      }
    }
  });

  test("an old recording of Berlin keeps the station stairs where main drew them", () => {
    const map = cityMap("berlin"), net = resolveCityTransit(berlinSociety())!;
    const { stationEntrances } = resolveRealTransitStops(map, net, RESIDENT_SCALE, true);
    assert.deepEqual(stationEntrances.get("alexanderplatz-ent-h"), [391.3, -86.5]);
    assert.notDeepEqual(resolveRealTransitStops(map, net, RESIDENT_SCALE).stationEntrances.get("alexanderplatz-ent-h"), [391.3, -86.5]);
  });

  test("amsterdam: a tram that turns on the spot at Haarlemmerplein keeps clear of the stop at every angle", () => {
    const map = cityMap("amsterdam"), network = resolveCityTransit(amsterdamSociety());
    assert.ok(network);
    const long = VEHICLE_SIZES.tram.length / 2 / CITY_UNIT, wide = VEHICLE_SIZES.tram.width / 2 / CITY_UNIT;
    const turning = Array.from({ length: 180 }, (_, i): PassingVehicle => ({ x: -263.4, z: -554.206, c: Math.cos(i * Math.PI / 180), s: Math.sin(i * Math.PI / 180), long, wide }));
    assert.deepEqual(drivenThrough(resolveRealTransitStops(map, network, RESIDENT_SCALE, false, true), turning), []);
  });

  test("all 543 stops across all 9 real-transit cities stay clear of cycle lanes, crossings, doors, trees, rails, guardrails and parked cars", () => {
    let total = 0;
    const violations: string[] = [];
    for (const cid of BAKED_CITIES) {
      const doc = registryDocument("society/" + cid);
      const map = cityMap(cid), net = resolveCityTransit(doc)!;
      const placed = resolveRealTransitStops(map, net, RESIDENT_SCALE);
      total += placed.stops.length;
      const layout = cityMapLayout(doc);
      const doors: Point2[] = layout.placed.map((p) => [p.entrance[0], p.entrance[2]]);
      const cycWays = map.ways.filter((w) => w.kind === "cycleway" && w.points.length >= 2);
      const bars = map.barriers.filter((b) => b.kind !== "kerb" && b.points.length >= 2);
      const rails = map.rails.filter((r) => !(r.flags & WAY_TUNNEL) && (r.kind === "tram" || r.kind === "rail") && r.points.length >= 2);
      const crossings = map.furniture.filter((f) => f.kind === "crossing" || f.kind === "signals").map((f) => f.at);
      const parked = [...unpackVehicles(cityParkedCarObstacles(cid))];
      const stDir = new URL(`../../../../../../registry/cities/${cid}/street/`, import.meta.url);
      if (existsSync(stDir)) {
        const idx = JSON.parse(readFileSync(new URL(`../../../../../../registry/cities/${cid}/street.json`, import.meta.url), "utf8")) as CityStreetIndexFile;
        for (const fn of readdirSync(stDir)) {
          if (!fn.endsWith(".json")) continue;
          const [col = 0, row = 0] = fn.replace(".json", "").split("_").map(Number);
          const dec = decodeStreetTile(JSON.parse(readFileSync(new URL(fn, stDir), "utf8")) as CityStreetTileFile, idx.origin, idx.tileSize, col, row, idx.unit);
          for (const c of dec.cars) parked.push({ x: c.at[0], z: c.at[1], c: -Math.sin(c.yaw), s: Math.cos(c.yaw), long: 1.0, wide: 0.4 });
        }
      }
      for (const s of placed.stops) {
        const pl = s.placement;
        if (pl.form === "wall") continue;
        const [cx, cz] = pl.center, [nx, nz] = pl.facing, { halfU, frontV, backV } = pl.box;
        const pts: Point2[] = [[cx, cz], pl.walkAt];
        for (const u of [-halfU, 0, halfU]) for (const v of [-backV, frontV]) pts.push([cx + nz * u + nx * v, cz - nx * u + nz * v]);
        if (cycWays.some((w) => { const hw = wayHalfWidth(w) + STOP_CYCLEWAY_CLEARANCE - 0.01; return w.points.some((a, i) => i + 1 < w.points.length && pts.some((p) => projectOnSegment(p, a, w.points[i + 1]!).distance < hw)); }))
          violations.push(`${cid}:${s.key}(cycleway)`);
        if (bars.some((b) => b.points.some((a, i) => i + 1 < b.points.length && pts.some((p) => projectOnSegment(p, a, b.points[i + 1]!).distance < STOP_BARRIER_CLEARANCE - 0.01))))
          violations.push(`${cid}:${s.key}(barrier)`);
        if (rails.some((r) => { const lim = r.kind === "tram" ? 0.56 : 0.72; return r.points.some((a, i) => i + 1 < r.points.length && pts.some((p) => projectOnSegment(p, a, r.points[i + 1]!).distance < lim)); }))
          violations.push(`${cid}:${s.key}(rail)`);
        if (crossings.some((c) => pts.some((p) => Math.hypot(p[0] - c[0], p[1] - c[1]) < STOP_CROSSING_CLEARANCE - 0.02)))
          violations.push(`${cid}:${s.key}(crossing)`);
        if (map.trees.some((t) => pts.some((p) => Math.hypot(p[0] - t[0], p[1] - t[1]) < STOP_TREE_CLEARANCE - 0.02)))
          violations.push(`${cid}:${s.key}(tree)`);
        if (doors.some((d) => pts.some((p) => Math.hypot(p[0] - d[0], p[1] - d[1]) < STOP_DOOR_CLEARANCE - 0.02)))
          violations.push(`${cid}:${s.key}(door)`);
        const mid = (frontV - backV) / 2, sx = cx + nx * mid, sz = cz + nz * mid, hw = (frontV + backV) / 2;
        if (parked.some((c) => boxOverlap(sx, sz, nz, -nx, halfU, hw, c.x, c.z, c.c, c.s, c.long, c.wide, 0.02) > 0))
          violations.push(`${cid}:${s.key}(parked-car)`);
      }
    }
    assert.equal(total, 543);
    assert.deepEqual(violations, []);
  });
});
