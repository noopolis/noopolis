import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "vitest";
import { launchChrome } from "../../../../scripts/chrome-driver.ts";
import type { eyeCamera } from "../layout/index.ts";
import type { GroundRun } from "./ground-batches.ts";
import type { MapTile } from "./map-tile.ts";
import type { SceneFrame } from "./scene-frame.ts";
import type { sceneRenderer } from "./scene-renderer.ts";

// A street ending at a corner. A red triangle behind each end wall becomes
// visible as the eye moves past its edge. Read the actual framebuffer twice
// before advancing the eye, so even one frame of stale visibility fails.
function walk(make: typeof sceneRenderer, camera: typeof eyeCamera, Tile: typeof MapTile, Run: typeof GroundRun) {
  const canvas = document.createElement("canvas"), renderer = make(canvas)!;
  const gl = canvas.getContext("webgl2")!;
  const width = 240, height = 144, ratio = 2;
  const pixels = () => new Uint8Array(width * height * ratio * ratio * 4);
  const a = pixels(), b = pixels();
  const wall = (x: number, z: number, u: number, v: number) => [0,1,2,0,2,3].flatMap(k => {
    const right = k === 1 || k === 2, y = k < 2 ? 0 : 6;
    return [right ? u : x, y, right ? v : z, .1,.2,.3, right ? 8 : 0,y,6,0];
  });
  const tile = new Tile(2,0,0,{ flats: new Float32Array(),
    facades: new Float32Array([...wall(-6,-5,2,-5), ...wall(7,-2,7,2)]) });
  const shape = new Float32Array([-.55,0,0,1,0,0, .55,0,0,1,0,0, 0,1,0,1,0,0]);
  const bodies = [[0,1.3,-9],[11,1.3,0]].map((at,i) => ({ shape, at, scale: .45, turn: i ? [0,1] : [1,0],
    step: 0, ink: [1,1,1], deformation: null }));
  const frame: SceneFrame = { view: camera([0,1.5,0],0,0,64,width,height), reach: 100, ratio,
    lighting: { gain: [1,1,1], glow: 0 }, base: null, traffic: [{ alpha: 1, bodies }], layers: [],
    atmosphere: null, districts: null, backdrop: { tiles: [{ tile, flats: [], facades: [] }], released: [], ghosts: null } };
  let drawn = 0, saved = 0, reveals = 0, visible = false;
  const submit = gl.drawArraysInstanced.bind(gl);
  gl.drawArraysInstanced = (mode, first, count, instances) => {
    drawn += instances;
    submit(mode, first, count, instances);
  };
  const read = (out: Uint8Array, disabled: boolean) => {
    drawn = 0;
    renderer.paint(frame, disabled);
    gl.readPixels(0,0,canvas.width,canvas.height,gl.RGBA,gl.UNSIGNED_BYTE,out);
    return drawn;
  };
  for (let i = 0; i <= 48; i++) {
    // Hold each end, walk east, turn right, then walk north past the second wall.
    const x = Math.min(6, Math.max(0, (i-2)*.4)), z = -Math.max(0, Math.min(4,(i-29)*.25));
    const yaw = -Math.PI/2 * Math.max(0,Math.min(1,(i-17)/12));
    frame.view = camera([x,1.5,z],yaw,0,64,width,height);
    const on = read(a,false), off = read(b,true);
    if (!i && (on !== 0 || off !== 2)) throw Error("The in-frustum marker behind the wall must be culled");
    saved += off-on;
    let red = false;
    for (let j = 0; j < b.length; j++) {
      if (a[j] !== b[j]) throw Error("Pixel mismatch at frame " + i + ", byte " + j);
      if (j % 4 === 0 && b[j]! > 100 && b[j]! > b[j+1]! * 2) red = true;
    }
    if (!visible && red) reveals++;
    visible = red;
  }
  // One shared ground page, with a far range behind the wall. It must
  // rejoin the batch at once when the eye moves. Both wall meshes must
  // stay in the canal pass even when the eye sees only the front one.
  const ground = (z: number) => new Float32Array([-.4,0,z, .3,.4,.7,1, .4,0,z, .3,.4,.7,1, 0,0,z-.5, .3,.4,.7,1]);
  const near = new Tile(2,1,0,{ flats: new Float32Array(), ground: ground(-3), facades: new Float32Array(wall(-6,-5,2,-5)) });
  const far = new Tile(2,2,0,{ flats: new Float32Array(), ground: ground(-10), facades: new Float32Array(wall(-.5,-10,.5,-10)) });
  frame.traffic = [];
  frame.backdrop = { tiles: [near, far].map(t => ({ tile: t, flats: [], facades: [] })), released: [tile], ghosts: null,
    streetSurface: { waterY: 0, waterLayer: 0, quayGreen: .2, dutchBrick: true } };
  const append = Run.prototype.append, draw = gl.drawArrays.bind(gl);
  let batched = 0, mirrored = 0;
  Run.prototype.append = function(start, count) {
    batched++;
    append.call(this, start, count);
  };
  gl.drawArrays = (mode, first, count) => {
    if (gl.getParameter(gl.FRAMEBUFFER_BINDING) && count === 6) mirrored++;
    draw(mode, first, count);
  };
  for (const x of [0,6,0]) {
    frame.view = camera([x,1.5,0],Math.atan2(x,10),0,64,width,height);
    for (const disabled of [false,true]) {
      batched = mirrored = 0;
      read(disabled ? b : a,disabled);
      frame.backdrop.released = [];
      if (batched !== (disabled || x ? 2 : 1)) throw Error("Wrong ground batch size " + batched + " at " + x);
      if (mirrored !== 2) throw Error("Missing reflected wall at " + x);
    }
    if (!a.every((byte,j) => byte === b[j])) throw Error("Ground or reflection changed at " + x);
  }
  Run.prototype.append = append;
  const error = gl.getError();
  renderer.dispose();
  return { saved, reveals, error };
}

test("fixed and moving street cameras match unculled pixels on every frame", { skip: !process.env.NOOPOLIS_PLAYWRIGHT }, async t => {
  const { build } = await import("esbuild");
  const bundle = await build({ stdin: { contents: `
    import {pinLook,pinQuality} from "../../core/index.ts";
    import {sceneRenderer} from "./scene-renderer.ts";
    import {GroundRun} from "./ground-batches.ts";
    import {MapTile} from "./map-tile.ts";
    import {eyeCamera} from "../layout/index.ts";
    // The canal's reflections belong to the detailed tiers; software graphics would pick the low one.
    pinQuality("high"); pinLook("current");
    window.walk = () => (${walk.toString()})(sceneRenderer,eyeCamera,MapTile,GroundRun);
  `, resolveDir: fileURLToPath(new URL(".", import.meta.url)) }, bundle: true, write: false, logLevel: "silent" });
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ deviceScaleFactor: 2 });
  await page.addScriptTag({ content: bundle.outputFiles[0]!.text });
  const result = await page.evaluate<ReturnType<typeof walk>>("window.walk()");
  assert.equal(result.error, 0);
  assert.ok(result.saved > 0, "the camera must actually reject hidden instances");
  assert.equal(result.reveals, 2, "both corners must reveal their marker");
});
