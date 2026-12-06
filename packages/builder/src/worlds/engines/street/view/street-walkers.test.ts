import assert from "node:assert/strict";
import { describe, it } from "vitest";
import { cityHome, validateSociety } from "@noopolis/model";
import { amsterdamSociety } from "../../../../simulation/catalog/index.ts";
import { sceneCamera } from "../../../shared/layout/scene-camera.ts";
import { cityMapScene } from "../layout/city-map-scene.ts";
import { countRecordedCohortWalkers } from "./street-live.ts";
import { createStreetWalkers } from "./street-walkers.ts";

describe("street walkers LOD and crowd assembly", () => {
  const project = validateSociety(amsterdamSociety());
  const city = cityMapScene(project, false, false);
  const walkers = createStreetWalkers(city, project);

  it("draws walkers as far dots at 100% and 400% zoom and as 3D robots at 2000% zoom", () => {
    const cam100 = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1280, 800);
    const cam400 = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 4, orbitPan: { x: 0, y: 0 } }, 1280, 800);
    const cam2000 = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 20, orbitPan: { x: 0, y: 0 } }, 1280, 800);

    const sampleCrowd = { at: { "dam-square": 40 }, travelling: 600 };
    const at100 = walkers.prepare({
      camera: cam100, walkers: [], crowd: sampleCrowd, recordedCohortMoving: 0, renderTick: 100, overlay: undefined, selectedId: null,
    });
    assert.ok(at100.drawnWalkers > 200, `expected >200 drawn walkers at 100% (got ${at100.drawnWalkers})`);
    assert.equal(at100.drawnDots, at100.drawnWalkers);
    assert.equal(at100.drawnRobots, 0);
    assert.ok(at100.dots && at100.dots.count === at100.drawnDots);

    const at400 = walkers.prepare({
      camera: cam400, walkers: [], crowd: sampleCrowd, recordedCohortMoving: 0, renderTick: 100, overlay: undefined, selectedId: null,
    });
    assert.ok(at400.drawnDots > 0, `expected dots at 400% (got ${at400.drawnDots})`);
    assert.equal(at400.drawnRobots, 0);
    assert.ok(at400.drawnWalkers < at100.drawnWalkers, "view culling drops off-screen walkers when zoomed in");

    const at2000 = walkers.prepare({
      camera: cam2000, walkers: [], crowd: { at: {}, travelling: 2000 }, recordedCohortMoving: 0, renderTick: 100, overlay: undefined, selectedId: null,
    });
    assert.equal(at2000.drawnDots, 0, "no far dots at 2000% zoom");
    assert.equal(at2000.drawnRobots, at2000.drawnWalkers);
  });

  it("handles 5,000 crowd dots within a few milliseconds", () => {
    const cam100 = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1280, 800);
    // Warm lazy index first.
    walkers.prepare({
      camera: cam100, walkers: [], crowd: { at: {}, travelling: 5000 }, recordedCohortMoving: 0, renderTick: 10, overlay: undefined, selectedId: null,
    });
    const start = performance.now();
    const res = walkers.prepare({
      camera: cam100, walkers: [], crowd: { at: {}, travelling: 5000 }, recordedCohortMoving: 0, renderTick: 11, overlay: undefined, selectedId: null,
    });
    const elapsed = performance.now() - start;
    assert.ok(res.drawnDots > 3000, `expected >3000 dots in overview (got ${res.drawnDots})`);
    assert.ok(elapsed < 25, `5,000-dot assembly took ${elapsed.toFixed(2)} ms`);
  });

  it("draws far dots for riders inside vehicles using passenger lists and numeric rider counts", () => {
    const cam100 = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1280, 800);
    const res = walkers.prepare({
      camera: cam100,
      walkers: [],
      vehicles: [
        { id: "tram-1", mode: "tram", at: [0, 0.35, 0], heading: 0, scale: 0.7, passengers: ["day-workers-planner.1"], riderCount: 12 },
        { id: "car-1", mode: "drive", at: [10, 0.35, 5], heading: 0, scale: 0.7, driver: project.people[0]!.id, parked: false },
      ],
      crowd: undefined,
      recordedCohortMoving: 0,
      renderTick: 0,
      overlay: undefined,
      selectedId: null,
    });
    assert.equal(res.drawnDots, 13, "12 tram riders + 1 moving car driver drawn as far dots");
    assert.equal(res.drawnWalkers, 13);
    assert.equal(res.drawnRobots, 0);
  });

  it("subtracts moving recorded cohort drivers once (not twice) from pedestrian crowd placement", () => {
    const cam100 = sceneCamera(city.bounds, city.height, { ...cityHome, zoom: 1, orbitPan: { x: 0, y: 0 } }, 1280, 800);
    // 40 moving recorded cohort road drivers + 10 moving recorded cohort walkers + 50 unrecorded walkers
    // -> travelling = 100, byProfile = { car: 25, van: 8, taxi: 7, walk: 60 }.
    const agents = [
      ...Array.from({ length: 25 }, (_, i) => ({ id: `rush-drivers.${i}`, moving: true, mode: "car" })),
      ...Array.from({ length: 8 }, (_, i) => ({ id: `delivery-vans.${i}`, moving: true, mode: "van" })),
      ...Array.from({ length: 7 }, (_, i) => ({ id: `city-taxis.${i}`, moving: true, mode: "taxi" })),
      ...Array.from({ length: 10 }, (_, i) => ({ id: `commuters.${i}`, moving: true, mode: "walk" })),
      { id: "named-walker", moving: true, mode: "walk" },
    ];
    const recordedCohortMoving = countRecordedCohortWalkers(agents);
    assert.equal(recordedCohortMoving, 10, "excludes moving car/van/taxi cohort drivers from recordedCohortMoving");
    const crowd = { at: {}, travelling: 100, byProfile: { car: 25, van: 8, taxi: 7, walk: 60 } };
    const actual = walkers.prepare({
      camera: cam100, walkers: [], crowd, recordedCohortMoving, renderTick: 100, overlay: undefined, selectedId: null,
    });
    const doubleSubtracted = walkers.prepare({
      camera: cam100, walkers: [], crowd, recordedCohortMoving: 50, renderTick: 100, overlay: undefined, selectedId: null,
    });
    assert.ok(
      actual.drawnWalkers > doubleSubtracted.drawnWalkers + 20,
      `moving cohort drivers are subtracted once, not twice (${actual.drawnWalkers} vs double-subtracted ${doubleSubtracted.drawnWalkers})`,
    );
  });
});
