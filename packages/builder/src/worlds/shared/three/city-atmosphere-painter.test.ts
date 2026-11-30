import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import { fileURLToPath } from "node:url";
import { citySoftwarePainter } from "../view/city-software-painter.ts";
import { cityMesh } from "./city-mesh.ts";
import { cityLighting } from "../layout/city-lighting.ts";
import { trafficInstances } from "./traffic-models.ts";
import type { Page } from "playwright-core";
import type { Backend, GlCounters } from "../view/painter-test-support.ts";
import type { SoftwareCanvas } from "../view/city-software-painter.ts";
import type { PaintOverlay } from "../view/city-software-support.ts";
import type { SceneCamera } from "../layout/scene-camera.ts";
import type { CityLight } from "../layout/city-lighting.ts";
import type { CityMesh } from "./city-mesh.ts";

declare global { interface Window { probe(backend: Backend): Probe } }

type MakeMesh = typeof cityMesh;
type MakeLight = typeof cityLighting;
type MakeTraffic = typeof trafficInstances;
type Rgba = number[];
type Pixel = [number, number, number, number];
interface Painter { draw(...args: unknown[]): boolean; dispose(): void }
// A weather stream the test builds by hand.
interface Stream { data: Float32Array; count: number; revision: number; closed?: boolean }
type Atmosphere = Partial<Record<"ground" | "lamps" | "clouds" | "rain", Stream>>;
// A WebGL counter view of the test painter.
interface GlProbe { getError(): number; restore(): void; readonly uploads: number; readonly buffers: number; readonly released: number }

