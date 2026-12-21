// The city's air on a real GPU, in headless Chrome, through the same uniforms and shader chunks every lit surface
// uses (skyVertexChunk, skyFragmentChunk): what stands above a low deck's base is hidden in the cloud while what
// stands under it shows, and the visibility sets how fast distance fades a wall into the horizon's haze.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test, type TestContext } from "vitest";
import { launchChrome } from "../../../../scripts/chrome-driver.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const options = { skip: !driver, timeout: 90000 };
const size = { width: 480, height: 360 };

// One red box drawn at a time from an eye on the street, read back at its middle, with the sky light set up as
// the city lighting sets it for the weather given.
const harness = `
import { BoxGeometry, GLSL3, Mesh, Scene, ShaderMaterial, WebGLRenderer } from "three";
import { SkyDraws } from "./sky-draws.ts";
import { AxisCamera } from "./axis-camera.ts";
import { skyVertexChunk, skyFragmentChunk } from "./shader-chunks.ts";
import { eyeCamera } from "../layout/scene-camera.ts";
import { skyLight } from "../layout/sky-light.ts";
import { skyRadiance } from "../layout/sky-radiance.ts";
const w = ${size.width}, h = ${size.height};
const renderer = new WebGLRenderer({ canvas: document.querySelector("canvas"), preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(w, h, false); renderer.setClearColor(0, 1);
const sky = new SkyDraws(renderer), camera = new AxisCamera(), scene = new Scene();
const material = new ShaderMaterial({ glslVersion: GLSL3, uniforms: { ...sky.uniforms, own: { value: [0.9, 0.1, 0.1] } },
  vertexShader: skyVertexChunk(true) + "\\nvoid main(){vec4 p=modelMatrix*vec4(position,1.);skyVertex(p.xyz);gl_Position=projectionMatrix*viewMatrix*p;}",
  fragmentShader: "uniform vec3 own;\\n" + skyFragmentChunk(true) + "\\nout vec4 color;\\nvoid main(){color=vec4(skyTint(own),1.);}" });
const box = new Mesh(new BoxGeometry(6, 6, 6), material);
box.frustumCulled = false;
scene.add(box);
const air = { visibilityKm: 20, angstrom: 1.4, albedo: 0.89, mixingM: 1100 };
// The colour at the box's middle, the box standing at (x, y, z) in world units (2.4 m each), seen from an eye 1.7 up
// at the origin looking toward it; and the colour the air fades it to, worked out from the same sky.
window.seen = (weather, x, y, z) => {
  const light = skyLight(40, 180, 0, weather, air);
  const d = Math.hypot(x, z), yaw = Math.atan2(-x, -z), tilt = -Math.atan2(y - 1.7, d);
  const view = eyeCamera([0, 1.7, 0], yaw, tilt, 50, w, h, 5000);
  sky.prepare(undefined, view, light);
  box.position.set(x, y, z);
  camera.set(view, 5000);
  renderer.clear(); renderer.render(scene, camera);
  // The box is the only thing on a black canvas: its colour is the mean of the pixels it covers.
  const out = new Uint8Array(w * h * 4), gl = renderer.getContext(), sum = [0, 0, 0];
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, out);
  let covered = 0;
  for (let i = 0; i < out.length; i += 4) if (out[i] + out[i + 1] + out[i + 2] > 0) { covered++; for (let c = 0; c < 3; c++) sum[c] += out[i + c] / 255; }
  const horizon = skyRadiance([x / d, 0, z / d], light.setup);
  return { rgb: sum.map((v) => v / Math.max(1, covered)), covered, horizon, deck: light.tones.deck, visibility: light.setup.air.visibility };
};
`;

interface Seen { rgb: number[]; covered: number; horizon: number[]; deck: number[] | null; visibility: number }

async function open(t: TestContext): Promise<(weather: object, x: number, y: number, z: number) => Promise<Seen>> {
  const { build } = await import("esbuild");
  const bundle = await build({
    stdin: { contents: harness, resolveDir: fileURLToPath(new URL(".", import.meta.url)), sourcefile: "sky-air-harness.js" },
    bundle: true, write: false, format: "iife", logLevel: "silent", conditions: ["noopolis-source"],
  });
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage({ viewport: size });
  const errors: string[] = [];
  page.on("pageerror", (error: Error) => errors.push(error.message));
  page.on("console", (message) => { if (message.type() === "error") errors.push(message.text()); });
  t.onTestFinished(() => assert.deepEqual(errors, []));
  await page.setContent(`<!doctype html><html><body style="margin:0"><canvas style="width:${size.width}px;height:${size.height}px"></canvas></body></html>`);
  await page.addScriptTag({ content: bundle.outputFiles[0]?.text ?? "" });
  return (weather, x, y, z) => page.evaluate(([w, a, b, c]) =>
    (window as unknown as { seen(w: object, x: number, y: number, z: number): Seen }).seen(w, a, b, c), [weather, x, y, z] as const);
}

const near = (a: readonly number[], b: readonly number[], within: number): boolean => a.every((v, i) => Math.abs(v - (b[i] ?? 0)) <= within);
const own = [0.9, 0.1, 0.1];

test("a low deck hides what stands above its base and leaves what stands under it", options, async (t) => {
  const seen = await open(t);
  // A ceiling of 160 m is 67 units: one box at 240 m (the Fernsehturm's shaft), one at 72 m (a roof).
  const low = { cloud: 1, deck: 1, ceiling: 160, humidity: 0.92, sun: 0, rain: 0 };
  const high = await seen(low, 0, 100, -60), under = await seen(low, 0, 30, -60);
  assert.ok(high.covered > 20 && under.covered > 20, "both boxes are in view: " + JSON.stringify([high, under]));
  assert.ok(high.deck, "a low deck has a colour");
  assert.ok(near(high.rgb, high.deck, 0.06), "inside the cloud the box is the deck's grey: " + JSON.stringify(high));
  assert.ok(under.rgb[0]! > 0.6 && under.rgb[0]! - under.rgb[2]! > 0.4, "under the base it keeps its own colour: " + JSON.stringify(under));
  const clear = await seen({ cloud: 0, sun: 1, rain: 0 }, 0, 100, -60);
  assert.ok(clear.rgb[0]! - clear.rgb[2]! > 0.4, "without a deck the same box shows: " + JSON.stringify(clear));
});

test("the visibility sets how fast distance fades a wall into the horizon's haze", options, async (t) => {
  const seen = await open(t);
  // 400 units is 960 m: in 2 km of visibility that is most of the way into the haze, in 20 km a little.
  for (const visibility of [2000, 20000]) {
    const at = await seen({ cloud: 0, sun: 1, rain: 0, visibility }, 0, 1.7, -400);
    assert.ok(at.covered > 4, "the wall is in view: " + JSON.stringify(at));
    const fade = 1 - Math.exp(-3.912 * 960 / at.visibility);
    const expected = own.map((v, i) => v + ((at.horizon[i] ?? 0) - v) * fade);
    assert.ok(near(at.rgb, expected, 0.06), visibility + " m: " + JSON.stringify({ at, fade, expected }));
  }
  const thick = await seen({ cloud: 0, sun: 1, rain: 0, visibility: 2000 }, 0, 1.7, -400);
  const thin = await seen({ cloud: 0, sun: 1, rain: 0, visibility: 20000 }, 0, 1.7, -400);
  assert.ok(thin.rgb[0]! - thin.rgb[2]! > 2 * (thick.rgb[0]! - thick.rgb[2]!), "thick air fades the red wall far more");
});
