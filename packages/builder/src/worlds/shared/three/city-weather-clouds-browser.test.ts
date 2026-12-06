// The cloud layer on a real GPU, in headless Chrome: how it looks from straight overhead at each amount of cover,
// that its shadows are cast from the same clouds, and that frames reuse every GPU resource.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test, type TestContext } from "vitest";
import { launchChrome } from "../../../../scripts/chrome-driver.ts";

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
const options = { skip: !driver, timeout: 90000 };
const size = { width: 640, height: 480 };

// Draws the clouds alone over a transparent canvas, looking straight down at a city 1.7 km wide, and reads back
// cloud opacity on a coarse grid over the middle of the map (away from its fading edge).
const harness = `
import { Mesh, Scene, WebGLRenderer } from "three";
import { SkyDraws } from "./sky-draws.ts";
import { AxisCamera } from "./axis-camera.ts";
import { createCityWeather } from "../layout/city-weather.ts";
import { sceneCamera } from "../layout/scene-camera.ts";
import { pinQuality } from "../../contract/quality.ts";
pinQuality("high");
const w = ${size.width}, h = ${size.height}, city = { bounds: [-850, 850, -700, 700], ground: 0, height: 30, seed: "amsterdam", unit: 2.4 };
const canvas = document.querySelector("canvas");
const renderer = new WebGLRenderer({ canvas, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1); renderer.setSize(w, h, false); renderer.autoClear = false; renderer.setClearColor(0, 0);
const sky = new SkyDraws(renderer), scene = new Scene(), camera = new AxisCamera(), mesh = new Mesh();
mesh.frustumCulled = false;
const view = sceneCamera(city.bounds, 30, { yaw: 0, tilt: Math.PI / 2 - 1e-3, zoom: 1, orbitPan: { x: 0, y: 0 } }, w, h);
let forecast = createCityWeather(city);
function draw(weather, t) {
  const streams = forecast({ renderTick: t, weather, daylight: { light: 1 } }, view);
  sky.prepare(streams.sky, view);
  scene.clear();
  sky.emit((g, m) => { mesh.geometry = g; mesh.material = m; scene.add(mesh); });
  camera.set(view, 1e5);
  renderer.setRenderTarget(null); renderer.clear(); renderer.render(scene, camera);
  return streams.sky;
}
const pixels = new Uint8Array(w * h * 4);
// Opacity at world (x, z): the canvas pixel the cloud layer's middle projects to.
function alphaAt(sky, x, z) {
  const p = view.project([x, sky.cloudBase + sky.cloudDepth * .3, z]), i = Math.round(p.x), j = Math.round(p.y);
  return i < 0 || j < 0 || i >= w || j >= h ? NaN : pixels[((h - 1 - j) * w + i) * 4 + 3] / 255;
}
window.look = (weather, t = 200, fresh = true) => {
  if (fresh) forecast = createCityWeather(city);
  const s = draw(weather, t), gl = renderer.getContext();
  gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  const grid = [];
  for (let z = -450; z <= 450; z += 12) { const row = []; for (let x = -560; x <= 560; x += 12) row.push(alphaAt(s, x, z)); grid.push(row); }
  // Shadows: the shadow texture against the clouds above each ground point, along the sun.
  const n = 128, shade = new Uint8Array(n * n * 4), pairs = [];
  renderer.readRenderTargetPixels(sky.passes.shadow, 0, 0, n, n, shade);
  const lift = s.cloudBase + s.cloudDepth * .3 - s.ground;
  for (let j = 8; j < n - 8; j += 3) for (let i = 8; i < n - 8; i += 3) {
    const x = s.shadowFrame[0] + (i + .5) / n * s.shadowFrame[2], z = s.shadowFrame[1] + (j + .5) / n * s.shadowFrame[3];
    const a = alphaAt(s, x + s.shadowSlope[0] * lift, z + s.shadowSlope[1] * lift);
    if (!Number.isNaN(a)) pairs.push([shade[(j * n + i) * 4] / 255, a]);
  }
  return { grid, pairs, counts: { ...sky.counts }, memory: { ...renderer.info.memory }, level: sky.level };
};
`;

interface Look { grid: number[][]; pairs: [number, number][]; counts: { noise: number; clouds: number; shadows: number };
  memory: { geometries: number; textures: number }; level: number }

