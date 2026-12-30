import { benchmarkTimer } from "../../../../../scripts/benchmark-driver.ts";
import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { parseWorldSource, validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import { trafficInstances } from "../../../shared/three/index.ts";
import { trafficPoint } from "../../../shared/layout/index.ts";
import { streetPose } from "../three/street-movement.ts";
import { cityMap } from "./city-map-data.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { polePointClear, spotFootprintClear, sweptLaneClear } from "./city-traffic-clearance.ts";
import { collectCityStopObstacles } from "./city-stop-obstacles.ts";
import { pointInBuilding, segmentClearOfBuildings, spotClearOfBuildings } from "./city-traffic-places.ts";
import type { StreetRoute } from "./street-router-types.ts";
import {
  appendRoadTrafficPoses,
  buildSessionRoadTraffic,
  enforceRoadSpacing,
  laneOffsetXZ,
  roadVehicleLength,
  signalControlledDistance,
  signalPhaseAt,
  visibleParkedPoses,
  visibleSignalPoses,
  type RoadTrafficPose,
} from "./street-traffic-placement.ts";

const ALL_BOUNDS: readonly [number, number, number, number] = [-10_000, 10_000, -10_000, 10_000];
const CITIES = ["amsterdam", "berlin", "paris", "tokyo", "florence"] as const;

describe("session-driven street traffic placement", () => {
  for (const id of CITIES) {
    it(`${id}: matches session signals/places/roads 1:1, spaces all places, clears all buildings, and drives flow strictly from session`, () => {
      const project = validateSociety(registryDocument(`society/${id}`));
      const prepared = prepareSession(project);
      assert.ok(prepared.input, `${id} prepared session`);
      const settings = prepared.input.settings;
      const map = cityMap(id);
      const scene = cityMapScene(project);
      const stops = collectCityStopObstacles(scene);
      const scale = scene.residentScale ?? 0.72;
      const driveSide = settings.trafficDriveSide ?? "right";

      const timer = benchmarkTimer();
      const view = buildSessionRoadTraffic({
        driveSide: settings.trafficDriveSide,
        signals: settings.trafficSignals,
        places: settings.trafficPlaces,
        road: settings.trafficRoad,
      });
      const elapsedMs = timer?.();
      assert.ok(view, `${id} built session road traffic view`);
      if (elapsedMs !== undefined) assert.ok(elapsedMs < 15, `${id} buildSessionRoadTraffic took ${elapsedMs.toFixed(2)} ms (budget < 15 ms)`);
      assert.ok(view.routes.length >= 12 && view.totalRouteLength > 2000, `${id} chained session road routes (${view.routes.length}, ${view.totalRouteLength})`);

      // 1:1 match with session trafficSignals (same IDs, positions, and live phase).
      const sessionSignals = new Map((settings.trafficSignals ?? []).map((s) => [s.id, s]));
      const drawnSignals = visibleSignalPoses(view, ALL_BOUNDS, 100, 0.5);
      assert.equal(drawnSignals.length, sessionSignals.size, `${id} draws exact session signal set`);
      for (const pose of drawnSignals) {
        const sigId = String(pose.id ?? "").replace(/^signal\//, "");
        const sessSig = sessionSignals.get(sigId);
        assert.ok(sessSig, `${id} drawn signal ${sigId} exists in session`);
        assert.deepEqual(pose.at, sessSig.poleAt, `${id} signal ${sigId} matches session poleAt`);
        assert.equal(pose.vehicleModel, `signal-${signalPhaseAt(sessSig, 100)}`, `${id} signal ${sigId} phase matches session`);
        assert.equal(pointInBuilding(map, sessSig.poleAt[0], sessSig.poleAt[2]), false, `${id} signal pole ${sigId} outside buildings`);
        assert.equal(polePointClear(map, stops, sessSig.poleAt[0], sessSig.poleAt[2], scale), true, `${id} signal pole ${sigId} clears stops, waiting poses, water, and rails`);
        const lateral = Math.hypot(sessSig.poleAt[0] - sessSig.at[0], sessSig.poleAt[2] - sessSig.at[2]);
        assert.ok(lateral >= 1.8, `${id} signal pole ${sigId} stands at curb (lateral ${lateral.toFixed(2)})`);
        const [sigInst] = trafficInstances([pose]);
        assert.ok(sigInst, `${id} signal ${sigId} builds render instance`);
        // The lamp head center sits at the tip of the cantilever arm; verify it reaches inward over the lanes.
        let sumX = 0, sumZ = 0, count = 0;
        for (const face of sigInst.mesh.faces) {
          for (const pt of face.points) {
            if ((pt[1] ?? 0) >= 2.0 && Math.abs(pt[2] ?? 0) >= 0.3) {
              const worldPt = trafficPoint(pt, sigInst);
              sumX += worldPt[0]; sumZ += worldPt[2]; count++;
            }
          }
        }
        assert.ok(count > 0, `${id} signal ${sigId} has elevated cantilever lamp head`);
        const headDist = Math.hypot(sumX / count - sessSig.at[0], sumZ / count - sessSig.at[2]);
        assert.ok(
          headDist < lateral,
          `${id} signal ${sigId} cantilever head (${headDist.toFixed(2)}) must point inward over lanes (pole ${lateral.toFixed(2)})`,
        );
      }

      // 1:1 match with session trafficPlaces: every place has spots, sits outside buildings, and is spaced across ALL kinds.
      const sessionPlaces = settings.trafficPlaces ?? {};
      const placeList = Object.values(sessionPlaces);
      assert.equal(view.places.length, placeList.length, `${id} includes every session place`);
      // A place whose cars would stand in a lane, with no kerb free near it, may stay empty: at most one in a city.
      assert.ok(placeList.filter(({ spots }) => !spots.length).length <= 1, `${id} fills its parking places`);
      for (let i = 0; i < placeList.length; i++) {
        const p = placeList[i]!;
        assert.equal(pointInBuilding(map, p.at[0], p.at[2]), false, `${id} place ${p.id} center outside buildings`);
        for (const spot of p.spots) {
          assert.equal(spotClearOfBuildings(map, spot[0], spot[2], spot[3]), true, `${id} spot at ${p.id} clears buildings`);
          assert.equal(
            spotFootprintClear(map, stops, spot[0], spot[2], spot[3], 1.25 * scale, 0.55 * scale, scale),
            true,
            `${id} spot at ${p.id} clears buildings, stops, waiting poses, water, and rails`,
          );
        }
        for (let j = i + 1; j < placeList.length; j++) {
          const q = placeList[j]!;
          const gap = Math.hypot(p.at[0] - q.at[0], p.at[2] - q.at[2]);
          assert.ok(gap >= 12, `${id} places ${p.id} (${p.kind}) and ${q.id} (${q.kind}) spaced >= 12u (got ${gap.toFixed(2)})`);
        }
      }

      // Every road link in the compiled world clears swept vehicle lanes against buildings, stops, waiting poses, and rails.
      const doc = parseWorldSource(prepared.input.world, prepared.input.worldFiles) as { navigation?: { nodes?: number[][]; links?: unknown[][] } };
      for (const link of doc.navigation?.links ?? []) {
        const opts = typeof link[2] === "object" ? (link[2] as { classes?: string[] }) : (link[3] as { classes?: string[] } | undefined);
        if (!opts?.classes?.includes("r")) continue;
        const a = doc.navigation!.nodes![link[0] as number]!, b = doc.navigation!.nodes![link[1] as number]!;
        assert.equal(
          segmentClearOfBuildings(map, a[0]!, a[2]!, b[0]!, b[2]!),
          true,
          `${id} road link [${link[0]}->${link[1]}] clears all building footprints`,
        );
        assert.equal(
          sweptLaneClear(map, stops, a[0]!, a[2]!, b[0]!, b[2]!, driveSide, scale, 0.5, true),
          true,
          `${id} swept lane [${link[0]}->${link[1]}] clears buildings, stops, waiting poses, and heavy rail`,
        );
      }

      // Zero fake parked baseline & zero fake moving vehicles when session reports none.
      const emptyAll = appendRoadTrafficPoses(view, [], {}, ALL_BOUNDS, 100, 0.5, id);
      assert.equal(emptyAll.filter((p) => p.mode !== "signal").length, 0, `${id} draws zero vehicles when session reports 0`);

      // When every place reports parked vehicles, drawn parked poses never overlap one another.
      const fullParkedAt = Object.fromEntries(placeList.map((p) => [p.id, { car: 4, van: 2, taxi: 2 }]));
      const allParked = visibleParkedPoses(view, { parkedAt: fullParkedAt }, ALL_BOUNDS, 0.5, id);
      assert.ok(allParked.length >= placeList.length, `${id} draws parked vehicles when session reports parkedAt`);
      for (let i = 0; i < allParked.length; i++) {
        for (let j = i + 1; j < allParked.length; j++) {
          const a = allParked[i]!, b = allParked[j]!;
          const dist = Math.hypot(a.at![0]! - b.at![0]!, a.at![2]! - b.at![2]!);
          const req = Math.max(roadVehicleLength(a.mode, 0.5), roadVehicleLength(b.mode, 0.5));
          assert.ok(dist >= req, `${id} parked ${a.id} and ${b.id} do not overlap (${dist.toFixed(2)} < ${req.toFixed(2)})`);
        }
      }

      // Session-backed flow vehicles match flowsByProfile without exceeding session counts.
      const withFlow = appendRoadTrafficPoses(
        view, [], { flowsByProfile: { car: 45, van: 10, taxi: 15 }, seed: id }, ALL_BOUNDS, 1200, 0.5, id,
      );
      const moving = withFlow.filter((p) => !p.parked && (p.mode === "car" || p.mode === "van" || p.mode === "taxi"));
      assert.equal(moving.length, 70, `${id} draws exact session flowsByProfile count (45+10+15)`);
    });
  }

  it("offsets road vehicles to the right lane in Europe and left lane in Tokyo", () => {
    const [rx, rz] = laneOffsetXZ(0, "right", 1);
    const [lx, lz] = laneOffsetXZ(0, "left", 1);
    assert.ok(rz > 0 && lz < 0 && Math.abs(rx) < 1e-6 && Math.abs(lx) < 1e-6);

    const noopLocate = () => ({ at: [0, 0, 0] as [number, number, number], heading: 0 });
    const noopRouter = (() => null) as unknown as StreetRoute;
    const rightPose = streetPose(
      { id: "c.1", moving: true, mode: "car", at: [10, 0.25, 20, 0], navigation: "waiting" },
      noopLocate, noopRouter, undefined, 1, undefined, undefined, undefined, undefined, "right",
    );
    const leftPose = streetPose(
      { id: "c.2", moving: true, mode: "taxi", at: [10, 0.25, 20, 0], navigation: "clear" },
      noopLocate, noopRouter, undefined, 1, undefined, undefined, undefined, undefined, "left",
    );
    assert.equal(rightPose.mode, "car");
    assert.equal(rightPose.waiting, true);
    assert.ok((rightPose.at?.[2] ?? 0) > 20, "right-hand traffic shifts to +Z when heading +X");
    assert.equal(leftPose.mode, "taxi");
    assert.equal(leftPose.waiting, false);
    assert.ok((leftPose.at?.[2] ?? 0) < 20, "Tokyo left-hand traffic shifts to -Z when heading +X");
  });

  it("renders city-styled cars, delivery vans, taxis and braking variants across all 5 cities", () => {
    for (const arch of CITIES) {
      const items = trafficInstances([
        { id: "car-go", mode: "car", at: [0, 0, 0], heading: 0, scale: 0.7, moving: true, architecture: arch },
        { id: "car-brake", mode: "car", at: [5, 0, 0], heading: 0, scale: 0.7, waiting: true, navigation: "waiting", architecture: arch },
        { id: "van-1", mode: "van", at: [10, 0, 0], heading: 0, scale: 0.7, moving: true, architecture: arch },
        { id: "taxi-1", mode: "taxi", at: [15, 0, 0], heading: 0, scale: 0.7, moving: true, architecture: arch },
      ], arch);
      assert.equal(items.length, 4, `${arch} builds all 4 traffic models`);
      assert.equal(items[0]!.model, "car");
      assert.equal(items[2]!.model, "van");
      assert.equal(items[3]!.model, "taxi");
      assert.notEqual(items[0]!.mesh, items[1]!.mesh, `${arch} braking car uses distinct glowing tail-light mesh`);
    }
  });

  it("cycles traffic signal phases cleanly and queues flow vehicles at reds without jumping on green", () => {
    const sig = { cycleTicks: 16, openTicks: 9, offsetTicks: 0 };
    const phases = new Set<string>();
    for (let t = 0; t < 16; t++) phases.add(signalPhaseAt(sig, t));
    assert.deepEqual([...phases].sort(), ["amber", "green", "red"]);

    const route = {
      index: 0, points: new Float32Array([0, 0, 100, 0]), cumLen: new Float32Array([0, 100]),
      length: 100, busy: 100, minX: 0, maxX: 100, minZ: 0, maxZ: 0, signals: [{ dist: 40, signalIdx: 0 }],
    };
    const speed = 2.5, scale = 0.5;
    let sawWait = false, prevDist = -1, maxGreenStep = 0;
    for (let t = 0; t <= 24; t += 0.25) {
      const res = signalControlledDistance(15 + t * speed, route, [sig], t, speed, scale);
      if (res.waiting) sawWait = true;
      if (prevDist >= 0) {
        const delta = Math.abs(res.dist - prevDist);
        if (delta < 50) maxGreenStep = Math.max(maxGreenStep, delta);
      }
      prevDist = res.dist;
    }
    assert.ok(sawWait, "vehicle waits at red signal stop line");
    assert.ok(maxGreenStep <= speed * 1.5, `smooth green resumption without jump (max 0.25-tick step ${maxGreenStep.toFixed(2)})`);
  });

  it("enforces same-lane vehicle spacing and prevents stacked parked poses", () => {
    const scale = 0.5;
    const overlapping: RoadTrafficPose[] = [
      { id: "v1", mode: "car", at: [10, 0, 0], heading: 0, scale, moving: true },
      { id: "v2", mode: "car", at: [9.4, 0, 0.05], heading: 0, scale, moving: true },
      { id: "v3", mode: "van", at: [8.8, 0, -0.05], heading: 0, scale, moving: true },
    ];
    const spaced = enforceRoadSpacing(overlapping, scale);
    assert.equal(spaced.length, 3);
    for (let i = 0; i < spaced.length; i++) {
      for (let j = i + 1; j < spaced.length; j++) {
        const a = spaced[i]!, b = spaced[j]!;
        const dist = Math.hypot(a.at![0]! - b.at![0]!, a.at![2]! - b.at![2]!);
        const required = Math.max(roadVehicleLength(a.mode, scale), roadVehicleLength(b.mode, scale));
        assert.ok(dist >= required, `vehicles ${a.id} and ${b.id} separated by ${dist.toFixed(2)} >= ${required.toFixed(2)}`);
      }
    }

    // Even if two places share identical spot coordinates, visibleParkedPoses never stacks two parked vehicles.
    const stackedView = buildSessionRoadTraffic({
      driveSide: "right",
      places: {
        a: { id: "a", label: "A", kind: "street", at: [0, 0, 0], capacity: 4, spots: [[1, 0, 1, 0], [4, 0, 1, 0]] },
        b: { id: "b", label: "B", kind: "taxi_rank", at: [0, 0, 0], capacity: 4, spots: [[1, 0, 1, 0], [1.2, 0, 1.1, 0]] },
      },
    })!;
    const parked = visibleParkedPoses(stackedView, { parkedAt: { a: { car: 2 }, b: { taxi: 2 } } }, ALL_BOUNDS, scale, "modern");
    assert.equal(parked.length, 2, "overlapping parked spots from another place are suppressed");
  });
});
