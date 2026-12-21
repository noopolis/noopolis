import { benchmarkTimer } from "../../../../../scripts/benchmark-driver.ts";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "vitest";
import { insideRing, validateSociety } from "@noopolis/model";
import { cityMapFiles } from "#city-maps";
import { registryDocument } from "../../../../simulation/catalog/index.ts";
import { cityMap } from "./city-map-data.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { cityById } from "./city-registry.ts";
import { buildCityRoadTrafficPlan } from "./city-map-traffic.ts";
import { stopClearanceIndex } from "./city-stop-clearance.ts";
import { collectCityStopObstacles } from "./city-stop-obstacles.ts";
import { stopObstaclesHash, unpackBakedTraffic } from "./city-traffic-codec.ts";
import { cityDriveSide, resolveCityTrafficProfile } from "./city-traffic-config.ts";

describe("city-map-traffic", () => {
  for (const cityId of ["amsterdam", "berlin", "paris", "tokyo", "florence"] as const) {
    it(`extracts a strongly connected road network, parking, signals and crossings for ${cityId}`, () => {
      const map = cityMap(cityId);
      const city = cityById(cityId);
      const project = validateSociety(registryDocument(`society/${cityId}`));
      const scene = cityMapScene(project);
      const stops = collectCityStopObstacles(scene);
      const scale = scene.residentScale ?? 0.7;
      const baked = cityMapFiles(cityId)?.traffic;
      assert.ok(baked, `${cityId} has baked traffic.json`);
      assert.equal(baked.buildings, map.buildings.length);
      assert.equal(baked.ways, map.ways.length);
      assert.equal(
        baked.stopHash,
        stopObstaclesHash(stops),
        `${cityId} baked traffic.json stopHash matches current stops (re-run city-traffic-bake.ts if stale)`,
      );
      const timer = benchmarkTimer();
      const plan = buildCityRoadTrafficPlan(map, city, undefined, [], stops, scale);
      const elapsedMs = timer?.();
      assert.ok(plan, `${cityId} produces a road traffic plan`);
      assert.strictEqual(plan.links, baked.links, `${cityId} reuses baked traffic.json directly`);
      if (elapsedMs !== undefined) assert.ok(elapsedMs < 50, `${cityId} loads baked traffic plan quickly (${elapsedMs.toFixed(1)} ms)`);
      // Florence's narrow streets leave a smaller connected graph at the full vehicle width.
      if (cityId === "florence") {
        assert.deepEqual([plan.nodes.length, plan.links.length, plan.signals.length], [194, 220, 12]);
      } else {
        assert.ok(plan.signals.length >= 20, `${cityId} has OSM signalised junctions`);
        assert.ok(plan.nodes.length >= 200 && plan.nodes.length <= 1200, `${cityId} road nodes compact: ${plan.nodes.length}`);
        assert.ok(plan.links.length >= 250 && plan.links.length <= 1800, `${cityId} road links compact: ${plan.links.length}`);
      }
      assert.ok(plan.parking.length >= 8, `${cityId} has parking places`);
      assert.ok(plan.depots.length >= 2, `${cityId} has delivery depots`);
      assert.ok(plan.taxiRanks.length >= 4, `${cityId} has taxi ranks`);
      assert.ok(plan.crossings.length >= 30, `${cityId} has OSM pedestrian crossings`);
      assert.ok(plan.links.some((l) => l.oneway), `${cityId} preserves one-way roads`);
      if (cityId === "tokyo") assert.equal(plan.profile.driveSide, "left");
      else assert.equal(plan.profile.driveSide, "right");

      const clearance = stopClearanceIndex(map);
      for (const link of plan.links) {
        const a = plan.nodes[link.from]!.at, b = plan.nodes[link.to]!.at;
        const len = Math.hypot(b[0] - a[0], b[2] - a[2]);
        const steps = Math.max(2, Math.ceil(len / 0.5));
        for (let i = 0; i <= steps; i++) {
          const t = i / steps;
          const x = a[0] + (b[0] - a[0]) * t, z = a[2] + (b[2] - a[2]) * t;
          const hit = clearance.nearestRoad(x, z);
          assert.ok(
            hit && hit.dist <= hit.half,
            `${cityId} edge ${link.from}->${link.to} sample (${x.toFixed(2)}, ${z.toFixed(2)}) leaves carriageway (dist=${hit?.dist.toFixed(2) ?? "inf"} vs half=${hit?.half.toFixed(2) ?? 0})`,
          );
        }
      }
      const parkingLots = map.cover.filter((c) => c.kind === "parking" && (c.rings[0]?.length ?? 0) >= 3).map((c) => c.rings[0]!);
      for (const place of [...plan.parking, ...plan.depots, ...plan.taxiRanks]) {
        for (const spot of place.spots) {
          const hit = clearance.nearestRoad(spot[0], spot[2]);
          const onRoad = Boolean(hit && hit.dist <= hit.half);
          const inLot = place.kind === "surface" && parkingLots.some((ring) => insideRing([spot[0], spot[2]], ring));
          assert.ok(
            onRoad || inLot,
            `${cityId} ${place.id} (${place.kind}) spot (${spot[0].toFixed(2)}, ${spot[2].toFixed(2)}) off carriageway (dist=${hit?.dist.toFixed(2) ?? "inf"} vs half=${hit?.half.toFixed(2) ?? 0})`,
          );
        }
      }
    });
  }

  it("reads traffic profile, drive side and arterial preference from city data without hardcoded city ids in shared modules", () => {
    assert.equal(cityDriveSide("tokyo"), "left");
    assert.equal(cityDriveSide("berlin"), "right");
    assert.equal(cityById("amsterdam").definition.traffic?.preferArterial, false);
    for (const cityId of ["amsterdam", "berlin", "paris", "tokyo", "florence"] as const) {
      const cfg = cityById(cityId).definition.traffic;
      const profile = resolveCityTrafficProfile(cityId);
      assert.ok(cfg && profile, `${cityId} declares traffic config in city.json`);
      assert.equal(profile.carShare, cfg.carShare);
      assert.equal(profile.speedKmh, cfg.speedKmh);
      assert.equal(profile.walkSpeedMs, cfg.walkSpeedMs);
      assert.equal(profile.vanCount, cfg.vanCount);
      assert.equal(profile.taxiCount, cfg.taxiCount);
      assert.equal(profile.signalCycleTicks, cfg.signalCycleTicks);
      assert.equal(profile.signalOpenTicks, cfg.signalOpenTicks);
    }
    const configSource = readFileSync(new URL("./city-traffic-config.ts", import.meta.url), "utf8");
    const trafficSource = readFileSync(new URL("./city-map-traffic.ts", import.meta.url), "utf8");
    const streetLiveSource = readFileSync(new URL("../view/street-live.ts", import.meta.url), "utf8");
    assert.doesNotMatch(configSource, /\b(amsterdam|berlin|paris|tokyo|florence)\b/i);
    assert.doesNotMatch(trafficSource, /city\.id\s*[!=]==\s*["'](amsterdam|berlin|paris|tokyo|florence)["']/);
    assert.doesNotMatch(streetLiveSource, /mapCity\s*[!=]==\s*["'](amsterdam|berlin|paris|tokyo|florence)["']/);
  });

  it("detects a stale baked stopHash and re-filters instead of blindly reusing baked links", () => {
    const map = cityMap("paris");
    const project = validateSociety(registryDocument("society/paris"));
    const scene = cityMapScene(project);
    const stops = collectCityStopObstacles(scene);
    const scale = scene.residentScale ?? 0.7;
    const baked = cityMapFiles("paris")?.traffic;
    const profile = resolveCityTrafficProfile("paris");
    assert.ok(baked && profile);
    assert.ok(stops.boxes.length > 0, "paris has real transit stop obstacles");
    const fresh = unpackBakedTraffic(baked, map, "paris", profile, stops, scale);
    assert.ok(fresh);
    assert.strictEqual(fresh.links, baked.links, "matching stopHash reuses baked links without re-filtering");
    const stale = { ...baked, stopHash: "00000000" };
    assert.notEqual(stale.stopHash, stopObstaclesHash(stops));
    const filtered = unpackBakedTraffic(stale, map, "paris", profile, stops, scale);
    assert.ok(filtered);
    assert.notStrictEqual(filtered.links, stale.links, "mismatched stopHash does not take the fast unchanged-links path");
  });

  it("omits road traffic when behavior forbids cars", () => {
    const plan = buildCityRoadTrafficPlan(cityMap("amsterdam"), cityById("amsterdam"), {
      travelModes: ["walk", "horse", "cart", "boat"],
    });
    assert.equal(plan, null);
  });
});