async function open(t: TestContext) {
  const { build } = await import("esbuild");
  const bundle = await build({
    stdin: { contents: harness, resolveDir: fileURLToPath(new URL(".", import.meta.url)), sourcefile: "clouds-harness.js" },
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
  return (weather: object, t = 200, fresh = true): Promise<Look> =>
    page.evaluate(([w, at, f]) => (window as unknown as { look(w: object, t: number, f: boolean): Look }).look(w, at, f), [weather, t, fresh] as const);
}

// Share of the grid above `cut`, and the sizes of its connected patches.
function patches(grid: number[][], cut: number): { cover: number; sizes: number[] } {
  const rows = grid.length, cols = grid[0]?.length ?? 0, seen = new Uint8Array(rows * cols), sizes: number[] = [];
  const on = (i: number, j: number): boolean => (grid[j]?.[i] ?? 0) > cut;
  let count = 0;
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    if (!on(i, j)) continue;
    count++;
    if (seen[j * cols + i]) continue;
    let size = 0;
    const stack = [[i, j]];
    seen[j * cols + i] = 1;
    while (stack.length) {
      const [a = 0, b = 0] = stack.pop() ?? [];
      size++;
      for (const [x, y] of [[a + 1, b], [a - 1, b], [a, b + 1], [a, b - 1]] as const)
        if (x >= 0 && y >= 0 && x < cols && y < rows && !seen[y * cols + x] && on(x, y)) { seen[y * cols + x] = 1; stack.push([x, y]); }
    }
    sizes.push(size);
  }
  return { cover: count / (rows * cols), sizes };
}
const mean = (v: number[]): number => v.reduce((a, b) => a + b, 0) / Math.max(1, v.length);
const spread = (v: number[]): number => Math.sqrt(mean(v.map((x) => (x - mean(v)) ** 2))) / Math.max(1e-6, mean(v));

const fair = { rain: 0, wet: 0, sun: .7, wind: .4, direction: 70 };

test("cumulus grow and merge as cover rises, then close into a deck with thinner and thicker patches", options, async (t) => {
  const look = await open(t);
  const few = patches((await look({ ...fair, cloud: .2, deck: 0 })).grid, .5);
  const half = patches((await look({ ...fair, cloud: .5, deck: 0 })).grid, .5);
  const most = patches((await look({ ...fair, cloud: .8, deck: 0 })).grid, .5);
  assert.ok(few.cover > .05 && few.cover < .35 && few.sizes.length >= 6, "fair weather: scattered cumulus");
  assert.ok(spread(few.sizes) > .5, "of many sizes, not identical puffs");
  assert.ok(half.cover > few.cover + .15 && mean(half.sizes) > 2 * mean(few.sizes), "they grow and merge");
  assert.ok(most.cover > half.cover + .15 && Math.max(...most.sizes) > .5 * most.sizes.reduce((a, b) => a + b, 0), "mostly one broken mass");
  const deck = (await look({ ...fair, cloud: 1, deck: 1, rain: .2 })).grid, flat = deck.flat();
  const closed = patches(deck, .08);
  assert.ok(closed.cover > .97 && closed.sizes.length === 1, "overcast is one continuous layer");
  assert.ok(mean(flat) > .25 && mean(flat) < .85, "that the city still shows through");
  assert.ok(spread(flat) > .12, "with thinner and thicker patches");
});

test("shadows are cast from the clouds above them, and frames reuse every GPU resource", options, async (t) => {
  const look = await open(t);
  const first = await look({ ...fair, cloud: .45 }, 30);
  const { pairs } = first, [ms, ma] = [mean(pairs.map((p) => p[0])), mean(pairs.map((p) => p[1]))];
  const cov = mean(pairs.map(([s, a]) => (s - ms) * (a - ma)));
  const r = cov / Math.sqrt(mean(pairs.map(([s]) => (s - ms) ** 2)) * mean(pairs.map(([, a]) => (a - ma) ** 2)));
  assert.ok(r > .8, "shadow and cloud line up along the sun: " + r);
  let last = first;
  for (let i = 1; i <= 30; i++) last = await look({ ...fair, cloud: .45 }, 30 + i * .05, false);
  assert.deepEqual(last.memory, first.memory, "no texture or geometry made per frame");
  assert.equal(last.counts.clouds - first.counts.clouds, 30);
  assert.equal(last.level, 2, "a pinned high tier, one level less with the whole city in view");
});
