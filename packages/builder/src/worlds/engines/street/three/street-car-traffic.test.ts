import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { prepareSession, type SimSample } from "../../../../simulation/live/index.ts";
import { throughStreets } from "../../../../simulation/live/live-through-traffic-test-support.ts";
import { STREET_CAR_IDS } from "../../../shared/three/index.ts";
import { drivingLook, vehicleBounds } from "../../../shared/three/street-car-test-support.ts";
import { boxOverlap, isCrashTouch } from "../layout/street-box-overlap.ts";
import { PEOPLE_SCALE, RESIDENT_SCALE } from "../layout/city-map-levels.ts";
import { appendRoadTrafficPoses, buildSessionRoadTraffic, roadClock, type RoadTrafficPose } from "../layout/street-traffic-placement.ts";

const bounds = Promise.all(STREET_CAR_IDS.map(async id => [id, await vehicleBounds(id)] as const)).then(entries => new Map(entries));
type Box = readonly [number, number, number, number, number, number];

for (const city of ["new-york", "berlin"]) for (const hour of [13, 18]) {
  test(`${city} at ${hour}:00 keeps moving bodies and mirrors apart for 95 ticks`, async () => {
    const sizes = await bounds, project = registryDocument(`society/${city}`);
    project.liveSession = { ...project.liveSession, seed: 42, speed: 1, startMinute: hour * 60 };
    const { input } = prepareSession(project);
    assert.ok(input);
    const s = input.settings;
    const view = buildSessionRoadTraffic({ driveSide: s.trafficDriveSide, signals: s.trafficSignals, places: s.trafficPlaces, road: s.trafficRoad });
    assert.ok(view);
    const sample: SimSample = { tick: 0, sim_time: 0, variables: {}, occupancy: {}, transit: [], flows: { byProfile: { car: 0, van: 0, taxi: 0 }, byCorridor: {} } };
    throughStreets(input)!.add(sample);
    const parkedAt = Object.fromEntries(view.places.map(place => {
      const mode = place.kind === "depot" ? "van" : place.kind === "taxi_rank" ? "taxi" : "car";
      return [place.id, { [mode]: Math.max(1, Math.min(place.spots.length, 4)) }];
    }));
    const clock = roadClock();
    let frames = 0, bodies = 0, mirrors = 0;
    for (let step = 0; step < 100; step++) {
      const road = clock({ renderTick: step * .4, tickSeconds: input.minutesPerTick! * 60, playbackSecondsPerTick: 1, flows: sample.flows });
      const poses: readonly (RoadTrafficPose & { alpha?: number })[] = appendRoadTrafficPoses(view, [], {
        crowdAt: {}, parkedAt, flowsByProfile: sample.flows?.byProfile, seed: project.id, residentScale: RESIDENT_SCALE, ...road,
      }, [-450, 450, -450, 450], road.tick, PEOPLE_SCALE, "modern");
      if (step < 5) continue; // Allow the road clock to settle.
      const moving: { pose: RoadTrafficPose; parts: Box[] }[] = [];
      for (const p of poses) {
        if (!p.at || p.offstage || p.parked || (p.alpha ?? 1) < 1 || !["drive", "car", "taxi", "van"].includes(p.mode ?? "")) continue;
        const id = drivingLook(city, p.mode!, p.id ?? "").id;
        const c = Math.cos(p.heading ?? 0), s = Math.sin(p.heading ?? 0), [x, , z] = p.at;
        moving.push({
          pose: p,
          parts: sizes.get(id)!.map(part => [
            x! * CITY_UNIT + part.z * c + part.x * s, z! * CITY_UNIT + part.z * s - part.x * c, c, s, part.length, part.width,
          ]),
        });
      }
      assert.ok(moving.length > 100);
      frames += moving.length;
      // Sweep along the street map's x axis. Only two cars in the same crash may touch.
      moving.sort((a, b) => a.parts[0]![0] - b.parts[0]![0]);
      for (let i = 0; i < moving.length; i++) for (let j = i + 1; j < moving.length; j++) {
        const a = moving[i]!, b = moving[j]!;
        if (b.parts[0]![0] - a.parts[0]![0] > 7) break;
        if (Math.abs(b.parts[0]![1] - a.parts[0]![1]) > 7 || isCrashTouch(a.pose, b.pose)) continue;
        if (boxOverlap(...a.parts[0]!, ...b.parts[0]!, 0) > 0) bodies++;
        if (a.parts.some((m, k) => b.parts.some((n, l) => (k || l) && boxOverlap(...m, ...n, 0) > 0))) mirrors++;
      }
    }
    assert.deepEqual({ bodies, mirrors }, { bodies: 0, mirrors: 0 }, `${frames} car positions, ${bodies} body and ${mirrors} mirror contacts`);
  }, 90_000);
}
