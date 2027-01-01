import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { launchChrome } from "../../../../scripts/chrome-driver.ts";
import type { pinCinematicLighting, pinLook, pinQuality } from "../../core/index.ts";
import type { eyeCamera } from "../layout/index.ts";
import type { MapTile } from "./map-tile.ts";
import type { SceneFrame } from "./scene-frame.ts";
import type { sceneRenderer } from "./scene-renderer.ts";

// Two masonry panels at the waterline, with a gap between them. Compare the
// red and blue channels below the join, where only the water can show them.
function sample(make: typeof sceneRenderer, Tile: typeof MapTile, cinematic: typeof pinCinematicLighting, quality: typeof pinQuality) {
  quality("high");
  const canvas = document.createElement("canvas"), renderer = make(canvas)!;
  const gl = canvas.getContext("webgl2")!;
  const w = 321, h = 181, scale = 24, level = -.53;
  const quad = [0, 1, 2, 0, 2, 3];
  const panel = (x: number, red: number) => quad.flatMap(i => [
    x + (i === 1 || i === 2 ? 1 : -1), level + (i < 2 ? 0 : 2), 0, red, .06, 1 - red,
  ]);
  const ground = new Float32Array(quad.flatMap(i => [i === 1 || i === 2 ? 20 : -20, level, i < 2 ? -20 : 20, .16, .30, .29, 1]));
  const tile = new Tile(0, 0, 0, { ground, flats: new Float32Array([...panel(-2, .95), ...panel(2, .05)]) });
  const scene: SceneFrame = {
    view: { w, h, scale, ox: w / 2, oy: h / 2 + level * scale * .96, right: [1, 0, 0], down: [0, -.96, .28], front: [0, .28, .96] },
    reach: 100, ratio: 1, lighting: { gain: [1, 1, 1], glow: 0, sun: {
      direction: [0, 1, 0], shadowDirection: [0, 1, 0], elevation: 90, azimuth: 0, color: [0, 0, 0], ambient: [1, 1, 1],
      shadowStrength: 0, golden: 0, blueHour: 0, exposure: 1, skyTint: [.4, .55, .7],
    } },
    base: null, traffic: [], layers: [], atmosphere: null, districts: null,
    backdrop: { tiles: [{ tile, flats: [], facades: [] }], released: [], ghosts: null, sunken: { layer: 0, lift: .83 },
      streetSurface: { waterY: level, waterLayer: 0, quayGreen: .2, dutchBrick: true } },
  };
  const results = [];
  const levelView = scene.view;
  for (const film of [true, false]) for (const ratio of [1, 1.25, 1.5]) {
    scene.view = levelView;
    cinematic(film);
    scene.ratio = ratio;
    renderer.paint(scene);
    const { width, height } = canvas, pixels = new Uint8Array(width * height * 4);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    const tint = (x: number, y: number) => {
      const col = Math.floor(width * (.5 + x / w)), row = Math.floor(height * (.5 - y / h));
      const i = (row * width + col) * 4;
      return pixels[i]! - pixels[i + 2]!;
    };
    const contrast = (y: number) => tint(-48, y) - tint(48, y);
    const shallow = { real: contrast(-12), join: contrast(3), reflection: contrast(22), beyond: contrast(65) };
    scene.view = { ...levelView, oy: h / 2 + level * scale * .6, down: [0, -.6, .8], front: [0, .8, .6] };
    renderer.paint(scene);
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    results.push({ film, ratio, error: gl.getError(), ...shallow, steep: contrast(12) });
  }
  renderer.dispose();
  return results;
}

