import assert from "node:assert/strict";
import { test } from "vitest";
import { CITY_UNIT } from "@noopolis/model";
import { sceneCamera } from "../../../shared/layout/index.ts";
import { Surface, terrainGroundFloats } from "../../../shared/three/index.ts";
import { cityById } from "../layout/city-registry.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { cityMap } from "../layout/city-map-data.ts";
import { cityBackdrop } from "./city-backdrop.ts";

function preparedHorizon(backdrop: ReturnType<typeof cityBackdrop>) {
  while (!backdrop.horizon?.() && !backdrop.tiles.prepare?.()) { /* step regional horizon */ }
  return backdrop.horizon?.() ?? null;
}

for (const id of ["rome", "athens", "pompeii", "florence"]) {
  test(id + " allows 3.6 by 3 km of travel with ground beyond all four stops", () => {
    const map = cityMap(id), backdrop = cityBackdrop(map, new Set());
    if (map.horizon) {
      assert.equal(backdrop.horizon?.(), null, "first draw is not blocked by regional terrain");
      assert.equal(backdrop.tiles.prepare?.(), false, "regional terrain yields during preparation");
    }
    const [l, r, n, f] = backdrop.extent ?? map.bounds;
    assert.ok((r - l) * CITY_UNIT >= 3600 && (f - n) * CITY_UNIT >= 3000);
    const orbitPan = { x: 0, y: 0 }, pose = { yaw: 0, tilt: 1, zoom: 1, orbitPan };
    const camera = () => sceneCamera(map.bounds, 12, pose, 1280, 800);
    pose.zoom = .5 * sceneCamera([l, r, n, f], 12, pose, 1280, 800).fit / camera().fit;
    assert.ok(1280 / camera().scale * CITY_UNIT > 7200);
    const ground = preparedHorizon(backdrop);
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
    const v = ground.vertices.read();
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
  const vertices = preparedHorizon(cityBackdrop(map, new Set()))!.vertices.read();
  const [, east, , south] = map.horizon!.bounds;
  const colours = new Set<string>();
  for (let i = 0; i < vertices.length; i += terrainGroundFloats) {
    if (vertices[i + 2] === south && vertices[i]! > 0 && vertices[i]! <= east) colours.add(vertices.subarray(i + 3, i + 6).join());
  }
  assert.equal(colours.size, 1, "individual fields would stretch into long stripes");
});

test("Rome has no inland sea and Athens sea posts share one physical level", () => {
  assert.ok(!cityMap("rome").horizon!.biomes.includes(1));
  const sea = cityMap("athens").horizon!;
  assert.ok(sea.biomes.includes(1));
  sea.biomes.forEach((v, i) => {
    if (v === 1) assert.ok(Math.abs(sea.heights[i]! * CITY_UNIT + 44) < 1e-4);
  });
});

for (const id of ["rome", "athens", "pompeii"]) {
  test(id + " fades to a single level and bounded perimeter haze before the survey stops", () => {
    const map = cityMap(id), hz = map.horizon!;
    const [l, r, n, f] = hz.bounds;
    const v = preparedHorizon(cityBackdrop(map, new Set()))!.vertices.read();
    const edge = new Map<string, [number, number, number]>(), reflections = new Set<number>();
    for (let i = 0; i < v.length; i += terrainGroundFloats) {
      const x = v[i]!, z = v[i + 2]!;
      if (v[i + 6]! < 0) reflections.add(v[i + 6]!);
      if (x > l + 1 && x < r - 1 && z > n + 1 && z < f - 1) continue;
      assert.equal(v[i + 6], Surface.grass);
      assert.ok(Math.abs((v[i + 1]! - .3) * CITY_UNIT - (id === "athens" ? -44 : 0)) < 1e-4);
      edge.set(v.subarray(i + 3, i + 7).join(), [v[i + 3]!, v[i + 4]!, v[i + 5]!]);
    }
    const coastal = hz.biomes.includes(1);
    assert.equal(edge.size, coastal ? 2 : 1);
    if (coastal) {
      // Coastal horizons fade land to olive-grey haze and open sea to coastal blue mist (b > r).
      const colors = [...edge.values()];
      assert.equal(colors.filter(([cr, , cb]) => cb > cr).length, 1, "one sea-mist perimeter colour");
      assert.equal(colors.filter(([cr, , cb]) => cr >= cb).length, 1, "one land-haze perimeter colour");
    }
    assert.ok(reflections.size > 20, "water reflections must fade between survey posts");
  });
}

test("the Sarno uses the projected banks, not alternating water triangles in the field grid", () => {
  const map = cityMap("pompeii"), hz = map.horizon!;
  assert.ok(hz.river && pointInRing([600, 450], hz.river));
  const v = preparedHorizon(cityBackdrop(map, new Set()))!.vertices.read();
  const cells = (hz.rows - 1) * (hz.cols - 1) * 6 * terrainGroundFloats;
  let channel = 0;
  for (let i = 0; i < v.length; i += terrainGroundFloats) {
    if (v[i]! < 0 || v[i + 6] !== Surface.water) continue;
    assert.ok(i >= cells);
    channel++;
  }
  assert.ok(channel > 0);
});
