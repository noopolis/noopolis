import { fileURLToPath } from "node:url";
import { expect, test } from "vitest";
import { launchChrome } from "../../../../scripts/chrome-driver.ts";
import type { restSkeleton } from "../layout/index.ts";
import { untexturedBytes } from "./custom-layer-fit-test-support.ts";
import type { SceneFrame } from "./scene-frame.ts";
import type { sceneRenderer } from "./scene-renderer.ts";

// Draws one person after another as the same character, each until the one before is let go, and counts the live textures.
async function passers({ make, rest }: { make: typeof sceneRenderer; rest: typeof restSkeleton }) {
  const live = new Set<WebGLTexture>(), gl2 = WebGL2RenderingContext.prototype, { createTexture, deleteTexture } = gl2;
  gl2.createTexture = function () { const texture = createTexture.call(this); live.add(texture); return texture; };
  gl2.deleteTexture = function (texture) { if (texture) live.delete(texture); deleteTexture.call(this, texture); };
  const w = 200, h = 200, measures = { armZ: .118, legZ: .051, legR: .049, tune: .095 }, renderer = make(document.createElement("canvas"))!;
  const frameOf = (id: string): SceneFrame => ({
    view: { w, h, scale: 150, ox: w / 2, oy: h / 2 + 75, right: [1, 0, 0], down: [0, -.98, .2], front: [0, .2, .98] },
    reach: 60, ratio: 1, lighting: { gain: [1, 1, 1], glow: 0 }, base: null, layers: [], atmosphere: null, districts: null, backdrop: null,
    traffic: [{ alpha: 1, bodies: [{ shape: new Float32Array(0), at: [0, 0, 0], scale: 1, turn: [0, 1], step: 0, ink: [1, 1, 1], deformation: null,
      character: { character: "test", id, rest: rest("standing", measures), measures, legs: .385, time: 0, blink: false, talk: 0 } }] }],
  });
  for (let i = 0; i < 200 && !renderer.characters(); i++) { renderer.paint(frameOf("first")); await new Promise((done) => setTimeout(done, 25)); }
  const counts: number[] = [];
  for (let person = 0; person < 6; person++) {
    for (let i = 0; i < 245; i++) renderer.paint(frameOf("passer-" + person));
    counts.push(live.size);
  }
  const drawn = renderer.characters();
  renderer.dispose();
  return { counts, drawn, left: live.size };
}

test("a person who has gone gives back every texture it was drawn with", { skip: !process.env.NOOPOLIS_PLAYWRIGHT, timeout: 90_000 }, async (t) => {
  const { build } = await import("esbuild"), bytes = Buffer.from(await untexturedBytes("almagro-rosa.glb")).toString("base64");
  const bundle = await build({ stdin: { contents: `
    import {sceneRenderer} from "./scene-renderer.ts";
    import {restSkeleton} from "../layout/index.ts";
    window.passers = () => (${passers.toString()})({make: sceneRenderer, rest: restSkeleton});
  `, resolveDir: fileURLToPath(new URL(".", import.meta.url)) }, bundle: true, write: false, logLevel: "silent", format: "iife", conditions: ["noopolis-source"],
  plugins: [{ name: "character", setup(on) {
    on.onResolve({ filter: /^#person-characters$/ }, () => ({ path: "character", namespace: "character" }));
    on.onLoad({ filter: /.*/, namespace: "character" }, () => ({
      contents: `export const loadCharacterFile = async () => Uint8Array.from(atob("${bytes}"), (c) => c.charCodeAt(0));
        export const hasCharacterFile = () => true, characterPath = (id) => id;` }));
  } }] });
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  const { counts, drawn, left } = await page.evaluate<Awaited<ReturnType<typeof passers>>>("window.passers()");
  expect(drawn).toBe(1);
  expect(new Set(counts.slice(1)).size, counts.join()).toBe(1);
  expect(left).toBe(0);
});
