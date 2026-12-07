import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { validateSociety, type Society } from "@noopolis/model";
import {
  amsterdamSociety, berlinSociety, florenceSociety, parisSociety, tokyoSociety,
} from "../../../../simulation/catalog/index.ts";
import { cityMap, type CityMap, type MapBuilding, type MapWay } from "./city-map-data.ts";
import { WALK_Y } from "./city-map-levels.ts";
import { mapNetwork } from "./city-map-network.ts";
import { WAY_SIDEWALK_LEFT, WAY_SIDEWALK_RIGHT } from "./city-map-format.ts";
import { projectOnSegment } from "./city-map-plane.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { buildSidewalkNetwork } from "./city-map-sidewalks.ts";
import { nudgeParallelFootway, SidewalkObstacles } from "./city-map-sidewalk-obstacles.ts";
import { createRoadAudit } from "./city-map-sidewalks-test-support.ts";
import { FLAT_TERRAIN } from "./city-map-terrain.ts";
import { simplifiedWays } from "./city-map-simplify.ts";
import { SIDEWALK_WIDTH, wayHalfWidth } from "./city-map-way-width.ts";
import { buildCrowdWalkIndex, placeVisibleCrowd } from "./street-crowd-placement.ts";
import type { Point2 } from "./street-path-types.ts";

const flatMapTerrain = {
  hasTerrain: FLAT_TERRAIN.hasTerrain, maxGroundOffset: FLAT_TERRAIN.maxOffset,
  groundOffset: FLAT_TERRAIN.offsetAt, groundNormal: FLAT_TERRAIN.normalAt, terrainPlateaus: FLAT_TERRAIN.plateaus,
};

