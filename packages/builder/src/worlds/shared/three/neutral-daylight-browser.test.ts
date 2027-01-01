import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { launchChrome } from "../../../../scripts/chrome-driver.ts";
import type { liveCityLighting, pinQuality } from "../../core/index.ts";
import type { cityLighting } from "../layout/index.ts";
import type { MapTile } from "./map-tile.ts";
import type { SceneFrame } from "./scene-frame.ts";
import type { sceneRenderer } from "./scene-renderer.ts";

interface Kit {
  make: typeof sceneRenderer; Tile: typeof MapTile; quality: typeof pinQuality;
  light: typeof cityLighting; mode: typeof liveCityLighting;
}

// Pale open ground with grey roofs on it: near, sloped (at the back, out of the way of the others' sun), and in a
// far block's single mesh. Reads each surface
// in every quality tier, under the light the Builder gives that tier.
function sample({ make, Tile, quality, light, mode }: Kit) {
  const w = 480, h = 320, scale = 16, quad = [0, 1, 2, 0, 2, 3];
  const patch = (x: number, z: number, rise: number, color: readonly number[]) => quad.flatMap(i => [
    x + (i === 1 || i === 2 ? 1.6 : -1.6), 1 + (i < 2 ? rise : 0), z + (i < 2 ? -1.6 : 1.6), ...color,
  ]);
  const zinc = [.52, .53, .54], slate = [.3, .3, .31], sand = [.7, .64, .5], city = { lat: 48.86, lon: 2.35, dayOfYear: 227, timeZone: "Europe/Paris" };
  const surfaces = [
    { name: "zinc roof", at: [-11, 1, -3], grey: true }, { name: "slate roof", at: [-6, 1, -3], grey: true },
    { name: "sloped zinc roof", at: [-1, 1.7, -8], grey: true }, { name: "far zinc roof", at: [4, 1, -3], grey: true },
    { name: "far slate roof", at: [9, 1, -3], grey: true }, { name: "pale ground", at: [0, 0, 4], grey: false },
  ];
  const ground = new Float32Array(quad.flatMap(i => [i === 1 || i === 2 ? 40 : -40, 0, i < 2 ? -40 : 40, ...sand, 0]));
  const tiles = () => [
    new Tile(0, 0, 0, { ground, flats: new Float32Array([...patch(-11, -3, 0, zinc), ...patch(-6, -3, 0, slate), ...patch(-1, -8, 1.4, zinc)]) }),
    // One blank wall under the ground makes this a block, so its roofs go through the far block's shader.
    new Tile(0, 1, 0, { block: true, flats: new Float32Array([...patch(4, -3, 0, zinc), ...patch(9, -3, 0, slate)]),
      facades: new Float32Array([0, 1, 2].flatMap(i => [i, -5, 0, .5, .5, .5, 0, 0, 1, 0])) }),
  ];
  const down = [0, -.6, .8] as const, results = [];
  for (const minute of [450, 600, 780, 1020, 1140]) for (const tier of ["medium", "high", "low"] as const) {
    quality(tier);
    const canvas = document.createElement("canvas"), renderer = make(canvas)!, gl = canvas.getContext("webgl2")!;
    const frame: SceneFrame = {
      view: { w, h, scale, ox: w / 2, oy: h / 2, right: [1, 0, 0], down, front: [0, .8, .6] },
      reach: 100, ratio: 1, lighting: light({ minute, light: 1 }, { cloud: 0, sun: 1, rain: 0 }, city, mode(tier)),
      base: null, traffic: [], layers: [], atmosphere: null, districts: null,
      backdrop: { tiles: tiles().map(tile => ({ tile, flats: [], facades: [] })), released: [], ghosts: null },
    };
    renderer.paint(frame);
    const box = 12, pixels = new Uint8Array(box * box * 4);
    results.push({ minute, tier, error: gl.getError(), read: surfaces.map(({ name, at, grey }) => {
      const x = w / 2 + scale * at[0]!, y = h / 2 + scale * (down[1] * at[1]! + down[2] * at[2]!);
      gl.readPixels(Math.round(x - box / 2), Math.round(h - y - box / 2), box, box, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const mean = [0, 1, 2].map(c => pixels.reduce((sum, v, i) => i % 4 === c ? sum + v : sum, 0) / (box * box));
      return { name, grey, luma: .2126 * mean[0]! + .7152 * mean[1]! + .0722 * mean[2]!, blue: mean[2]! - mean[0]! };
    }) });
    renderer.dispose();
  }
  return results;
}

test("every quality tier shows grey roofs as grey and pale ground as bright as the standard daylight", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT,
}, async t => {
  const { build } = await import("esbuild");
  const bundle = await build({ stdin: { contents: `
    import {sceneRenderer} from "./scene-renderer.ts";
    import {MapTile} from "./map-tile.ts";
    import {liveCityLighting,pinLook,pinQuality} from "../../core/index.ts";
    import {cityLighting} from "../layout/index.ts";
    pinLook("current"); // the standard daylight is this look's
    window.sample = () => (${sample.toString()})({make: sceneRenderer, Tile: MapTile, quality: pinQuality, light: cityLighting, mode: liveCityLighting});
  `, resolveDir: fileURLToPath(new URL(".", import.meta.url)) }, bundle: true, write: false, logLevel: "silent" });
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  const results = await page.evaluate<ReturnType<typeof sample>>("window.sample()");
  // Medium and low draw in the standard light; high adds the live daylight and the gloss of a roof that leans to the sun.
  for (const standard of results.filter(r => r.tier === "medium")) for (const tier of results.filter(r => r.minute === standard.minute)) {
    expect(tier.error).toBe(0);
    tier.read.forEach((surface, i) => {
      const reference = standard.read[i]!, scenario = JSON.stringify({ minute: tier.minute, tier: tier.tier, surface, reference });
      expect(reference.luma, scenario).toBeGreaterThan(25);
      expect(Math.abs(surface.luma - reference.luma), scenario).toBeLessThan(surface.name === "sloped zinc roof" ? 10 : 5);
      if (surface.grey) expect(surface.blue - reference.blue, scenario).toBeLessThan(4);
    });
  }
});
