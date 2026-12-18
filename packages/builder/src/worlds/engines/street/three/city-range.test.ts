import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { finishSteps } from "../../../core/index.ts";
import { sceneCamera } from "../../../shared/layout/index.ts";
import { Surface, terrainGroundFloats } from "../../../shared/three/index.ts";
import { cityById } from "../layout/city-registry.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityBackdrop, cityBackdropSteps } from "./city-backdrop.ts";

for (const id of ["rome", "athens", "pompeii", "florence"]) {
  test(id + " allows 3.6 by 3 km of travel with ground beyond all four stops", () => {
    const map = cityMap(id), prep = cityBackdropSteps(map, new Set());
    if (map.horizon) assert.ok(!prep.next().done, "regional terrain yields during opening");
    const backdrop = finishSteps(prep);
    const [l, r, n, f] = backdrop.extent ?? map.bounds;
    assert.ok((r - l) * CITY_UNIT >= 3600 && (f - n) * CITY_UNIT >= 3000);
    const orbitPan = { x: 0, y: 0 }, pose = { yaw: 0, tilt: 1, zoom: 1, orbitPan };
    const camera = () => sceneCamera(map.bounds, 12, pose, 1280, 800);
    pose.zoom = .5 * sceneCamera([l, r, n, f], 12, pose, 1280, 800).fit / camera().fit;
    assert.ok(1280 / camera().scale * CITY_UNIT > 7200);
    const ground = backdrop.horizon?.();
    assert.ok(ground && ground.reach > 20000);
    assert.equal(ground, backdrop.horizon?.());
    if (id !== "rome" && id !== "athens") return;
    const { project } = cityById(id).projection;
    const river = id === "rome" ? project(41.902, 12.4665) : project(37.9680512, 23.7350667);
    const hill = id === "rome" ? project(41.8913, 12.4615) : project(37.9819, 23.7432);
    const survey = map.horizon!;
    assert.equal(survey.features, undefined);
    assert.ok(pointInRing(river, survey.river!));
    assert.ok(!pointInRing(hill, survey.river!));
    const [x0, x1, z0, z1] = survey.bounds;
    const c = Math.round((hill[0] - x0) * (survey.cols - 1) / (x1 - x0));
    const row = Math.round((hill[1] - z0) * (survey.rows - 1) / (z1 - z0));
    assert.ok(survey.heights[row * survey.cols + c]! * CITY_UNIT > (id === "rome" ? 50 : 160));
    const v = ground.vertices;
    let wet = false;
    for (let i = 0; i < v.length; i += terrainGroundFloats * 3) {
      if (v[i + 6] !== Surface.water) continue;
      const j = i + terrainGroundFloats, k = j + terrainGroundFloats;
      if (pointInRing(river, [[v[i]!, v[i + 2]!], [v[j]!, v[j + 2]!], [v[k]!, v[k + 2]!]])) {
        wet = true;
        break;
      }
    }
    assert.ok(wet, "the surveyed reach is covered by water triangles");
  });
}

test("Amsterdam keeps its existing bounds and pays for no horizon pass", () => {
  const backdrop = cityBackdrop(cityMap("amsterdam"), new Set());
  assert.equal(backdrop.extent, undefined);
  assert.equal(backdrop.horizon, undefined);
});

test("fields taper to one plain before the mesh extends beyond Pompeii", () => {
  const map = cityMap("pompeii");
  const vertices = cityBackdrop(map, new Set()).horizon!()!.vertices;
  const [, east, , south] = map.horizon!.bounds;
  const colours = new Set<string>();
  for (let i = 0; i < vertices.length; i += terrainGroundFloats) {
    if (vertices[i + 2] === south && vertices[i]! > 0 && vertices[i]! <= east) colours.add(vertices.subarray(i + 3, i + 6).join());
  }
  assert.equal(colours.size, 1, "individual fields would stretch into long stripes");
});
