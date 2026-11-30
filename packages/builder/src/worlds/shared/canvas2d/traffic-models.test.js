import assert from "node:assert/strict";
import { test } from "vitest";
import { fileURLToPath } from "node:url";
import { trafficInstances } from "./traffic-models.js";
import { trafficPoint, trafficVisible } from "./traffic-render.js";
import { transitSize } from "../../engines/street/layout/street-transit-fleet.ts";

const pose = (mode, extra = {}) => ({ id: "relay-001", mode, at: [3, 0, 5], heading: 0, ...extra });
function dimensions(item) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const face of item.mesh.faces) for (const point of face.points) {
    trafficPoint(point, item).forEach((value, i) => { min[i] = Math.min(min[i], value); max[i] = Math.max(max[i], value); });
  }
  return max.map((n, i) => n - min[i]);
}

test("street models face along the route and stay in scale with actual doors", () => {
  const instances = trafficInstances(["Walk", "Car", "Bicycle", "Train", "Bus", "Cart", "Horse", "Boat"].map(mode => pose(mode)));
  assert.deepEqual(instances.map(item => item.mode), ["walk", "drive", "cycle", "train", "bus", "cart", "horse", "boat"]);
  const [walker, car] = instances, height = dimensions(walker)[1];
  assert.ok(height > 1 && height < 1.42);
  const [child, neighbor] = trafficInstances([pose("walk", { child: true }), pose("walk", { scale: .72 })]);
  assert.ok(dimensions(child)[1] < height * .8 && dimensions(neighbor)[1] < .99);
  assert.ok(dimensions(car)[1] < height && dimensions(car)[0] < 2.5);
  const [turn] = trafficInstances([pose("drive", { heading: Math.PI / 2 })]);
  assert.ok(Math.abs(dimensions(turn)[2] - dimensions(car)[0]) < 1e-8);
  const [step] = trafficInstances([pose("walk", { stride: .24 })]);
  assert.notDeepEqual(trafficPoint([0, .02, .14], walker), trafficPoint([0, .02, .14], step));
  assert.deepEqual(trafficPoint([0, 1.08, .14], walker), trafficPoint([0, 1.08, .14], step));
  const [queued] = trafficInstances([pose("walk", { moving: true, stride: .24, footFlow: "waiting" })]);
  assert.equal(queued.body.idle, true);
  assert.equal(queued.step, 0);
});

test("the regional train, streetcar and bus have distinct bodies inside their native clearance", () => {
  const service = trafficInstances(["train","tram","bus"].map(mode => pose(mode)));
  assert.equal(new Set(service.map(item => item.mesh)).size,3);
  for (const item of service) {
    const [length,height,width] = dimensions(item), clearance = transitSize(item.mode,1);
    for (const [index,size] of [length,width,height].entries()) assert.ok(size <= clearance[index] && size > clearance[index]*.85);
  }
  assert.ok(dimensions(service[0])[0] > dimensions(service[1])[0]*1.35);
});

