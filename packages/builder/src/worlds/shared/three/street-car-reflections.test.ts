import assert from "node:assert/strict";
import { ShaderLib, Vector3, Vector4 } from "three";
import { test } from "vitest";
import { MapTile } from "./map-tile.ts";
import type { SceneLighting } from "./scene-frame.ts";
import { TileOcclusion } from "./tile-occlusion.ts";
import { CarStreet } from "./street-car-reflections.ts";
import { streetCarMaterial } from "./street-car-paint.ts";
import * as closeCar from "./street-car-close.ts";

const wall = (x: number) => [ [x, 0, 0], [x, 0, 4], [x, 6, 4], [x, 0, 0], [x, 6, 4], [x, 6, 0] ].flatMap((point) => [...point, .32, .25, .23, 0, 0, 6, 0]);
const tileAt = (x: number) => new MapTile(1, 0, 0, { flats: new Float32Array(), facades: new Float32Array(wall(x)) });
const day: SceneLighting = { gain: [1, 1, 1], glow: 0 };

test("paint follows the nearest real facades, including a replacement tile at the same eye", () => {
  const view = new TileOcclusion(), probe = new CarStreet(), eye = new Vector3(0, .66, 0);
  const tiles = Array.from({ length: 16 }, (_, i) => ({ tile: tileAt(16 - i), flats: [], facades: [] }));
  for (const { tile } of tiles) view.capture(tile, tile.take()!);
  probe.update(eye, day, tiles, view);
  const { carWalls, carEaves, carCount, carSky } = probe.uniforms;
  assert.equal(carCount.value, 12);
  assert.deepEqual([...carWalls.value.slice(0, 4)], [1, 0, 0, 4]);
  assert.equal(carWalls.value[44], 12);
  assert.equal(carEaves.value[0], 6);
  const tile = tileAt(-.5);
  view.capture(tile, tile.take()!);
  tiles[15] = { tile, flats: [], facades: [] };
  probe.update(eye, day, tiles, view);
  assert.equal(carWalls.value[0], -.5);
  const light = carSky.value.x;
  probe.update(eye, { ...day, glow: 1 }, tiles, view);
  assert.ok(carSky.value.x < light);
  probe.update(eye, day, [], view);
  assert.equal(carCount.value, 0);
});

test("glass and body use the city's shade, weather and lamp positions at both distances", () => {
  const street = new CarStreet().uniforms;
  const night = { lightMap: { value: null }, sunShadowMap: { value: null } };
  const uniforms = { eye: { value: new Vector3() }, light: { value: new Vector4() }, plate: { value: new Vector4() }, depth: { value: [0, 1, -2] }, night, street };
  for (const close of [undefined, closeCar]) for (const glass of [false, true]) {
    const shader = { uniforms: {}, vertexShader: ShaderLib.physical.vertexShader, fragmentShader: ShaderLib.physical.fragmentShader };
    const material = streetCarMaterial(null, uniforms, glass, close);
    material.onBeforeCompile(shader as never, null as never);
    assert.match(shader.vertexShader, /sunVertex\(mvPosition.xyz\)/);
    assert.match(shader.fragmentShader, /carMirror\(uCarEye-vViewPosition/);
    assert.match(shader.fragmentShader, /sunShadowAt\(max\(dot\(normal,sunDir/);
    assert.match(shader.fragmentShader, /sourcesAt\(p.xz/);
    assert.match(shader.fragmentShader, /carSky.w\*carSurface.z/);
    material.dispose();
  }
});
