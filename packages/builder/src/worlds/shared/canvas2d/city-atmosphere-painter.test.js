import assert from "node:assert/strict";
import { beforeAll, describe, test } from "vitest";
import { fileURLToPath } from "node:url";
import { cityPainter } from "./city-painter.js";
import { cityMesh } from "./city-mesh.js";
import { cityLighting } from "./city-lighting.js";
import { trafficInstances } from "./traffic-models.js";

function inspect(backend, cityPainter, cityMesh, cityLighting, trafficInstances) {
  const w = 160, h = 100;
  let canvas, read, gl, uploads = 0, puts = 0, buffers = 0, released = 0;
  if (typeof document === "undefined") {
    const pixels = new Uint8ClampedArray(w*h*4);
    const ctx = {
      createImageData: (width, height) => ({ width, height, data: new Uint8ClampedArray(width*height*4) }),
      putImageData(image, x, y, l, t, width, height) {
        puts++;
        for (let row = t; row < t+height; row++) {
          const at = 4*(row*w+l); pixels.set(image.data.subarray(at, at+4*width), at);
        }
      },
    };
    canvas = { width: w, height: h, getContext: type => type === "2d" ? ctx : null };
    read = () => pixels.slice();
  } else {
    canvas = document.createElement("canvas"); canvas.width = w; canvas.height = h;
    const get = canvas.getContext.bind(canvas);
    gl = backend === "software" ? null : get("webgl", { antialias: true, alpha: true });
    if (backend !== "software" && !gl) throw Error("Missing WebGL");
    if (gl) {
      for (const [key, mark] of [["bufferSubData", () => uploads++], ["createBuffer", () => buffers++],
        ["deleteBuffer", () => released++]]) {
        const original = gl[key].bind(gl);
        gl[key] = (...args) => { mark(); return original(...args); };
      }
      if (backend === "plain") {
        const ext = gl.getExtension.bind(gl);
        gl.getExtension = name => name === "ANGLE_instanced_arrays" ? null : ext(name);
      }
    }
    canvas.getContext = (type, ...args) => type === "webgl" ? gl : get(type, ...args);
    const dst = document.createElement("canvas"); dst.width = w; dst.height = h;
    const ctx = dst.getContext("2d", { willReadFrequently: true });
    read = () => { ctx.clearRect(0,0,w,h); ctx.drawImage(canvas,0,0); return ctx.getImageData(0,0,w,h).data; };
  }
  const camera = { w, h, ox: w/2, oy: h/2, scale: 4, front: [0,1,0], right: [1,0,0], down: [0,0,1],
    project: ([x,y,z]) => ({ x: w/2+4*x, y: h/2+4*z, depth: y }) };
  const surface = cityMesh();
  surface.ground(0,0,38,22,0,"#404040");
  surface.ground(-5,0,6,6,4,"#98643a");
  const cover = cityMesh(); cover.ground(5,0,3,3,5,"#687a89");
  const end = surface.vertices.length/6;
  const overlay = { id: "cover", first: end, end, layers: [{ mesh: cover, alpha: 1 }] };
  const traffic = trafficInstances([{ id: "car", mode: "car", at: [5,0,0], heading: 0 }]);
  const painter = cityPainter(canvas, surface);
  const stream = points => ({ data: new Float32Array(points.flat()), count: points.length, revision: 0 });
  const quad = (x,z,rx,rz,y,rgba) => stream([[-1,-1],[1,-1],[1,1],[-1,-1],[1,1],[-1,1]]
    .map(([dx,dz]) => [x+rx*dx,y,z+rz*dz,...rgba]));
  const drop = (y,rgb=[1,0,0,.85]) => stream([[.125,y,-4,...rgb],[.125,y,4,...rgb]]);
  const pixel = (pixels,x,z) => Array.from(pixels.subarray(4*(Math.floor(h/2+4*z)*w+Math.floor(w/2+4*x)),
    4*(Math.floor(h/2+4*z)*w+Math.floor(w/2+4*x))+4));
  const same = (a,b) => a.every((value,i) => value === b[i]);
  const scene = (atmosphere, lights, vehicles, view) => { painter.draw(camera,1,view,vehicles,lights,atmosphere); return read(); };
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
  const first = scene(ground), loaded = uploads, oldPuts = puts;
  const repeat = scene(ground), extraUploads = uploads-loaded, extraPuts = puts-oldPuts;
  const shifted = { ...camera, ox: camera.ox+29, project: ([x,y,z]) => ({ x: camera.ox+29+4*x, y: camera.oy+4*z, depth: y }) };
  painter.draw(shifted,1,null,null,undefined,ground);
  const panned = read(), recovered = scene(ground), panUploads = uploads-loaded;
  for (let i = 3; i < ground.ground.data.length; i += 7) ground.ground.data[i] = .95;
  ground.ground.revision++;
  const revised = scene(ground), clear = scene(), error = gl?.getError() || 0;
  painter.dispose();
  return {
    roof: same(pixel(wet,-5,.5),pixel(base,-5,.5)), ground: !same(pixel(wet,0,.5),pixel(base,0,.5)),
    parked: !same(pixel(parked,5,0),pixel(base,5,0)) && same(pixel(parked,5,0),pixel(both,5,0)),
    cut: !same(pixel(cut,5,.5),pixel(base,5,.5)) && same(pixel(cut,5,.5),pixel(tucked,5,.5)),
    outward: same(rear,base) && !same(face,base), pan: !same(first,panned) && same(first,recovered), panUploads,
    high: pixel(far,-5,0), back: pixel(back,.125,.25), front: pixel(front,.125,.25),
    hidden: same(pixel(hidden,.125,.25),pixel(solid,.125,.25)), day: pixel(soft,.125,.25), night: pixel(nightCloud,.125,.25),
    cloudDay: pixel(cloudDay,0,0), cloudNight: pixel(cloudNight,0,0),
    lightDay: pixel(lightDay,0,0), lightNight: pixel(lightNight,0,0), repeat: same(first,repeat),
    revised: !same(revised,first), clear: same(clear,base), extraUploads, extraPuts, error, balanced: buffers === released,
  };
}

function check(out) {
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
  check(inspect("software",cityPainter,cityMesh,cityLighting,trafficInstances));
});

describe.skipIf(!process.env.NOOPOLIS_PLAYWRIGHT)("the same atmospheric pixels respect roofs, cars and cloud depth across all three browser paths", () => {
  let page;
  beforeAll(async () => {
    const [{ chromium },{ build }] = await Promise.all([import(process.env.NOOPOLIS_PLAYWRIGHT), import("esbuild")]);
    const bundle = await build({ stdin: { resolveDir: fileURLToPath(new URL(".", import.meta.url)), contents: [
      'import {cityPainter} from "./city-painter.js";import {cityMesh} from "./city-mesh.js";',
      'import {cityLighting} from "./city-lighting.js";import {trafficInstances} from "./traffic-models.js";',
      "window.probe = backend => ("+inspect.toString()+")(backend,cityPainter,cityMesh,cityLighting,trafficInstances);",
    ].join("\n") }, bundle: true, format: "iife", write: false });
    const browser = await chromium.launch({ channel: "chrome", headless: true });
    page = await browser.newPage({ offline: true });
    await page.addScriptTag({ content: bundle.outputFiles[0].text });
    return () => browser.close();
  });
  for (const backend of ["instanced","plain","software"])
    test(backend, async () => check(await page.evaluate(backend => window.probe(backend), backend)));
});
