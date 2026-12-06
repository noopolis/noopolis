import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cityMap } from "./city-map-data.ts";
import {
  appendRoadTrafficPoses, buildViewRoadTraffic, laneOffsetXZ, signalPhaseAt, visibleParkedPoses, visibleSignalPoses,
} from "./street-traffic-placement.ts";
import { trafficInstances } from "../../../shared/three/traffic-models.ts";
import { streetPose } from "../three/street-movement.ts";
import type { StreetRoute } from "./street-router-types.ts";

describe("street traffic drawing & placement", () => {
  it("cycles signal phases green -> amber -> red and emits visible signal posts", () => {
    const sig = { cycleTicks: 14, openTicks: 8, offsetTicks: 0 };
    assert.equal(signalPhaseAt(sig, 0), "green");
    assert.equal(signalPhaseAt(sig, 6), "green");
    assert.equal(signalPhaseAt(sig, 7), "amber");
    assert.equal(signalPhaseAt(sig, 8), "red");
    assert.equal(signalPhaseAt(sig, 13), "red");
    assert.equal(signalPhaseAt(sig, 14), "green");

    const map = cityMap("amsterdam");
    const t0 = performance.now();
    const view = buildViewRoadTraffic("amsterdam", map)!;
    assert.ok(performance.now() - t0 < 40, "view road traffic builds under the 50 ms long-task budget");
    const signals = visibleSignalPoses(view, [-500, 500, -500, 500], 10, 0.7);
    assert.ok(signals.length >= 20, "emits signal posts for visible OSM junctions");
    const instances = trafficInstances(signals, "amsterdam");
    assert.equal(instances.length, signals.length);
  });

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
    for (const arch of ["amsterdam", "berlin", "paris", "tokyo", "florence"]) {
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

  it("places visible parked vehicles at OSM parking lots and appends unrecorded cohort traffic", () => {
    const view = buildViewRoadTraffic("berlin", cityMap("berlin"))!;
    const parked = visibleParkedPoses(view, { parkedAt: { [view.places[0]!.id]: { car: 4 } } }, [-600, 600, -600, 600], 0.7, "berlin");
    assert.ok(parked.length >= 10, "visible parked cars/vans/taxis at lots, depots and ranks");
    assert.ok(parked.every((p) => p.parked === true));

    const combined = appendRoadTrafficPoses(
      view,
      [],
      { flowsByProfile: { car: 8, van: 3, taxi: 4 } },
      [-600, 600, -600, 600],
      100,
      0.7,
      "berlin",
    );
    const movingExtra = combined.filter((p) => !p.parked && p.mode !== "signal");
    assert.equal(movingExtra.length, 15, "emits 8 cars + 3 vans + 4 taxis when none are recorded");
  });
});