test("quay reflections start below the actual panels in both the supersampled scene and native Builder", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT,
}, async t => {
  const { build } = await import("esbuild");
  const bundle = await build({ stdin: { contents: `
    import {sceneRenderer} from "./scene-renderer.ts";
    import {MapTile} from "./map-tile.ts";
    import {pinCinematicLighting,pinLook,pinQuality} from "../../core/index.ts";
    pinLook("current"); // film light belongs to this look
    window.sample = () => (${sample.toString()})(sceneRenderer, MapTile, pinCinematicLighting, pinQuality);
  `, resolveDir: fileURLToPath(new URL(".", import.meta.url)) }, bundle: true, write: false, logLevel: "silent" });
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  const results = await page.evaluate<ReturnType<typeof sample>>("window.sample()");
  for (const result of results) {
    const scenario = JSON.stringify(result);
    expect(result.error, scenario).toBe(0);
    expect(result.real, scenario).toBeGreaterThan(200);
    expect(result.join, scenario).toBeGreaterThan(40);
    expect(result.reflection, scenario).toBeGreaterThan(40);
    expect(Math.abs(result.beyond), scenario).toBeLessThan(25);
    expect(result.steep, scenario).toBeLessThan(result.reflection * .5);
  }
});

// Pan an orthographic view across narrow waterline stripes when the reflection target
// is smaller than the viewport (e.g. 960px mirror for a 1440px canvas). Whole-pixel
// CSS pans must keep the reflected stripes and contact depth steady.
function panStability(make: typeof sceneRenderer, Tile: typeof MapTile, cinematic: typeof pinCinematicLighting, quality: typeof pinQuality) {
  quality("high");
  cinematic(false);
  const canvas = document.createElement("canvas"), renderer = make(canvas)!;
  const gl = canvas.getContext("webgl2")!;
  const w = 1440, h = 360, scale = 12, level = -.53;
  const quad = [0, 1, 2, 0, 2, 3];
  const stripes: number[] = [];
  for (let s = -16; s < 16; s++) {
    const red = (s & 1) ? .92 : .08;
    const x0 = s * .5, x1 = x0 + .5;
    stripes.push(...quad.flatMap(i => [
      i === 1 || i === 2 ? x1 : x0, level + (i < 2 ? 0 : 4), 0, red, .12, 1 - red,
    ]));
  }
  const ground = new Float32Array(quad.flatMap(i => [i === 1 || i === 2 ? 40 : -40, level, i < 2 ? -40 : 40, .16, .30, .29, 1]));
  const tile = new Tile(0, 0, 0, { ground, flats: new Float32Array(stripes) });
  const baseView = { w, h, scale, ox: w / 2, oy: h / 2 + level * scale * .96, right: [1, 0, 0] as const, down: [0, -.96, .28] as const, front: [0, .28, .96] as const };
  const frame: SceneFrame = {
    view: baseView, reach: 100, ratio: 1, lighting: { gain: [1, 1, 1], glow: 0, sun: {
      direction: [0, 1, 0], shadowDirection: [0, 1, 0], elevation: 90, azimuth: 0, color: [0, 0, 0], ambient: [1, 1, 1],
      shadowStrength: 0, golden: 0, blueHour: 0, exposure: 1, skyTint: [.4, .55, .7],
    } },
    base: null, traffic: [], layers: [], atmosphere: null, districts: null,
    backdrop: { tiles: [{ tile, flats: [], facades: [] }], released: [], ghosts: null, sunken: { layer: 0, lift: .83 },
      streetSurface: { waterY: level, waterLayer: 0, quayGreen: .2, dutchBrick: true } },
  };
  const capture = (dx: number) => {
    frame.view = { ...baseView, ox: baseView.ox + dx };
    renderer.paint(frame);
    const out = new Uint8Array(w * h * 4);
    gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
    return out;
  };
  const a = capture(0), b = capture(7);
  let tail = 0, peak = 0;
  for (let row = Math.floor(h / 2) - 48; row < Math.floor(h / 2) - 4; row++) {
    for (let x = w / 2 - 90; x < w / 2 + 90; x++) {
      const i = (row * w + x) * 4, j = (row * w + x + 7) * 4;
      const d = Math.max(Math.abs(a[i]! - b[j]!), Math.abs(a[i + 1]! - b[j + 1]!), Math.abs(a[i + 2]! - b[j + 2]!));
      if (d >= 8) tail++;
      if (d > peak) peak = d;
    }
  }
  const error = gl.getError();
  renderer.dispose();
  return { error, tail, peak };
}

