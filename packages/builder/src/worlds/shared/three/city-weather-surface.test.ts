import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { publicWaitingBays, StreetGraph } from "../layout/index.ts";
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

  test("shares the stepped surface index so publicWaitingBays skips synchronous re-indexing", () => {
    const mesh = cityMesh();
    mesh.box(0, -1, 0, 20, 1, 20, "#999999");
    let faceReads = 0;
    const trackedFaces = new Proxy(mesh.faces, {
      get(target, prop, receiver) {
        if (typeof prop === "string" && /^\d+$/.test(prop)) faceReads++;
        return Reflect.get(target, prop, receiver);
      },
    });
    const trackedMesh = { faces: trackedFaces };
    const walk = new StreetGraph();
    walk.link([-4, 0, 0], [4, 0, 0], "sidewalk");
    const city = {
      bounds: [-12, 12, -12, 12] as [number, number, number, number],
      mesh: trackedMesh,
      buildings: new Map(),
      streetPaths: { walk },
    };
    const steps = streetWeatherSurfaceInSteps(city);
    while (!steps.next().done) { /* finish stepped indexing */ }
    const readsAfterWeather = faceReads;
    assert.ok(readsAfterWeather > 0, "weather preparation indexed mesh faces");
    const bays = publicWaitingBays(city, [-4, 0, 0]);
    const first = bays.next();
    assert.ok(!first.done && first.value.length > 0, "waiting bays found on the shared surface");
    assert.equal(faceReads, readsAfterWeather, "publicWaitingBays reused the stepped surface index without scanning faces");
  });

  test("lays the weather over weatherBounds when a district was added past the bounds", () => {
    const mesh = cityMesh();
    mesh.box(0, 0, 0, 2, 3, 2, "#c87a52");
    const city: WeatherCity = { bounds: [-10, 210, -10, 400], weatherBounds: [-10, 210, -10, 170], mesh, buildings: new Map() };
    assert.deepEqual(streetWeatherSurface(city).bounds, [-10, 210, -10, 170]);
    assert.deepEqual(streetWeatherSurface({ ...city, weatherBounds: undefined }).bounds, [-10, 210, -10, 400]);
  });
});
