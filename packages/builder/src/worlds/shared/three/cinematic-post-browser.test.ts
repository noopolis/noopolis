import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { expect, test } from "vitest";
import { driver, launchChrome } from "../../../../scripts/chrome-driver.ts";
import type { pinCinematicLighting } from "../../core/index.ts";
import type { eyeCamera } from "../layout/index.ts";
import type { sceneRenderer } from "./scene-renderer.ts";

// A flat platform with one vertical riser, far from the map origin. A grazing view makes
// false depth gradients especially visible. Only the inside corner should darken.
function platform(make: typeof sceneRenderer, camera: typeof eyeCamera, film: typeof pinCinematicLighting) {
  film(true);
  const canvas = document.createElement("canvas"), renderer = make(canvas)!;
  const gl = canvas.getContext("webgl2")!;
  const w = 1280, h = 720;
  const view = camera([-306, 4.26, -81], 0, .02, 48, w, h);
  const quad = (z: number, y: number) => [0, 1, 2, 0, 2, 3].flatMap(i => [
    i === 1 || i === 2 ? -302 : -310, i < 2 ? 3.8 : y, i < 2 ? -84 : z, .6, .6, .6,
  ]);
  const vertices = new Float32Array([...quad(-81, 3.8), ...quad(-84, 6)]);
  renderer.paint({
    view, reach: 600, ratio: 1, lighting: { gain: [1, 1, 1], glow: 0 },
    base: { vertices, alpha: 1, spans: [[0, 12]], bodies: [] },
    backdrop: null, traffic: [], layers: [], districts: null, atmosphere: null,
  });
  const col = new Uint8Array(4 * h);
  gl.readPixels(w / 2, 0, 1, h, gl.RGBA, gl.UNSIGNED_BYTE, col);
  const corner = Math.round(view.project([-306, 3.8, -84]).y);
  const red = (y: number) => col[4 * (h - 1 - y)]!;
  const plane = Array.from({ length: 170 }, (_, i) => red(corner + 36 + i));
  const contact = Array.from({ length: 16 }, (_, i) => red(corner + i - 8));
  const error = gl.getError();
  renderer.dispose();
  return { error, low: Math.min(...plane), high: Math.max(...plane), contact: Math.min(...contact) };
}

test("contact shading keeps a distant flat platform even and darkens its inside corner", { skip: !driver }, async t => {
  const bundle = await build({ stdin: { contents: `
    import {sceneRenderer} from "./scene-renderer.ts";
    import {eyeCamera} from "../layout/index.ts";
    import {pinCinematicLighting,pinLook} from "../../core/index.ts";
    pinLook("current"); // film light belongs to this look
    window.sample = () => (${platform.toString()})(sceneRenderer, eyeCamera, pinCinematicLighting);
  `, resolveDir: fileURLToPath(new URL(".", import.meta.url)) }, bundle: true, write: false, logLevel: "silent" });
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  const result = await page.evaluate<ReturnType<typeof platform>>("window.sample()");
  const context = JSON.stringify(result);
  expect(result.error, context).toBe(0);
  expect(result.low, context).toBeGreaterThan(145);
  expect(result.high - result.low, context).toBeLessThanOrEqual(2);
  expect(result.contact, context).toBeLessThan(result.low - 6);
});