test("colors share vehicle meshes, joined passengers share their ride, and the camera culls distant bodies", () => {
  const [first, other] = trafficInstances([pose("Car"), pose("drive", { id: "echo-002" })]);
  assert.equal(first.mesh, other.mesh);
  assert.notDeepEqual(first.ink, other.ink);
  const trip = trafficInstances([pose("Bus", { rideId: "route-a", child: true }), pose("Bus", { id: "echo-002", rideId: "route-a" }),
    pose("walk", { offstage: true })]);
  assert.equal(trip.length, 1);
  assert.equal(trip[0].scale, 1);
  assert.equal(trafficInstances([pose("Bus", { rideId: "route-a" }),
    pose("Bus", { id: "later", rideId: "route-a", at: [4, 0, 5] })]).length, 2);
  assert.deepEqual(trafficInstances([pose("drive", { rideId: "family" })])[0].ink, first.ink);
  const cam = { project: ([x, , z]) => ({ x, y: z }), w: 10, h: 10, scale: 1 };
  assert.ok(trafficVisible(first, cam));
  assert.equal(trafficVisible({ ...first, at: [25, 0, 10] }, cam), false);
});

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("moving vehicles share city depth in WebGL, plain WebGL and the software renderer", { skip: !driver }, async t => {
  const [{ chromium }, { build }] = await Promise.all([import(driver), import("esbuild")]);
  const bundle = await build({ stdin: {
    contents: `
      import {cityMesh,illuminated} from "./city-mesh.js";
      import {cityLighting} from "./city-lighting.js";
      import { cityCamera, cityPainter } from "./city-painter.js";
      import { trafficInstances } from "./traffic-models.js";
      window.inspectTraffic = backend => {
        const canvas = document.createElement("canvas");
        canvas.width = 384; canvas.height = 220;
        const get = canvas.getContext.bind(canvas);
        const gl = backend === "software" ? null : get("webgl", { alpha: true, antialias: true });
        if (backend !== "software" && !gl) throw Error("WebGL unavailable");
        let largestBatch = 0, uploads = 0;
        if (gl) {
          const upload = gl.bufferData.bind(gl);
          gl.bufferData = (target, data, usage) => { if (usage === gl.STATIC_DRAW) uploads++; return upload(target,data,usage); };
        }
        if (backend === "instanced") {
          const instances = gl.getExtension("ANGLE_instanced_arrays");
          const draw = instances.drawArraysInstancedANGLE.bind(instances);
          instances.drawArraysInstancedANGLE = (type,start,count,bodies) => {
            largestBatch = Math.max(largestBatch,bodies); return draw(type,start,count,bodies);
          };
        }
        if (backend === "plain") {
          const extension = gl.getExtension.bind(gl);
          gl.getExtension = name => name === "ANGLE_instanced_arrays" ? null : extension(name);
        }
        canvas.getContext = (type, ...args) => type === "webgl" ? gl : get(type, ...args);
        const readCanvas = document.createElement("canvas");
        readCanvas.width = canvas.width; readCanvas.height = canvas.height;
        const read = readCanvas.getContext("2d", { willReadFrequently: true });
        const mesh = cityMesh();
        mesh.ground(0, 0, 14, 12, -.02, "#93846c");
        mesh.box(0, 0, 0, 5.2, 3.35, .85, "#a27665");
        mesh.box(0, 1.2, .44, 1, .8, .03, illuminated("#527d89"));
        const painter = cityPainter(canvas, mesh);
        const camera = cityCamera([-7,7,-6,6], 3, { yaw:0,tilt:.44,zoom:1,orbitPan:{x:0,y:0} },
          canvas.width, canvas.height, false, [0, .8, 0]);
        const picture = (specs, lighting) => {
          painter.draw(camera, 1, null, trafficInstances(specs), lighting);
          read.clearRect(0,0,canvas.width,canvas.height);
          read.drawImage(canvas,0,0);
          return read.getImageData(0,0,canvas.width,canvas.height).data;
        };
        const base = picture([]);
        const changed = data => {
          let pixels = 0, x = 0;
          for (let i=0; i<data.length; i+=4) if (Math.abs(data[i]-base[i])+Math.abs(data[i+1]-base[i+1])+Math.abs(data[i+2]-base[i+2]) > 8) {
            pixels++; x += (i / 4) % canvas.width;
          }
          return { pixels, x: x/(pixels || 1) };
        };
        const moving = (x,z) => ({id:"car", mode:"drive",at:[x,0,z],heading:0});
        const behind = changed(picture([moving(0,-1.1)]));
        const loaded = uploads;
        const before = changed(picture([moving(-2.4,2.3)])), after = changed(picture([moving(2.4,2.3)]));
        const parked = changed(picture([moving(2.4,2.3)]));
        const paired = changed(picture([moving(-2.4,2.3), {...moving(2.4,2.3), id:"other"}]));
        const cleared = changed(picture([]));
        const night = picture([], cityLighting({ light: 0 }));
        let amber = 0, dark = 0;
        for (let i = 0; i < night.length; i += 4) if (night[i + 3] > 250) {
          if (night[i] > 250 && Math.abs(night[i + 1] - 201) <= 2 && Math.abs(night[i + 2] - 122) <= 2) amber++;
          if (night[i] < base[i] * .5) dark++;
        }
        const restored = changed(picture([])).pixels;
        painter.dispose();
        return { behind, before, after, parked, paired, cleared, largestBatch, newUploads: uploads-loaded, amber, dark, restored };
      };`,
    resolveDir: fileURLToPath(new URL(".", import.meta.url)),
  }, bundle: true, write: false, format: "iife", logLevel: "silent" });
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  await page.context().setOffline(true);
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  for (const backend of ["instanced", "plain", "software"]) {
    const result = await page.evaluate(b => window.inspectTraffic(b), backend);
    assert.equal(result.behind.pixels, 0, backend + " draws the closed wall in front of the car");
    assert.ok(result.before.pixels > 70 && result.after.pixels > 70);
    assert.ok(result.after.x > result.before.x + 35);
    assert.deepEqual(result.parked, result.after);
    assert.ok(result.paired.pixels > result.after.pixels * 1.7);
    assert.equal(result.cleared.pixels, 0);
    assert.ok(result.amber > 30 && result.dark > 1000, backend + " lights the window and darkens the street");
    assert.equal(result.restored, 0, backend + " restores the daylight colour without rebuilding the scene");
    assert.equal(result.newUploads, 0, "changing position or paint does not allocate another GPU model");
    if (backend === "instanced") assert.equal(result.largestBatch, 2);
  }
});
