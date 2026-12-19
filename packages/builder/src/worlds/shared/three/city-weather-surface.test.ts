import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { cityMesh } from "./city-mesh.ts";
import { streetWeatherSurface, streetWeatherSurfaceInSteps, type WeatherCity } from "./city-weather-surface.ts";

describe("streetWeatherSurfaceInSteps", () => {
  test("yields between face batches on large meshes and matches synchronous streetWeatherSurface", () => {
    const mesh = cityMesh();
    for (let i = 0; i < 2000; i++) {
      const x = (i % 50) * 4, z = Math.floor(i / 50) * 4;
      mesh.box(x, 0, z, 2, 3, 2, "#c87a52");
    }
    const city: WeatherCity = {
      bounds: [-10, 210, -10, 170],
      mesh,
      buildings: new Map(),
    };
    const steps = streetWeatherSurfaceInSteps(city);
    let yields = 0;
    let stepped;
    for (;;) {
      const next = steps.next();
      if (next.done) { stepped = next.value; break; }
      yields++;
    }
    assert.ok(yields >= 3, `expected >= 3 yields for ${mesh.faces.length} faces (got ${yields})`);
    const sync = streetWeatherSurface(city);
    assert.equal(stepped.height, sync.height);
    assert.equal(stepped.ground, sync.ground);
    for (const [x, z] of [[0, 0], [40, 40], [100, 80], [205, 165]] as const) {
      assert.equal(stepped.roofAt(x, z), sync.roofAt(x, z));
      assert.equal(stepped.groundAt(x, z), sync.groundAt(x, z));
    }
  });

  test("lays the weather over weatherBounds when a district was added past the bounds", () => {
    const mesh = cityMesh();
    mesh.box(0, 0, 0, 2, 3, 2, "#c87a52");
    const city: WeatherCity = { bounds: [-10, 210, -10, 400], weatherBounds: [-10, 210, -10, 170], mesh, buildings: new Map() };
    assert.deepEqual(streetWeatherSurface(city).bounds, [-10, 210, -10, 170]);
    assert.deepEqual(streetWeatherSurface({ ...city, weatherBounds: undefined }).bounds, [-10, 210, -10, 400]);
  });
});
