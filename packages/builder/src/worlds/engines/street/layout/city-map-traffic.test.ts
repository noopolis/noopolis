import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "vitest";
import { cityMap } from "./city-map-data.ts";
import { cityById } from "./city-registry.ts";
import { buildCityRoadTrafficPlan } from "./city-map-traffic.ts";
import { cityDriveSide } from "./city-traffic-config.ts";

describe("city-map-traffic", () => {
  for (const cityId of ["amsterdam", "berlin", "paris", "tokyo", "florence"] as const) {
    it(`extracts a strongly connected road network, parking, signals and crossings for ${cityId}`, () => {
      const plan = buildCityRoadTrafficPlan(cityMap(cityId), cityById(cityId), undefined);
      assert.ok(plan, `${cityId} produces a road traffic plan`);
      assert.ok(plan.nodes.length >= 200 && plan.nodes.length <= 1200, `${cityId} road nodes compact: ${plan.nodes.length}`);
      assert.ok(plan.links.length >= 250 && plan.links.length <= 1800, `${cityId} road links compact: ${plan.links.length}`);
      assert.ok(plan.parking.length >= 8, `${cityId} has parking places`);
      assert.ok(plan.depots.length >= 2, `${cityId} has delivery depots`);
      assert.ok(plan.taxiRanks.length >= 4, `${cityId} has taxi ranks`);
      assert.ok(plan.signals.length >= 20, `${cityId} has OSM signalised junctions`);
      assert.ok(plan.crossings.length >= 30, `${cityId} has OSM pedestrian crossings`);
      assert.ok(plan.links.some((l) => l.oneway), `${cityId} preserves one-way roads`);
      if (cityId === "tokyo") assert.equal(plan.profile.driveSide, "left");
      else assert.equal(plan.profile.driveSide, "right");
    });
  }

  it("reads drive side and arterial preference from city data without hardcoded city ids in shared modules", () => {
    assert.equal(cityDriveSide("tokyo"), "left");
    assert.equal(cityDriveSide("berlin"), "right");
    assert.equal(cityById("amsterdam").definition.traffic?.preferArterial, false);
    const trafficSource = readFileSync(new URL("./city-map-traffic.ts", import.meta.url), "utf8");
    const streetLiveSource = readFileSync(new URL("../view/street-live.ts", import.meta.url), "utf8");
    assert.doesNotMatch(trafficSource, /city\.id\s*[!=]==\s*["'](amsterdam|berlin|paris|tokyo|florence)["']/);
    assert.doesNotMatch(streetLiveSource, /mapCity\s*[!=]==\s*["'](amsterdam|berlin|paris|tokyo|florence)["']/);
  });

  it("omits road traffic when behavior forbids cars", () => {
    const plan = buildCityRoadTrafficPlan(cityMap("amsterdam"), cityById("amsterdam"), {
      travelModes: ["walk", "horse", "cart", "boat"],
    });
    assert.equal(plan, null);
  });
});