function inspect(backend: Backend, cityPainter: (canvas: SoftwareCanvas, mesh: CityMesh) => Painter, cityMesh: MakeMesh,
  cityLighting: MakeLight, trafficInstances: MakeTraffic, countGl?: () => GlCounters) {
  const w = 160, h = 100;
  let canvas: HTMLCanvasElement | SoftwareCanvas, read: () => Uint8ClampedArray, gl: GlProbe | undefined, puts = 0;
  const uploaded = () => gl?.uploads ?? 0;
  if (typeof document === "undefined") {
    const pixels = new Uint8ClampedArray(w*h*4);
    const ctx = {
      createImageData: (width: number, height: number) => ({ width, height, data: new Uint8ClampedArray(width*height*4) }),
      putImageData(image: { data: Uint8ClampedArray }, x: number, y: number, l: number, t: number, width: number, height: number) {
        puts++;
        for (let row = t; row < t+height; row++) {
          const at = 4*(row*w+l); pixels.set(image.data.subarray(at, at+4*width), at);
        }
      },
    };
    canvas = { width: w, height: h, getContext: (type: "2d") => type === "2d" ? ctx : null };
    read = () => pixels.slice();
  } else {
    const real = document.createElement("canvas"); real.width = w; real.height = h;
    canvas = real;
    const get = real.getContext.bind(real);
    const counters = backend === "software" || !countGl ? null : countGl();
    if (counters) gl = {
      getError: () => counters.error(), restore: () => counters.restore(),
      get uploads() { return counters.uploads + counters.rewrites; }, get buffers() { return counters.created; }, get released() { return counters.deleted; },
    };
    if (backend === "software") Object.assign(real, { getContext: (type: string, options?: CanvasRenderingContext2DSettings) => type === "2d" ? get(type, options) : null });
    const dst = document.createElement("canvas"); dst.width = w; dst.height = h;
    const ctx = dst.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("no 2d context");
    read = () => { ctx.clearRect(0,0,w,h); ctx.drawImage(real,0,0); return ctx.getImageData(0,0,w,h).data; };
  }
  const camera: SceneCamera = { w, h, ox: w/2, oy: h/2, scale: 4, fit: 4, center: [0,0,0], front: [0,1,0], right: [1,0,0], down: [0,0,1],
    project: ([x = 0, y = 0, z = 0]) => ({ x: w/2+4*x, y: h/2+4*z, depth: y }) };
  const surface = cityMesh();
  surface.ground(0,0,38,22,0,"#404040");
  surface.ground(-5,0,6,6,4,"#98643a");
  const cover = cityMesh(); cover.ground(5,0,3,3,5,"#687a89");
  const end = surface.vertices.length/6;
  const overlay: PaintOverlay = { id: "cover", first: end, end, layers: [{ mesh: cover, alpha: 1 }] };
  const traffic = trafficInstances([{ id: "car", mode: "car", at: [5,0,0], heading: 0 }]);
  const painter = cityPainter(canvas, surface);
  const stream = (points: number[][]): Stream => ({ data: new Float32Array(points.flat()), count: points.length, revision: 0 });
  const quad = (x: number, z: number, rx: number, rz: number, y: number, rgba: Rgba): Stream => stream([[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]
    .map(([dx = 0, dz = 0]) => [x+rx*dx,y,z+rz*dz,...rgba]));
  const drop = (y: number, rgb: Rgba = [1,0,0,.85]): Stream => stream([[.125,y,-4,...rgb],[.125,y,4,...rgb]]);
  const pixel = (pixels: Uint8ClampedArray, x: number, z: number): Pixel => {
    const k = 4*(Math.floor(h/2+4*z)*w+Math.floor(w/2+4*x));
    return [pixels[k] ?? 0, pixels[k+1] ?? 0, pixels[k+2] ?? 0, pixels[k+3] ?? 0];
  };
  const same = (a: ArrayLike<number>, b: ArrayLike<number>): boolean => Array.from(a).every((value,i) => value === b[i]);
  const scene = (atmosphere?: Atmosphere, lights?: CityLight, vehicles?: ReturnType<MakeTraffic>, view?: PaintOverlay) => { painter.draw(camera,1,view,vehicles,lights,atmosphere); return read(); };
  const base = scene(), ground = { ground: quad(0,0,10,5,.03,[.1,.8,.9,.7]) };
  const wet = scene(ground), parked = scene(undefined,undefined,traffic), both = scene(ground,undefined,traffic);
  const cut = scene(undefined,undefined,undefined,overlay), tucked = scene(ground,undefined,undefined,overlay);
  const far = scene({ clouds: quad(-5,0,2,2,300,[1,0,0,1]) });
  const cloud = quad(0,0,2,2,5,[0,0,1,.5]), core = quad(0,0,2,2,5,[0,0,1,1]);
  const soft = scene({ clouds: cloud }), back = scene({ clouds: cloud, rain: drop(2) }), front = scene({ clouds: cloud, rain: drop(8) });
  const hidden = scene({ clouds: core, rain: drop(2) }), solid = scene({ clouds: core });
  // These triangles face away from the top-down camera. A closed bank shows only its outward skin.
  const shell = quad(0,0,2,2,4,[.4,.8,1,.64]); shell.closed = true;
  const rear = scene({ clouds: shell });
  for (let i = 0; i < shell.count; i += 3) {
    const k = (i+1)*7, middle = shell.data.slice(k,k+7);
    shell.data.copyWithin(k,k+7,k+14); shell.data.set(middle,k+7);
  }
  shell.revision++;
  const face = scene({ clouds: shell });
  const lamps = { lamps: quad(0,0,1,1,.1,[1,.7,.24,1]) }, night = cityLighting({ light: 0 });
  const cloudDay = scene({ clouds: core }), cloudNight = scene({ clouds: core },night);
  const lightDay = scene(lamps), lightNight = scene(lamps,night), nightCloud = scene({ clouds: cloud },night);
  const first = scene(ground), loaded = uploaded(), oldPuts = puts;
  const repeat = scene(ground), extraUploads = uploaded()-loaded, extraPuts = puts-oldPuts;
  const shifted: SceneCamera = { ...camera, ox: camera.ox+29, project: ([x = 0, y = 0, z = 0]) => ({ x: camera.ox+29+4*x, y: camera.oy+4*z, depth: y }) };
  painter.draw(shifted,1,null,null,undefined,ground);
  const panned = read(), recovered = scene(ground), panUploads = uploaded()-loaded;
  for (let i = 3; i < ground.ground.data.length; i += 7) ground.ground.data[i] = .95;
  ground.ground.revision++;
  const revised = scene(ground), clear = scene(), error = gl?.getError() || 0;
  painter.dispose();
  const balanced = !gl || gl.buffers === gl.released;
  gl?.restore();
  return {
    roof: same(pixel(wet,-5,.5),pixel(base,-5,.5)), ground: !same(pixel(wet,0,.5),pixel(base,0,.5)),
    parked: !same(pixel(parked,5,0),pixel(base,5,0)) && same(pixel(parked,5,0),pixel(both,5,0)),
    cut: !same(pixel(cut,5,.5),pixel(base,5,.5)) && same(pixel(cut,5,.5),pixel(tucked,5,.5)),
    outward: same(rear,base) && !same(face,base), pan: !same(first,panned) && same(first,recovered), panUploads,
    high: pixel(far,-5,0), back: pixel(back,.125,.25), front: pixel(front,.125,.25),
    hidden: same(pixel(hidden,.125,.25),pixel(solid,.125,.25)), day: pixel(soft,.125,.25), night: pixel(nightCloud,.125,.25),
    cloudDay: pixel(cloudDay,0,0), cloudNight: pixel(cloudNight,0,0),
    lightDay: pixel(lightDay,0,0), lightNight: pixel(lightNight,0,0), repeat: same(first,repeat),
    revised: !same(revised,first), clear: same(clear,base), extraUploads, extraPuts, error, balanced,
  };
}

type Probe = ReturnType<typeof inspect>;

function check(out: Probe) {
  assert.ok(out.roof && out.ground, "rainwater remains on the street below the roof");
  assert.ok(out.parked && out.cut, "vehicles and cutaway layers occlude wet ground");
  assert.ok(out.outward && out.pan, "closed banks use their front faces and the weather follows the world during a pan");
  assert.equal(out.panUploads,0);
  assert.deepEqual(out.high, [255,0,0,255]);
  assert.ok(out.hidden, "opaque cloud hides the rain behind it");
  assert.ok(out.front[0] > out.back[0]+55 && out.back[2] > out.front[2]+55, JSON.stringify(out));
  assert.ok(out.night[2] < out.day[2]);
  assert.deepEqual(out.cloudDay, out.cloudNight, "the cloud already supplies its simulated nighttime color");
  assert.deepEqual(out.lightNight, out.lightDay);
  assert.ok(out.lightNight[0] > 250 && out.lightNight[1] > 170);
  assert.ok(out.repeat && out.revised && out.clear, "pause, same-buffer update and clear restore exact pixels");
  assert.equal(out.extraUploads,0); assert.equal(out.extraPuts,0);
  assert.equal(out.error,0); assert.ok(out.balanced);
}

test("software depth, blending, lighting and cached redraws use actual world coordinates", () => {
  check(inspect("software",(canvas, mesh) => citySoftwarePainter(canvas, mesh),cityMesh,cityLighting,trafficInstances));
});

describe.skipIf(!process.env.NOOPOLIS_PLAYWRIGHT)("the same atmospheric pixels respect roofs, cars and cloud depth in WebGL and the software painter", () => {
  let page: Page;
  beforeAll(async () => {
    const [{ chromium },{ build }] = await Promise.all([import(process.env.NOOPOLIS_PLAYWRIGHT ?? "playwright-core") as Promise<typeof import("playwright-core")>, import("esbuild")]);
    const bundle = await build({ stdin: { resolveDir: fileURLToPath(new URL(".", import.meta.url)), contents: [
      'import {countGl,testPainter} from "../view/painter-test-support.ts";import {cityMesh} from "./city-mesh.ts";',
      'import {cityLighting} from "../layout/city-lighting.ts";import {trafficInstances} from "./traffic-models.ts";',
      "window.probe = backend => ("+inspect.toString()+")(backend,(canvas,mesh) => testPainter(backend,canvas,mesh),cityMesh,cityLighting,trafficInstances,countGl);",
    ].join("\n") }, bundle: true, format: "iife", write: false });
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    page = await browser.newPage({ offline: true });
    await page.addScriptTag({ content: bundle.outputFiles[0]?.text ?? "" });
    return () => browser.close();
  });
  for (const backend of ["webgl","software"] as const)
    test(backend, async () => check(await page.evaluate(backend => window.probe(backend), backend)));
});
