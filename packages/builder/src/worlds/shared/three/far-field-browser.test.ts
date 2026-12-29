// A landmark far away is a small card (far-field.ts). It keeps the colour of the model it stands for.
import { fileURLToPath } from "node:url";
import { build } from "esbuild";
import { expect, test } from "vitest";
import { launchChrome } from "../../../../scripts/chrome-driver.ts";
import type { pinQuality } from "../../core/index.ts";
import type { cityLighting } from "../layout/index.ts";
import type { finishInk } from "./ancient-ink.ts";
import type { MapTile } from "./map-tile.ts";
import type { roofInk } from "./roof-cover-chunks.ts";
import type { sceneRenderer } from "./scene-renderer.ts";

interface Kit {
  make: typeof sceneRenderer; quality: typeof pinQuality; light: typeof cityLighting; Tile: typeof MapTile;
  finish: typeof finishInk; roof: typeof roofInk;
}

// A flat slab from above, once as the model and once as its card, in the low sun of the morning and at noon.
function sample({ make, quality, light, Tile, finish, roof }: Kit) {
  const w = 60, h = 60, city = { lat: 41.89, lon: 12.49, dayOfYear: 170, timeZone: "Europe/Rome" };
  const paints = {
    plain: [.8, .78, .7], marble: [finish(.8, "whiteMarble"), .78, .7], tiles: roof([.7, .4, .3], { cover: 1, gx: 0, gz: 0 }),
  };
  quality("high");
  return Object.entries(paints).flatMap(([name, paint]) => [389, 720].map((minute) => {
    const [mesh, card] = [false, true].map((far) => {
      const canvas = document.createElement("canvas"), renderer = make(canvas)!, gl = canvas.getContext("webgl2")!;
      const model = new Float32Array([[-9, -9], [9, -9], [9, 9], [-9, -9], [9, 9], [-9, 9]].flatMap(([x, z]) => [x!, 0, z!, ...paint]));
      const tile = new Tile(0, 0, 0, { flats: model.slice(), ...(far && { landmarks: [{ start: 0, model }] }) });
      const frame: Parameters<typeof renderer.paint>[0] = {
        view: { w, h, scale: 1.5, ox: 30, oy: 30, right: [1, 0, 0], down: [0, -.6, .8], front: [0, .8, .6] }, reach: 100, ratio: 1,
        lighting: light({ minute, light: minute > 400 ? 1 : .5 }, { cloud: 0, sun: 1, rain: 0 }, city), base: null, layers: [], atmosphere: null,
        districts: null, traffic: [], backdrop: { tiles: [{ tile, flats: [], facades: [] }], released: [], ghosts: null },
      };
      renderer.paint(frame);
      const pixel = new Uint8Array(4);
      gl.readPixels(30, 30, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, pixel);
      renderer.dispose();
      return [...pixel.slice(0, 3)];
    });
    return { name, minute, mesh: mesh!, card: card! };
  }));
}

test("the card of a landmark far away has the colour of its model, also on painted finishes and tiled roofs", {
  skip: !process.env["NOOPOLIS_PLAYWRIGHT"],
}, async (t) => {
  const bundle = await build({ stdin: { contents: `
    import {sceneRenderer} from "./scene-renderer.ts";
    import {pinQuality} from "../../core/index.ts";
    import {cityLighting} from "../layout/index.ts";
    import {finishInk} from "./ancient-ink.ts";
    import {MapTile} from "./map-tile.ts";
    import {roofInk} from "./roof-cover-chunks.ts";
    window.sample = () => (${sample.toString()})({make: sceneRenderer, quality: pinQuality, light: cityLighting, Tile: MapTile, finish: finishInk, roof: roofInk});
  `, resolveDir: fileURLToPath(new URL(".", import.meta.url)) }, bundle: true, write: false, logLevel: "silent", conditions: ["noopolis-source"] });
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  for (const { name, minute, mesh, card } of await page.evaluate<ReturnType<typeof sample>>("window.sample()")) {
    const scenario = JSON.stringify({ name, minute, mesh, card });
    expect(Math.max(...mesh), scenario).toBeGreaterThan(40);
    for (const c of [0, 1, 2]) expect(Math.abs(mesh[c]! - card[c]!), scenario).toBeLessThan(26);
  }
});
