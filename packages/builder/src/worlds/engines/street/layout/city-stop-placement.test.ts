// Verifies across all five real cities that every furnished transit stop (shelter, platform, pole)
// and waiting point sits clear of road carriageways, tram/rail tracks, crossings, water and ground-level
// buildings, faces its served lane and remains within boarding reach.
import assert from "node:assert/strict";
import { describe, test } from "vitest";
import type { Society } from "@noopolis/model";
import {
  amsterdamSociety, berlinSociety, florenceSociety, parisSociety, tokyoSociety,
} from "../../../../simulation/catalog/index.ts";
import { cityMap } from "./city-map-data.ts";
import { RESIDENT_SCALE, WALK_Y } from "./city-map-levels.ts";
import { cityMapScene } from "./city-map-scene.ts";
import { auditSceneStops } from "./city-stop-audit.ts";
import { resolveRealTransitStops } from "./city-stop-real.ts";
import { resolveCityTransit } from "./city-transit-hubs.ts";
import { furnishPlacedStop } from "./street-transit-furniture.ts";
import { furnishTransitInSteps } from "./street-transit-world.ts";

interface CityCase {
  id: string;
  label: string;
  make: () => Society;
  minStops: number;
}

const CITIES: readonly CityCase[] = [
  { id: "amsterdam", label: "Amsterdam (real transit)", make: amsterdamSociety, minStops: 40 },
  { id: "berlin", label: "Berlin (real transit)", make: berlinSociety, minStops: 70 },
  { id: "florence", label: "Florence (real transit)", make: florenceSociety, minStops: 60 },
  { id: "paris", label: "Paris (real transit)", make: parisSociety, minStops: 140 },
  { id: "tokyo", label: "Tokyo (real transit)", make: tokyoSociety, minStops: 25 },
];

describe("real-city transit stop placement clearance", () => {
  for (const c of CITIES) {
    test(`${c.label}: every stop sits clear of roads, rails, buildings, water and crossings within boarding reach`, () => {
      const project = c.make();
      const map = cityMap(c.id);
      const scene = cityMapScene(project, true, false);
      const audit = auditSceneStops(map, scene);
      assert.ok(audit.total >= c.minStops, `${c.label}: expected >= ${c.minStops} stops (got ${audit.total})`);
      assert.deepEqual(audit.violations, [], `${c.label} stop violations: ${JSON.stringify(audit.violations)}`);

      // For real transit cities, every surface bus/tram stop has a clean sidewalk waiting pose facing its line.
      const real = resolveCityTransit(project);
      if (real) {
        const resolved = resolveRealTransitStops(map, real, RESIDENT_SCALE);
        for (const stop of resolved.stops) {
          if (stop.mode !== "bus" && stop.mode !== "tram") continue;
          const { center, facing, ride } = stop.placement;
          const dx = ride[0] - center[0], dz = ride[1] - center[1];
          const dist = Math.hypot(dx, dz) || 1;
          const facingDot = (facing[0] * dx + facing[1] * dz) / dist;
          assert.ok(facingDot > 0.1, `${stop.key} should face its vehicle lane (dot=${facingDot.toFixed(2)})`);
        }
        for (const line of real.lines) {
          if (line.underground || (line.mode !== "bus" && line.mode !== "tram")) continue;
          const poses = resolved.stopPoses.get(`line-${line.id}`);
          for (const stop of line.stops) {
            assert.ok(poses?.has(stop.id), `${c.label} missing waiting pose for ${line.id}/${stop.id}`);
          }
        }
      }
    });
  }

  test("legacy bus/tram circuits in Amsterdam and Berlin also place all stops cleanly (including Johanna's Centrum stop)", () => {
    for (const [id, make] of [["amsterdam", amsterdamSociety], ["berlin", berlinSociety]] as const) {
      const project = make();
      project.liveSession = { speed: 60, publicTransport: { buses: {}, rail: { mode: "tram" } } };
      const map = cityMap(id);
      const scene = cityMapScene(project, true, false);
      const audit = auditSceneStops(map, scene);
      assert.ok(audit.total >= 8, `${id} legacy stops: ${audit.total}`);
      assert.deepEqual(audit.violations, [], `${id} legacy violations: ${JSON.stringify(audit.violations)}`);
    }
  });

  test("auditSceneStops catches a stop placed directly onto an Amsterdam tram track", () => {
    const project = amsterdamSociety();
    const map = cityMap("amsterdam");
    const scene = cityMapScene(project, false, false);
    const tram = map.rails.find((r) => r.kind === "tram" && r.points.length >= 2)!;
    const onRail = tram.points[0]!;
    const walk: [number, number, number] = [onRail[0], WALK_Y, onRail[1]];
    furnishPlacedStop(scene.mesh, onRail, [1, 0], walk, walk, "bus", "shelter", RESIDENT_SCALE, "@station/bus/bad-test");
    const audit = auditSceneStops(map, scene);
    assert.equal(audit.total, 1);
    assert.equal(audit.violations.length, 1);
    assert.ok(audit.violations[0]!.reasons.includes("tram"), `expected tram violation, got ${JSON.stringify(audit.violations[0])}`);
  });

  test("auditSceneStops catches a stop on a tree trunk and a stop connector cutting through a building", () => {
    const project = florenceSociety();
    const map = cityMap("florence");
    const scene = cityMapScene(project, false, false);
    const tree = map.trees[0]!;
    const treeWalk: [number, number, number] = [tree[0], WALK_Y, tree[1]];
    furnishPlacedStop(scene.mesh, tree, [1, 0], treeWalk, treeWalk, "bus", "pole", RESIDENT_SCALE, "@stop/bus/tree-test");

    const building = map.buildings.find((b) => !b.outline && !b.hidden && b.base < 2 && (b.rings[0]?.length ?? 0) >= 3)!;
    const [l, r, n, f] = building.box;
    const midZ = (n + f) / 2;
    const a: [number, number, number] = [l - 2, WALK_Y, midZ];
    const b: [number, number, number] = [r + 2, WALK_Y, midZ];
    const stopId = "bus/cut-test";
    (scene.streetPaths.stops.bus ??= []).push({ id: stopId, walk: b, ride: b });
    scene.streetPaths.walk.link(a, b, "sidewalk", "walk/sidewalk/" + stopId);

    const audit = auditSceneStops(map, scene);
    const treeViolation = audit.violations.find((v) => v.id === "@stop/bus/tree-test");
    const connViolation = audit.violations.find((v) => v.id === "walk/sidewalk/" + stopId);
    assert.ok(treeViolation?.reasons.includes("tree"), `expected tree violation, got ${JSON.stringify(audit.violations)}`);
    assert.ok(connViolation?.reasons.includes("connector"), `expected connector violation, got ${JSON.stringify(audit.violations)}`);
  });

  test("furnishTransitInSteps yields every 4 real stops in Florence to stay within main-thread frame slices", () => {
    const project = florenceSociety();
    const map = cityMap("florence");
    const real = resolveCityTransit(project);
    assert.ok(real);
    const resolved = resolveRealTransitStops(map, real, RESIDENT_SCALE);
    const scene = cityMapScene(project, false, false);
    const steps = furnishTransitInSteps(scene, project, undefined, resolved);
    let yields = 0;
    while (!steps.next().done) yields++;
    const minStopYields = Math.floor((resolved.stops.length - 1) / 4);
    assert.ok(yields >= minStopYields, `expected >= ${minStopYields} yields for ${resolved.stops.length} Florence stops (got ${yields})`);
  });
});
