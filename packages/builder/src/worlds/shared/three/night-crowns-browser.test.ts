import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { launchChrome } from "../../../../scripts/chrome-driver.ts";
import type { liveCityLighting, pinLook, pinQuality, RenderLook } from "../../core/index.ts";
import type { cityLighting, eyeCamera } from "../layout/index.ts";
import type { SceneFrame } from "./scene-frame.ts";
import type { sceneRenderer } from "./scene-renderer.ts";

interface Kit {
  make: typeof sceneRenderer; look: typeof pinLook; quality: typeof pinQuality; light: typeof cityLighting; mode: typeof liveCityLighting;
  eye: typeof eyeCamera; card: Float32Array; floats: number;
}

// The crown of one green tree, its north and south half and the sky beside it, in both looks, at 22:10 and at noon in June.
function sample({ make, look, quality, light, mode, eye, card, floats }: Kit) {
  const w = 320, h = 320, city = { lat: 52.37, lon: 4.89, dayOfYear: 80, timeZone: "Europe/Amsterdam" }, results = [];
  quality("high");
  const instances = new Float32Array(floats);
  // Place and size, turn and step, a leaf green, shape; then the bark and a card with its full summer crown.
  instances.set([10, 0, 0, 8, 1, 0, 1, .25, .5, .18, 0, 1, 1, 0]);
  instances[16] = 0x4a3a2c;
  instances.set([1, 0, 2, 1], 24);
  for (const chosen of ["detailed", "current"] as RenderLook[]) for (const minute of [1330, 720]) {
    look(chosen);
    const canvas = document.createElement("canvas"), renderer = make(canvas)!, gl = canvas.getContext("webgl2")!;
    const frame: SceneFrame = {
      view: eye([0, 4, 0], -Math.PI / 2, 0, 70, w, h), reach: 100, ratio: 1, base: null, layers: [], atmosphere: null, districts: null, traffic: [],
      lighting: light({ minute, light: minute === 720 ? 1 : 0 }, { cloud: 0, sun: 1, rain: 0 }, city, mode("high")),
      backdrop: { tiles: [], released: [], ghosts: null, trees: {
        source: { cells: [], count: 1, stride: floats, model: () => card, instances: () => instances },
        day: 170, instances, fading: false, groups: [{ model: card, trees: new Int32Array([0]) }],
      } },
    };
    for (let i = 0; i < 3; i++) renderer.paint(frame);
    const read = (x: number, y: number) => {
      const p = new Uint8Array(12 * 12 * 4); gl.readPixels(x - 6, y - 6, 12, 12, gl.RGBA, gl.UNSIGNED_BYTE, p);
      return [0, 1, 2].map((c) => Array.from({ length: 144 }, (_, k) => p[k * 4 + c]!).reduce((a, b) => a + b) / 144);
    };
    const side = (x: number) => [160, 175, 190, 205].map((y) => read(x, y)).reduce((a, b) => a.map((c, i) => c + b[i]!));
    results.push({ look: chosen, minute, error: gl.getError(), crown: read(160, 190), north: side(122), south: side(198), sky: read(30, 290) });
    renderer.dispose();
  }
  return results;
}

test("an unlit crown is a dark shape before the night sky in Detailed look and stays green by day", {
  skip: !process.env.NOOPOLIS_PLAYWRIGHT,
}, async (t) => {
  const { build } = await import("esbuild");
  const bundle = await build({ stdin: { contents: `
    import {sceneRenderer} from "./scene-renderer.ts";
    import {liveCityLighting,pinLook,pinQuality} from "../../core/index.ts";
    import {cityLighting,eyeCamera} from "../layout/index.ts";
    import {TREE_CARD} from "./tree-field.ts";
    import {trafficInstanceFloats} from "./shader-chunks.ts";
    window.sample = () => (${sample.toString()})({make: sceneRenderer, look: pinLook, quality: pinQuality, light: cityLighting, mode: liveCityLighting, eye: eyeCamera, card: TREE_CARD, floats: trafficInstanceFloats});
  `, resolveDir: fileURLToPath(new URL(".", import.meta.url)) }, bundle: true, write: false, logLevel: "silent", conditions: ["noopolis-source"] });
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  const results = await page.evaluate<ReturnType<typeof sample>>("window.sample()");
  const bright = (c: number[]) => .299 * c[0]! + .587 * c[1]! + .114 * c[2]!;
  // A Detailed crown shades itself: at noon its south half is lighter than its north half. The plain card is even.
  const sides = (look: RenderLook) => { const noon = results.find((x) => x.look === look && x.minute === 720)!; return bright(noon.south) / bright(noon.north); };
  if (process.env.SHOW) console.log("south over north", sides("detailed"), sides("current"));
  expect(sides("detailed")).toBeGreaterThan(1.1);
  expect(sides("current")).toBeLessThan(1.02);
  for (const { look, minute, error, crown, sky } of results) {
    const scenario = JSON.stringify({ look, minute, crown, sky });
    if (process.env.SHOW) console.log(scenario);
    expect(error).toBe(0);
    if (minute === 720) expect(crown[1]! - crown[2]!, scenario).toBeGreaterThan(20);
    else if (look === "detailed") {
      expect(bright(crown), scenario).toBeLessThan(bright(sky));
      expect(crown[1]! - crown[2]!, scenario).toBeLessThan(4);
    }
  }
});
