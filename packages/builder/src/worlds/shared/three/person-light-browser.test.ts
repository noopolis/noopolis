import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { launchChrome } from "../../../../scripts/chrome-driver.ts";
import type { liveCityLighting, pinQuality } from "../../core/index.ts";
import type { cityLighting } from "../layout/index.ts";
import type { ball, lookPart, paletteOf, skin } from "./look-kit.ts";
import type { skinTones } from "./look-person-traits.ts";
import type { SceneFrame } from "./scene-frame.ts";
import type { sceneRenderer } from "./scene-renderer.ts";

interface Kit {
  make: typeof sceneRenderer; quality: typeof pinQuality; light: typeof cityLighting; mode: typeof liveCityLighting;
  part: typeof lookPart; round: typeof ball; paint: typeof skin; tones: typeof skinTones; packed: typeof paletteOf;
}

// Heads of every skin tone in a row on a noon in August, seen from the south (in the sun) and from the north (in shade).
function sample({ make, quality, light, mode, part, round, paint, tones, packed }: Kit) {
  const w = 700, h = 100, scale = 40, city = { lat: 40.75, lon: 14.49, dayOfYear: 230, timeZone: "Europe/Rome" }, results = [];
  // The gait of a person: what the light knows a body as a person by.
  const head = part("test/head", [8, 1], (m) => { round(m, 0, .5, 0, .45, .45, .45, paint, 24); }, true), shape = new Float32Array(head.vertices);
  quality("high");
  for (const north of [1, -1]) {
    const canvas = document.createElement("canvas"), renderer = make(canvas)!, gl = canvas.getContext("webgl2")!;
    const frame: SceneFrame = {
      view: { w, h, scale, ox: w / 2, oy: h / 2 + 20, right: [north, 0, 0], down: [0, -.95, .31 * north], front: [0, .31, .95 * north] },
      reach: 100, ratio: 1, lighting: light({ minute: 780, light: 1 }, { cloud: 0, sun: 1, rain: 0 }, city, mode("high")), base: null, layers: [], atmosphere: null, districts: null,
      traffic: [{ alpha: 1, bodies: tones.map((tone, i) => ({ shape, normals: head.normals, gait: head.gait, at: [(i - 6.5) * 1.2, 0, 0], scale: 1, turn: [1, 0], step: 0, ink: [1, 1, 1], palette: packed([tone]), deformation: null })) }],
      backdrop: null,
    };
    renderer.paint(frame);
    const pixels = new Uint8Array(24 * 24 * 4);
    results.push({ side: north > 0 ? "sun" : "shade", error: gl.getError(), read: tones.map((tone, i) => {
      gl.readPixels(Math.round(w / 2 + north * (i - 6.5) * 1.2 * scale - 12), Math.round(h / 2 - 20 + .5 * .95 * scale - 12), 24, 24, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const all = Array.from({ length: 24 * 24 }, (_, k) => [pixels[k * 4]!, pixels[k * 4 + 1]!, pixels[k * 4 + 2]!] as const);
      const mean = [0, 1, 2].map((c) => all.reduce((sum, p) => sum + p[c]!, 0) / all.length), brightest = all.reduce((a, p) => (p[0] + p[1] + p[2] > a[0] + a[1] + a[2] ? p : a));
      return { tone, mean, brightest };
    }) });
    renderer.dispose();
  }
  return results;
}

test("skin of every tone keeps its colour: it does not burn to white in the sun or turn blue in the shade", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT,
}, async (t) => {
  const { build } = await import("esbuild");
  const bundle = await build({ stdin: { contents: `
    import {sceneRenderer} from "./scene-renderer.ts";
    import {liveCityLighting,pinQuality} from "../../core/index.ts";
    import {cityLighting} from "../layout/index.ts";
    import {ball,lookPart,paletteOf,skin} from "./look-kit.ts";
    import {skinTones} from "./look-person-traits.ts";
    window.sample = () => (${sample.toString()})({make: sceneRenderer, quality: pinQuality, light: cityLighting, mode: liveCityLighting, part: lookPart, round: ball, paint: skin, tones: skinTones, packed: paletteOf});
  `, resolveDir: fileURLToPath(new URL(".", import.meta.url)) }, bundle: true, write: false, logLevel: "silent", conditions: ["noopolis-source"] });
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  const results = await page.evaluate<ReturnType<typeof sample>>("window.sample()");
  for (const { side, error, read } of results) {
    expect(error).toBe(0);
    for (const { tone, mean, brightest } of read) {
      const scenario = JSON.stringify({ side, tone, mean, brightest });
      expect(mean[0]!, scenario).toBeGreaterThan(25);
      expect(Math.max(...brightest), scenario).toBeLessThan(246);
      expect(mean[0]! - mean[2]!, scenario).toBeGreaterThan(mean[0]! * .1);
    }
  }
});