test("orthographic pans keep reduced-resolution canal reflections steady", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT,
}, async t => {
  const { build } = await import("esbuild");
  const bundle = await build({ stdin: { contents: `
    import {sceneRenderer} from "./scene-renderer.ts";
    import {MapTile} from "./map-tile.ts";
    import {pinCinematicLighting,pinLook,pinQuality} from "../../core/index.ts";
    pinLook("current"); // film light belongs to this look
    window.panSample = () => (${panStability.toString()})(sceneRenderer, MapTile, pinCinematicLighting, pinQuality);
  `, resolveDir: fileURLToPath(new URL(".", import.meta.url)) }, bundle: true, write: false, logLevel: "silent" });
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  const result = await page.evaluate<ReturnType<typeof panStability>>("window.panSample()");
  const context = JSON.stringify(result);
  expect(result.error, context).toBe(0);
  expect(result.tail, context).toBeLessThanOrEqual(4);
  expect(result.peak, context).toBeLessThan(12);
});

// Red paving at street level over a canal, seen by an eye on the bank and by one in a boat below the street. The water
// opening is lifted to the street, so from the boat it lies overhead with the paving.
function fromBoat(make: typeof sceneRenderer, Tile: typeof MapTile, look: typeof pinLook, camera: typeof eyeCamera) {
  look("detailed");
  const canvas = document.createElement("canvas"), renderer = make(canvas)!, gl = canvas.getContext("webgl2")!, w = 320, h = 180;
  const plane = (y: number, color: readonly number[], code: number) => [0, 1, 2, 0, 2, 3].flatMap((i) => [i === 1 || i === 2 ? 60 : -60, y, i < 2 ? -60 : 60, ...color, code]);
  const ground = new Float32Array([...plane(0, [.9, .05, .05], 0), ...plane(-.53, [.16, .30, .29], 1)]);
  const tile = new Tile(0, 0, 0, { ground, layers: [0, 6, 12], flats: new Float32Array(18) });
  const seen = (y: number, tilt: number) => {
    const scene: SceneFrame = {
      view: camera([0, y, 0], 0, tilt, 52, w, h), reach: 100, ratio: 1, lighting: { gain: [1, 1, 1], glow: 0 },
      base: null, traffic: [], layers: [], atmosphere: null, districts: null,
      backdrop: { tiles: [{ tile, flats: [], facades: [] }], released: [], ghosts: null, sunken: { layer: 1, lift: .53 },
        streetSurface: { waterY: -.53, waterLayer: 1, quayGreen: .2, dutchBrick: true } },
    };
    for (let i = 0; i < 3; i++) renderer.paint(scene);
    const { width, height } = canvas, out = new Uint8Array(4);
    const at = (share: number) => { gl.readPixels(width >> 1, Math.floor(height * share), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, out); return [...out]; };
    return { above: at(.95), below: at(.05) };
  };
  const result = { bank: seen(1, .3), boat: seen(-.2, 0), error: gl.getError() };
  renderer.dispose();
  look(null);
  return result;
}

test("from a boat the water draws and the paving is no ceiling", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT,
}, async t => {
  const { build } = await import("esbuild");
  const bundle = await build({ stdin: { contents: `
    import {sceneRenderer} from "./scene-renderer.ts";
    import {MapTile} from "./map-tile.ts";
    import {pinLook} from "../../core/index.ts";
    import {eyeCamera} from "../layout/index.ts";
    window.boat = () => (${fromBoat.toString()})(sceneRenderer, MapTile, pinLook, eyeCamera);
  `, resolveDir: fileURLToPath(new URL(".", import.meta.url)) }, bundle: true, write: false, logLevel: "silent" });
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  const { bank, boat, error } = await page.evaluate<ReturnType<typeof fromBoat>>("window.boat()"), scenario = JSON.stringify({ bank, boat });
  expect(error, scenario).toBe(0);
  const red = ([r = 0, g = 0]: number[]) => r - g > 60;
  expect(red(boat.above), scenario).toBe(false);
  expect(red(boat.below), scenario).toBe(false);
  expect(boat.below[3], scenario).toBe(255);
});
