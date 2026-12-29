// People seen from far above are marks (dot-draws.ts). At night in an old city on hills a mark is as dark as the street
// it stands in and warm by a lamp; in a flat city, and by day, it keeps the bright colour of its group.
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { expect, test } from "vitest";
import { launchChrome } from "../../../../scripts/chrome-driver.ts";
import type { writeDotInstance, writeFigureInstance } from "../layout/index.ts";
import type { LightMap } from "./light-map.ts";
import type { sceneRenderer } from "./scene-renderer.ts";

interface Kit { make: typeof sceneRenderer; mark: typeof writeDotInstance; figure: typeof writeFigureInstance }

// Two marks and two figures on the ground: the left one of each by a lamp, the right one in the dark.
function sample({ make, mark, figure }: Kit) {
  const w = 200, h = 100, side = 16, lit = new Uint8Array(side * side * 4);
  for (let i = 0; i < side * side; i++) if (i % side < side / 2) lit[i * 4] = 200;
  return ([["hills", 1, 4], ["flat", 1, 0], ["day", 0, 4]] as const).map(([name, glow, rise]) => {
    const canvas = document.createElement("canvas"), renderer = make(canvas)!, gl = canvas.getContext("webgl2")!, data = new Float32Array(40);
    [-5, 5].forEach((x, i) => {
      mark(data, i * 10, x, .5, -2, "green", 1, false, false, 1, false, true);
      figure(data, 20 + i * 10, x, .5, 2, [.3, .7, .4], 1, 16);
    });
    const light: LightMap = { width: side, height: side, data: lit, frame: [-10, -10, 20, 20], floor: 0, sources: [1, 1], ...(rise && { rise }) };
    const frame: Parameters<typeof renderer.paint>[0] = {
      view: { w, h, scale: 10, ox: w / 2, oy: h / 2, right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0] }, reach: 100, ratio: 1,
      lighting: { gain: glow ? [.3, .36, .55] : [1, 1, 1], glow }, base: null, layers: [], atmosphere: null, districts: null, traffic: [],
      dots: { data, count: 4 }, backdrop: { tiles: [], released: [], ghosts: null, light },
    };
    // The light goes up a band of rows a frame.
    for (let i = 0; i < 3; i++) renderer.paint(frame);
    const read = (x: number, y: number): number[] => {
      const pixel = new Uint8Array(4);
      gl.readPixels(x, h - 1 - y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      return [...pixel.slice(0, 3)];
    };
    const result = { name, error: gl.getError(), marks: [read(50, 32), read(150, 32)], figures: [read(50, 72), read(150, 72)] };
    renderer.dispose();
    return result;
  });
}

test("people seen from above are as dark as an old street at night, and warm by its lamps", {
  skip: !process.env["NOOPOLIS_PLAYWRIGHT"],
}, async (t) => {
  const bundle = await build({ stdin: { contents: `
    import {sceneRenderer} from "./scene-renderer.ts";
    import {writeDotInstance,writeFigureInstance} from "../layout/index.ts";
    window.sample = () => (${sample.toString()})({make: sceneRenderer, mark: writeDotInstance, figure: writeFigureInstance});
  `, resolveDir: fileURLToPath(new URL(".", import.meta.url)) }, bundle: true, write: false, logLevel: "silent", conditions: ["noopolis-source"] });
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  const results = await page.evaluate<ReturnType<typeof sample>>("window.sample()"), scenario = JSON.stringify(results);
  const [hills, flat, day] = results, top = (c: readonly number[]): number => Math.max(...c);
  for (const { error } of results) expect(error, scenario).toBe(0);
  for (const [lamp, dark] of [hills!.marks, hills!.figures]) {
    expect(top(dark!), scenario).toBeLessThan(60);
    expect(top(lamp!), scenario).toBeGreaterThan(top(dark!) * 1.5);
    // Warm: a lamp gives more red than blue.
    expect(lamp![0]! - dark![0]!, scenario).toBeGreaterThan(lamp![2]! - dark![2]!);
  }
  for (const c of [...flat!.marks, ...day!.marks]) expect(top(c), scenario).toBeGreaterThan(110);
});
