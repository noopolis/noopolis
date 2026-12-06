import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { validateSociety } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { prepareSession } from "../../../../simulation/live/index.ts";
import { cityMap } from "./city-map-data.ts";
import { pointInBuilding, spotClearOfBuildings } from "./city-traffic-places.ts";
import {
  appendRoadTrafficPoses,
  buildSessionRoadTraffic,
  enforceRoadSpacing,
  roadVehicleLength,
  signalPhaseAt,
  visibleParkedPoses,
  visibleSignalPoses,
  type RoadTrafficPose,
} from "./street-traffic-placement.ts";

const ALL_BOUNDS: readonly [number, number, number, number] = [-10_000, 10_000, -10_000, 10_000];
const CITIES = ["amsterdam", "berlin", "paris", "tokyo", "florence"] as const;

describe("session-driven street traffic placement", () => {
  for (const id of CITIES) {
    it(`${id}: matches session signals/places 1:1 in < 15 ms, draws zero fake parked baseline, and puts zero spots/poles inside buildings`, () => {
      const prepared = prepareSession(validateSociety(registryDocument(`society/${id}`)));
      assert.ok(prepared.input, `${id} prepared session`);
      const settings = prepared.input.settings;
      const map = cityMap(id);

      const t0 = performance.now();
      const view = buildSessionRoadTraffic({
        driveSide: settings.trafficDriveSide,
        signals: settings.trafficSignals,
        places: settings.trafficPlaces,
      });
      const elapsedMs = performance.now() - t0;
      assert.ok(view, `${id} built session road traffic view`);
      assert.ok(elapsedMs < 15, `${id} buildSessionRoadTraffic took ${elapsedMs.toFixed(2)} ms (budget < 15 ms)`);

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
        assert.equal(
          pointInBuilding(map, sessSig.poleAt[0], sessSig.poleAt[2]),
          false,
          `${id} signal pole ${sigId} stands outside buildings`,
        );
        // Signal pole is offset off the driving lane toward the curb (>= 1.8 units from road centerline).
        const lateral = Math.hypot(sessSig.poleAt[0] - sessSig.at[0], sessSig.poleAt[2] - sessSig.at[2]);
        assert.ok(lateral >= 1.8, `${id} signal pole ${sigId} stands at the curb (lateral ${lateral.toFixed(2)})`);
      }

      // 1:1 match with session trafficPlaces and ZERO spots inside building polygons.
      const sessionPlaces = settings.trafficPlaces ?? {};
      assert.equal(view.places.length, Object.keys(sessionPlaces).length, `${id} includes every session place (garages, lots, street, depots, ranks)`);
      for (const place of view.places) {
        assert.ok(Object.hasOwn(sessionPlaces, place.id), `${id} place ${place.id} exists in session`);
        for (const spot of place.spots) {
          assert.equal(
            spotClearOfBuildings(map, spot[0], spot[2], spot[3]),
            true,
            `${id} spot at ${place.id} (${spot[0]}, ${spot[2]}) lies outside all building polygons`,
          );
        }
      }

      // Zero fake parked baseline when session reports 0 parked and 0 resting at depots/ranks.
      const emptyParked = visibleParkedPoses(view, {}, ALL_BOUNDS, 0.5, "modern");
      assert.equal(emptyParked.length, 0, `${id} draws zero parked vehicles when session reports none`);

      // When session reports parked vehicles at a place, draws exact count at that session place ID.
      const firstPlace = view.places.find((p) => p.spots.length >= 2 && p.kind !== "depot" && p.kind !== "taxi_rank");
      assert.ok(firstPlace, `${id} has a parking place with >= 2 spots`);
      const liveParked = visibleParkedPoses(view, { parkedAt: { [firstPlace.id]: { car: 2 } } }, ALL_BOUNDS, 0.5, "modern");
      assert.equal(liveParked.length, 2, `${id} draws exact session parkedAt count`);
      assert.ok(liveParked.every((p) => p.parkingPlace === firstPlace.id && p.mode === "car"));
    });
  }

  it("cycles traffic signal phases cleanly through green, amber, and red", () => {
    const phases = new Set<string>();
    const sig = { cycleTicks: 16, openTicks: 9, offsetTicks: 0 };
    for (let t = 0; t < 16; t++) phases.add(signalPhaseAt(sig, t));
    assert.deepEqual([...phases].sort(), ["amber", "green", "red"]);
  });

  it("enforces same-lane vehicle spacing so no two drawn vehicles are closer than their length and adds no synthetic cars", () => {
    const scale = 0.5;
    const minLen = roadVehicleLength("car", scale);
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
        const dist = Math.hypot((a.at![0]! - b.at![0]!), (a.at![2]! - b.at![2]!));
        const required = Math.max(roadVehicleLength(a.mode, scale), roadVehicleLength(b.mode, scale));
        assert.ok(dist >= required, `vehicles ${a.id} and ${b.id} separated by ${dist.toFixed(2)} >= ${required.toFixed(2)}`);
      }
    }
    assert.ok(minLen > 0);

    // appendRoadTrafficPoses emits only real base vehicles + session signals/parked (no synthetic moving cars).
    const view = buildSessionRoadTraffic({
      driveSide: "right",
      signals: [{ id: "signal-0", node: 1, at: [20, 0, 0], poleAt: [20, 0, 2.4], heading: 0, cycleTicks: 16, openTicks: 8, offsetTicks: 0 }],
      places: {},
    })!;
    const out = appendRoadTrafficPoses(view, overlapping, {}, ALL_BOUNDS, 10, scale, "modern");
    const movingCars = out.filter((p) => !p.parked && (p.mode === "car" || p.mode === "van" || p.mode === "taxi"));
    assert.equal(movingCars.length, 3, "no synthetic fill vehicles are invented");
  });
});