describe("city-map sidewalk projection", () => {
  it("offsets drivable ways onto drawn sidewalks, keeps pedestrian streets centred, and resolves a 4-way corner", () => {
    const ew: MapWay = {
      kind: "main", flags: WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT, layer: 0, name: "East-West Ave",
      points: [[-30, 0], [0, 0], [30, 0]],
    };
    const ns: MapWay = {
      kind: "street", flags: WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT, layer: 0, name: "North-South St",
      points: [[0, -30], [0, 0], [0, 30]],
    };
    const ped: MapWay = {
      kind: "pedestrian", flags: 0, layer: 0, name: "Plaza",
      points: [[30, 0], [50, 0]],
    };
    const result = buildSidewalkNetwork(
      [
        { way: ew, wayIndex: 0, surface: "sidewalk", points: ew.points },
        { way: ns, wayIndex: 1, surface: "sidewalk", points: ns.points },
        { way: ped, wayIndex: 2, surface: "pavement", points: ped.points },
      ],
      [ew, ns, ped],
      [],
    );

    const ewHalf = wayHalfWidth(ew);
    const nsHalf = wayHalfWidth(ns);
    const ewCorridors = result.corridors.filter((c) => c.way === ew);
    const nsCorridors = result.corridors.filter((c) => c.way === ns);
    assert.equal(ewCorridors.length, 4);
    assert.equal(nsCorridors.length, 4);
    for (const c of ewCorridors) {
      for (const [, z] of c.points) {
        assert.ok(Math.abs(z) > ewHalf && Math.abs(z) < ewHalf + SIDEWALK_WIDTH, `E-W sidewalk z=${z} lies on drawn sidewalk`);
      }
    }
    for (const c of nsCorridors) {
      for (const [x] of c.points) {
        assert.ok(Math.abs(x) > nsHalf && Math.abs(x) < nsHalf + SIDEWALK_WIDTH, `N-S sidewalk x=${x} lies on drawn sidewalk`);
      }
    }
    // 4-way intersection at (0, 0) resolves to 4 corner nodes linked by 4 perimeter crossings.
    const crossingsAtOrigin = result.crossings.filter(([a, b]) => Math.hypot((a[0] + b[0]) / 2, (a[1] + b[1]) / 2) < 5);
    assert.equal(crossingsAtOrigin.length, 4);
    // Pedestrian street stays walkable across its full width.
    const pedCorridor = result.corridors.find((c) => c.way === ped)!;
    assert.equal(pedCorridor.points[1]![1], 0);
    assert.ok(pedCorridor.halfWidth >= 0.8);
  });

  it("builds both sidewalks on two-sided streets, links OSM crossings, and pins doors to their own side", () => {
    const ave: MapWay = {
      kind: "main", flags: WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT, layer: 0, name: "Grand Ave",
      points: [[-40, 0], [0, 0], [20, 0], [40, 0]],
    };
    const fakeMap: CityMap = {
      ...flatMapTerrain, city: "test", attribution: "", bounds: [-50, 50, -50, 50], outline: [],
      buildings: [], water: [], cover: [], ways: [ave], rails: [], canals: [],
      trees: [], stops: [], furniture: [{ kind: "crossing", at: [0, 0] }], barriers: [],
      buildingsNear: () => [],
    };
    const result = buildSidewalkNetwork(
      [{ way: ave, wayIndex: 0, surface: "sidewalk", points: ave.points }],
      [ave],
      [{ curb: [20, 0], toward: [20, -4] }, { curb: [20, 0], toward: [20, 4] }],
      fakeMap,
    );
    const half = wayHalfWidth(ave);
    const aveCorridors = result.corridors.filter((c) => c.way === ave);
    const posSides = aveCorridors.filter((c) => c.points.every(([, z]) => z > half));
    const negSides = aveCorridors.filter((c) => c.points.every(([, z]) => z < -half));
    assert.ok(posSides.length > 0 && negSides.length > 0, "both + and - sidewalks are emitted");
    const northPin = result.resolvePin([20, 0], [20, -4]);
    const southPin = result.resolvePin([20, 0], [20, 4]);
    assert.ok(northPin[1] < -half, `north door pins to north sidewalk (z=${northPin[1]})`);
    assert.ok(southPin[1] > half, `south door pins to south sidewalk (z=${southPin[1]})`);
    // Crossing edge exists at the OSM crossing (x=0), not at x=20 mid-block.
    assert.ok(result.crossings.some(([a, b]) => Math.abs((a[0] + b[0]) / 2) < 1 && a[1] * b[1] < 0), "OSM crossing links both sides");
    assert.ok(!result.crossings.some(([a, b]) => Math.abs((a[0] + b[0]) / 2 - 20) < 1), "no mid-block crossing without OSM node");
  });

  it("connects a marked crossing at a way split and keeps waiting riders on the mapped side", () => {
    const a: MapWay = { kind: "street", flags: 0, layer: 0, points: [[-25, 0], [0, 0]] };
    const b: MapWay = { ...a, points: [[0, 0], [25, 0]] };
    const map: CityMap = {
      ...flatMapTerrain, city: "test", attribution: "", bounds: [-25, 25, -5, 5], outline: [],
      buildings: [], water: [], cover: [], ways: [a, b], rails: [], canals: [],
      trees: [], stops: [], furniture: [{ kind: "crossing", at: [0, 0] }], barriers: [],
      buildingsNear: () => [],
    };
    const result = mapNetwork({
      id: "gate", ways: [a, b], rideWays: [], map, roadPins: [],
      gate: { id: "gate", door: [25, WALK_Y, -3], curb: [25, 0] },
      doors: [{ id: "end", door: [-25, WALK_Y, 3], curb: [-25, 0] }],
      stops: [
        { id: "south", mode: "bus", walk: [14, 0], ride: [14, 0], toward: [14, 2] },
        { id: "north", mode: "bus", walk: [14, 0], ride: [14, 0], toward: [14, -2] },
      ],
      walkPins: [[1, 0, 14 / 25, [14, 0]]],
    });
    const stops = result.stops.bus;
    assert.ok(stops);
    const waiting = stops[0]!.walk;
    assert.ok(waiting[2] > wayHalfWidth(b));
    assert.ok(stops[1]!.walk[2] < -wayHalfWidth(b));
    const journey = result.walk.paths(result.gate!, "walk").to(waiting);
    assert.ok(journey?.every(edge => edge.transfer !== "boarding"));
    assert.ok(journey?.some(edge => edge.surface === "crossing" && edge.transfer === undefined &&
      Math.abs(edge.from[0]) < 0.01 && Math.abs(edge.to[0]) < 0.01));
  });

  it("never drags a T-junction footpath across a main carriageway when only the far sidewalk exists", () => {
    const mainRoad: MapWay = {
      kind: "main", flags: WAY_SIDEWALK_LEFT, layer: 0, name: "North-Side Ave",
      points: [[-30, 0], [0, 0], [30, 0]],
    };
    const southFoot: MapWay = {
      kind: "footway", flags: 0, layer: 0, name: "South Path",
      points: [[0, 20], [0, 0]],
    };
    const result = buildSidewalkNetwork(
      [
        { way: mainRoad, wayIndex: 0, surface: "sidewalk", points: mainRoad.points },
        { way: southFoot, wayIndex: 1, surface: "footpath", points: southFoot.points },
      ],
      [mainRoad, southFoot],
      [],
    );
    const half = wayHalfWidth(mainRoad);
    const footCorridor = result.corridors.find((c) => c.way === southFoot)!;
    const endZ = footCorridor.points.at(-1)![1];
    assert.ok(endZ >= half, `T-junction footpath end z=${endZ} must stay on south side (>= ${half}), not cross carriageway`);
    assert.ok(result.crossings.length >= 1, "junction adds explicit crossing edge to far sidewalk");
  });

  it("treats building-flanked medieval lanes as shared streets, nudges parallel footways past kerb margin, and keeps curved sidewalks clear of drawn ways", () => {
    const narrowLane: MapWay = {
      kind: "street", flags: WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT, layer: 0, name: "Via Stretta",
      points: [[-20, 0], [20, 0]], width: 1.5,
    };
    const rectBuilding = (index: number, zMin: number, zMax: number): MapBuilding => ({
      index, rings: [[[-25, zMin], [25, zMin], [25, zMax], [-25, zMax]]],
      use: "house", roof: "gabled", top: 6, base: 0, year: 1500, centre: [0, (zMin + zMax) / 2],
      box: [-25, 25, zMin, zMax],
    });
    const bNorth = rectBuilding(0, -10, -0.82);
    const bSouth = rectBuilding(1, 0.82, 10);
    const laneMap: CityMap = {
      ...flatMapTerrain, city: "test", attribution: "", bounds: [-30, 30, -20, 20], outline: [],
      buildings: [bNorth, bSouth], water: [], cover: [], ways: [narrowLane], rails: [], canals: [],
      trees: [], stops: [], furniture: [], barriers: [],
      buildingsNear: () => [bNorth, bSouth],
    };
    const laneNet = buildSidewalkNetwork(
      [{ way: narrowLane, wayIndex: 0, surface: "sidewalk", points: narrowLane.points }],
      [narrowLane],
      [],
      laneMap,
    );
    assert.ok(laneNet.corridors.some((c) => c.surface === "shared-street"), "building-flanked narrow lane becomes a shared-street");

    // Parallel footway inside carriageway must nudge out with >= 0.24 margin when clear.
    const road: MapWay = { kind: "street", flags: WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT, layer: 0, points: [[-20, 0], [20, 0]] };
    const roadHalf = wayHalfWidth(road);
    const nudged = nudgeParallelFootway([[-15, 0.5], [15, 0.5]], new SidewalkObstacles([road]));
    assert.ok(nudged.shifted[0]![1] >= roadHalf + 0.24, `nudged footway z=${nudged.shifted[0]![1]} leaves >= 0.24 kerb margin`);

    // Curved way bowing by 0.28 units must not let simplified sidewalk cut inside unsimplified carriageway.
    const curved: MapWay = {
      kind: "street", flags: WAY_SIDEWALK_LEFT | WAY_SIDEWALK_RIGHT, layer: 0,
      points: [[-20, 0], [0, 0.28], [20, 0]],
    };
    const curveMap: CityMap = {
      ...flatMapTerrain, city: "test", attribution: "", bounds: [-30, 30, -20, 20], outline: [],
      buildings: [], water: [], cover: [], ways: [curved], rails: [], canals: [],
      trees: [], stops: [], furniture: [], barriers: [],
      buildingsNear: () => [],
    };
    const simp = simplifiedWays(curveMap);
    const curveNet = buildSidewalkNetwork(
      [{ way: simp[0]!, wayIndex: 0, surface: "sidewalk", points: simp[0]!.points }],
      simp,
      [],
      curveMap,
    );
    const curveHalf = wayHalfWidth(curved);
    for (const c of curveNet.corridors) {
      for (let i = 0; i + 1 < c.points.length; i++) {
        const a = c.points[i]!, b = c.points[i + 1]!;
        const mid: Point2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
        const d1 = projectOnSegment(mid, curved.points[0]!, curved.points[1]!).distance;
        const d2 = projectOnSegment(mid, curved.points[1]!, curved.points[2]!).distance;
        assert.ok(Math.min(d1, d2) >= curveHalf + 0.16, `curved sidewalk midpoint stays clear of drawn way (d=${Math.min(d1, d2).toFixed(3)}, half=${curveHalf})`);
      }
    }
  });

  it("keeps crowd walkers inside narrow sidewalks without spilling into the carriageway", () => {
    const roadHalf = 1.3;
    const sidewalkZ = -(roadHalf + 0.40);
    const idx = buildCrowdWalkIndex(
      [{ from: [-40, 0.33, sidewalkZ], to: [40, 0.33, sidewalkZ], surface: "sidewalk", length: 80 }],
      [],
      ["coral", "blue"],
      [
        { kind: "family", weight: 0.4, minSize: 3, maxSize: 5 },
        { kind: "tour", weight: 0.2, minSize: 10, maxSize: 15, guide: true },
      ],
    );
    let total = 0, onRoad = 0;
    placeVisibleCrowd({
      index: idx,
      bounds: [-50, 50, -10, 10],
      crowd: { at: {}, travelling: 240 },
      recordedMoving: 0,
      seed: "sidewalk-clamp",
      renderTick: 100,
      residentScale: 0.7,
      emit: (_x, _y, z) => {
        total++;
        if (Math.abs(z) < roadHalf) onRoad++;
      },
    });
    assert.ok(total > 100);
    assert.equal(onRoad, 0, `${onRoad}/${total} crowd walkers spilled onto carriageway`);
  });

  const CITY_CASES: readonly { id: string; make: () => Society; maxShare: number }[] = [
    { id: "berlin", make: berlinSociety, maxShare: 0.015 },
    { id: "amsterdam", make: amsterdamSociety, maxShare: 0.015 },
    { id: "paris", make: parisSociety, maxShare: 0.015 },
    { id: "tokyo", make: tokyoSociety, maxShare: 0.015 },
    { id: "florence", make: florenceSociety, maxShare: 0.015 },
  ];

  for (const { id, make, maxShare } of CITY_CASES) {
    it(`keeps ${id} walk network on both sidewalks, pins doors to their own side, and keeps crowd off carriageways`, () => {
      const map = cityMap(id);
      const project = validateSociety(make());
      const scene = cityMapScene(project, true, true);
      const { walk, ports } = scene.streetPaths;
      const audit = createRoadAudit(map, walk.edges);

      // Every port remains connected to the city gate.
      const gate = ports.get(project.id)!;
      const fromGate = walk.paths(gate.walk, "walk");
      for (const [portId, port] of ports) {
        assert.ok(Number.isFinite(fromGate.distance(port.walk)), `${id} port ${portId} stays reachable on foot`);
      }

      // Zero doors cross a carriageway mid-block, and no microscopic hairpin crossings (< 0.24) form.
      const badDoors = audit.doorsCrossingMidBlock(walk.edges);
      assert.deepEqual(badDoors, [], `${id} doors crossing mid-block: ${badDoors.join(", ")}`);
      const tinyCross = walk.edges.filter((e) => e.surface === "crossing" && e.section?.startsWith("walk/crossing/") && e.length < 0.24);
      assert.equal(tinyCross.length, 0, `${id} has ${tinyCross.length} microscopic crossings (< 0.24)`);

      // Both-sides usage share on two-sided drivable segments stays high.
      const bothShare = audit.bothSidesShare(walk.edges);
      assert.ok(bothShare >= 0.55, `${id}: both-sides share ${(bothShare * 100).toFixed(1)}% < 55%`);

      // Crowd walkers sampled across the city stay off vehicle carriageways away from crossings and shared streets.
      const idx = buildCrowdWalkIndex(walk.edges, []);
      let total = 0, onRoad = 0;
      placeVisibleCrowd({
        index: idx,
        bounds: map.bounds as [number, number, number, number],
        crowd: { at: {}, travelling: 800 },
        recordedMoving: 0,
        seed: `${id}:audit`,
        renderTick: 1800,
        residentScale: scene.residentScale ?? 0.7,
        maxTotal: 1000,
        emit: (x, _y, z) => {
          total++;
          if (audit.isCarriagewayHit(x, z)) onRoad++;
        },
      });
      assert.ok(total > 200, `${id} emitted ${total} crowd walkers`);
      const share = onRoad / total;
      assert.ok(
        share <= maxShare,
        `${id}: ${(share * 100).toFixed(2)}% (${onRoad}/${total}) of crowd walkers on carriageway away from crossings (limit ${(maxShare * 100).toFixed(1)}%)`,
      );
    }, 60_000);
  }
});
