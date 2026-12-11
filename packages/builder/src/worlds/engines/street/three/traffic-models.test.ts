import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { PERSON_MODEL_HEIGHT } from "../../../shared/layout/index.ts";
import { fileURLToPath } from "node:url";
import { cityById } from "../layout/city-registry.ts";
import { trafficInstances } from "../../../shared/three/index.ts";
import type { TrafficInstance, TrafficMode, TrafficPose } from "../../../shared/three/index.ts";
import { trafficPoint, trafficVisible } from "../../../shared/layout/index.ts";
import { transitSize } from "../layout/street-transit-fleet.ts";
import type { TransitMode } from "../layout/street-transit-fleet.ts";
import { launchChrome } from "../../../../../scripts/chrome-driver.ts";
import { must } from "../../../shared/layout/layout-test-support.ts";

const pose = (mode: string, extra: TrafficPose = {}): TrafficPose => ({ id: "relay-001", mode, at: [3, 0, 5], heading: 0, ...extra });
// The bounding box of a model in the world: length, height and width.
function dimensions(item: TrafficInstance): [number, number, number] {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
  for (const face of item.mesh.faces) for (const point of face.points) {
    trafficPoint(point, item).forEach((value, i) => { min[i] = Math.min(min[i] ?? Infinity, value); max[i] = Math.max(max[i] ?? -Infinity, value); });
  }
  const [x = 0, y = 0, z = 0] = max.map((n, i) => n - (min[i] ?? 0));
  return [x, y, z];
}
const transit = (mode: TrafficMode): TransitMode => {
  assert.ok(mode === "bus" || mode === "train" || mode === "tram");
  return mode;
};

test("street models face along the route and stay in scale with actual doors", () => {
  const instances = trafficInstances(["Walk", "Car", "Bicycle", "Train", "Bus", "Cart", "Horse", "Boat"].map(mode => pose(mode)));
  assert.deepEqual(instances.map(item => item.mode), ["walk", "drive", "cycle", "train", "bus", "cart", "horse", "boat"]);
  const [walker, car] = instances;
  assert.ok(walker && car);
  const height = dimensions(walker)[1];
  assert.ok(height > 1 && height < 1.42);
  const [child, neighbor] = trafficInstances([pose("walk", { child: true }), pose("walk", { scale: .72 })]);
  assert.ok(child && neighbor);
  assert.ok(dimensions(child)[1] < height * .8 && dimensions(neighbor)[1] < .99);
  // A saloon stands lower than a person and is about 2.7 people long (4.7 m beside 1.72 m).
  assert.ok(dimensions(car)[1] < PERSON_MODEL_HEIGHT * .9 && dimensions(car)[1] > PERSON_MODEL_HEIGHT * .8);
  assert.ok(Math.abs(dimensions(car)[0] / PERSON_MODEL_HEIGHT - 4.7 / 1.72) < .12);
  const [turn] = trafficInstances([pose("drive", { heading: Math.PI / 2 })]);
  assert.ok(turn);
  assert.ok(Math.abs(dimensions(turn)[2] - dimensions(car)[0]) < 1e-8);
  const [step] = trafficInstances([pose("walk", { stride: .24 })]);
  assert.ok(step);
  assert.notDeepEqual(trafficPoint([0, .02, .14], walker), trafficPoint([0, .02, .14], step));
  const headStill = trafficPoint([0, 1.08, .14], walker), headStep = trafficPoint([0, 1.08, .14], step);
  assert.equal(headStep[0], headStill[0]);
  assert.equal(headStep[2], headStill[2]);
  assert.ok(headStep[1] > headStill[1] && headStep[1] - headStill[1] < .05);
  const [queued] = trafficInstances([pose("walk", { moving: true, stride: .24, footFlow: "waiting" })]);
  assert.equal(queued?.body?.idle, true);
  assert.equal(queued?.step, 0);
});

test("the regional train, streetcar and bus have distinct bodies inside their native clearance", () => {
  const service = trafficInstances(["train","tram","bus"].map(mode => pose(mode)));
  assert.equal(new Set(service.map(item => item.mesh)).size,3);
  for (const item of service) {
    const [length,height,width] = dimensions(item), clearance = transitSize(transit(item.mode),1);
    for (const [index,size] of [length,width,height].entries()) {
      const limit = clearance[index] ?? 0;
      assert.ok(size <= limit && size > limit*.85);
    }
  }
  const [train, tram] = service;
  assert.ok(train && tram);
  assert.ok(dimensions(train)[0] > dimensions(tram)[0]*1.35);
});

test("a ferry line sails a harbour ferry the size of a real one, not a canal boat", () => {
  const [ferry, boat] = trafficInstances([pose("ferry", { id: "f4", driver: "d" }), pose("boat", { id: "b", driver: "d" })]);
  assert.deepEqual([ferry?.model, boat?.model], ["ferry", "boat"]);
  const [length = 0, height = 0, beam = 0] = ferry ? dimensions(ferry) : [];
  // GVB's IJ ferries are about 36 m long and 11 m wide, with the wheelhouse some 8 m over the water: in 2.4 m units.
  assert.ok(length > 14 && length < 16 && beam > 4 && beam < 5 && height > 4, [length, height, beam].join());
});

test("a skin's vehicle models keep each mode's pose and fit the line's clearance", () => {
  const vehicles = { car: "cart", bicycle: "horse", bus: "carriage", tram: "ox-wagon", train: "ox-wagon", boat: "sailboat" } as const;
  const modes = ["Car", "Bicycle", "Bus", "Tram", "Train", "Boat", "Walk"];
  const dressed = trafficInstances(modes.map(mode => pose(mode, { driver: "driver-1" })), "modern", vehicles);
  assert.deepEqual(dressed.map(item => [item.mode, item.model]), [["drive", "cart"], ["cycle", "horse"], ["bus", "carriage"],
    ["tram", "ox-wagon"], ["train", "ox-wagon"], ["boat", "sailboat"], ["walk", "robot"]]);
  const plain = trafficInstances(modes.map(mode => pose(mode, { driver: "driver-1" })));
  assert.deepEqual(plain.map(item => item.model), ["car", "bicycle", "bus", "tram", "train", "boat", "robot"]);
  for (const [i, item] of dressed.entries()) {
    assert.deepEqual([item.at, item.heading, item.scale], [plain[i]?.at, plain[i]?.heading, plain[i]?.scale]);
    assert.notEqual(item.mesh, plain[i]?.mode === "walk" ? undefined : plain[i]?.mesh);
  }
  // A cart for a car and a horse for a bicycle carry their driver on the seat, as native carts and horses do.
  assert.equal(dressed[0]?.body?.posture, "riding");
  assert.equal(dressed[1]?.body?.posture, "riding");
  for (const item of dressed.slice(2, 5)) {
    const [length, , width] = dimensions(item), [limitLength = 0, limitWidth = 0] = transitSize(transit(item.mode), 1);
    assert.ok(length <= limitLength && length > limitLength * .85, item.mode + " length " + length);
    assert.ok(width <= limitWidth, item.mode + " width " + width);
  }
  assert.ok(dimensions(must(dressed[4]))[0] > dimensions(must(dressed[3]))[0] * 1.35, "a train's wagon is longer than a tram's");
});

test("Paris RATP bus and Metro models fit mode clearances and support occupied cabins", () => {
  const [bus, metro] = trafficInstances([
    pose("bus", { id: "ratp-b1", service: "line-bus-69", vehicleModel: "ratp-bus", passengers: ["alice", "bob"] }),
    pose("train", { id: "ratp-m6", service: "line-m6", vehicleModel: "ratp-metro", passengers: ["cara", "dan"] }),
  ]);
  assert.ok(bus && metro);
  assert.equal(bus.model, "ratp-bus");
  assert.equal(metro.model, "ratp-metro");
  assert.ok((bus.riders?.length ?? 0) === 2, "RATP bus seats its riders");
  assert.ok((metro.riders?.length ?? 0) === 2, "RATP Metro seats its riders");
  const [bLen, , bWid] = dimensions(bus), [bLimL = 0, bLimW = 0] = transitSize("bus", 1);
  assert.ok(bLen <= bLimL && bWid <= bLimW, `ratp-bus fits bus clearance (${bLen}x${bWid} <= ${bLimL}x${bLimW})`);
  const [mLen, , mWid] = dimensions(metro), [mLimL = 0, mLimW = 0] = transitSize("train", 1);
  assert.ok(mLen <= mLimL && mWid <= mLimW, `ratp-metro fits train clearance (${mLen}x${mWid} <= ${mLimL}x${mLimW})`);
});

test("colors share vehicle meshes, joined passengers share their ride, and the camera culls distant bodies", () => {
  const [first, other] = trafficInstances([pose("Car"), pose("drive", { id: "echo-002" })]);
  assert.ok(first && other);
  assert.equal(first.mesh, other.mesh);
  assert.notDeepEqual(first.ink, other.ink);
  const trip = trafficInstances([pose("Bus", { rideId: "route-a", child: true }), pose("Bus", { id: "echo-002", rideId: "route-a" }),
    pose("walk", { offstage: true })]);
  assert.equal(trip.length, 1);
  assert.equal(trip[0]?.scale, 1);
  assert.equal(trafficInstances([pose("Bus", { rideId: "route-a" }),
    pose("Bus", { id: "later", rideId: "route-a", at: [4, 0, 5] })]).length, 2);
  assert.deepEqual(trafficInstances([pose("drive", { rideId: "family" })])[0]?.ink, first.ink);
  const cam = { project: ([x = 0, , z = 0]: readonly number[]) => ({ x, y: z, depth: 0 }), w: 10, h: 10, scale: 1 };
  assert.ok(trafficVisible(first, cam));
  assert.equal(trafficVisible({ ...first, at: [25, 0, 10] }, cam), false);
});

test("occupied cars, buses, trams and trains emit visible interiors, seated riders and a translucent canopy", () => {
  const [parkedCar, drivingCar, emptyBus, busyBus, busyTram, emptyTrain, busyTrain] = trafficInstances([
    pose("drive", { id: "car-1", driver: "alice", parked: true }),
    pose("drive", { id: "car-2", driver: "alice", parked: false, heading: Math.PI / 2 }),
    pose("bus", { id: "bus-0", service: "line-1", passengers: [] }),
    pose("bus", { id: "bus-1", service: "line-1", passengers: ["bob", "cara"], heading: 0 }),
    pose("tram", { id: "tram-1", service: "line-2", passengers: ["dan", "eve", "fay"], heading: Math.PI }),
    pose("train", { id: "train-0", service: "rail-1", passengers: [] }),
    pose("train", { id: "train-1", service: "rail-1", passengers: ["bob", "cara"], heading: 0 }),
  ]);
  assert.ok(parkedCar && drivingCar && emptyBus && busyBus && busyTram && emptyTrain && busyTrain);
  assert.equal(parkedCar.riders, undefined);
  assert.equal(parkedCar.canopy, undefined);
  assert.equal(emptyBus.riders, undefined);
  assert.equal(emptyTrain.riders, undefined);
  assert.notEqual(drivingCar.mesh, parkedCar.mesh, "an occupied car uses the open-cabin mesh");
  assert.equal(busyBus.mesh, emptyBus.mesh, "empty and occupied buses share the open-cabin interior mesh");
  assert.equal(busyTrain.mesh, emptyTrain.mesh, "empty and occupied trains share the open-cabin interior mesh");
  assert.ok(emptyBus.canopy && emptyBus.canopy.alpha > 0 && emptyBus.canopy.alpha < 1, "an empty bus keeps its translucent canopy");
  assert.ok(emptyTrain.canopy && emptyTrain.canopy.alpha > 0 && emptyTrain.canopy.alpha < 1, "an empty train keeps its translucent canopy");
  assert.ok(busyTrain.canopy && busyTrain.canopy.alpha > 0 && busyTrain.canopy.alpha < 1);
  assert.deepEqual(busyTrain.riders?.map(r => r.id), ["bob", "cara"]);
  assert.ok(busyTrain.riders?.every(r => r.posture === "seated"));
  assert.notDeepEqual(busyTrain.riders?.[0]?.at, busyTrain.riders?.[1]?.at, "train passengers sit in separate seats");
  assert.equal(drivingCar.riders?.length, 1);
  assert.equal(drivingCar.riders?.[0]?.id, "alice");
  assert.equal(drivingCar.riders?.[0]?.posture, "riding");
  assert.equal(drivingCar.riders?.[0]?.heading, Math.PI / 2);
  assert.ok(drivingCar.canopy && drivingCar.canopy.alpha > 0 && drivingCar.canopy.alpha < 1);
  assert.deepEqual(busyBus.riders?.map(r => r.id), ["bob", "cara"]);
  assert.ok(busyBus.riders?.every(r => r.posture === "seated"));
  assert.notDeepEqual(busyBus.riders?.[0]?.at, busyBus.riders?.[1]?.at, "bus passengers sit in separate seats");
  assert.deepEqual(busyTram.riders?.map(r => r.id), ["dan", "eve", "fay"]);
  assert.ok(busyTram.canopy && busyTram.canopy.alpha < 1);
  for (const occupied of [drivingCar, busyBus, busyTram, emptyTrain, busyTrain]) {
    const [length, height, width] = dimensions(occupied);
    assert.ok(length > 1 && height > .7 && width > .8);
  }
  const [sbahn, bvgTram, bvgBus, subway, atMini, yamanote, chuo] = trafficInstances([
    pose("train", { id: "s5/1", service: "line-s5", vehicleModel: "sbahn-br481", passengers: ["bob", "cara"] }),
    pose("tram", { id: "m1/1", service: "line-m1", vehicleModel: "yellow-tram", passengers: ["dan"] }),
    pose("bus", { id: "100/1", service: "line-bus-100", vehicleModel: "double-decker-bus", passengers: ["eve", "fay"] }),
    pose("subway", { id: "u5/1", service: "line-u5", vehicleModel: "yellow-tram", underground: true, passengers: ["gus"] }),
    pose("bus", { id: "c1/1", service: "line-bus-c1", vehicleModel: "at-minibus", passengers: ["hal"] }),
    pose("train", { id: "jy/1", service: "line-jy", vehicleModel: "jr-e235", passengers: ["hana", "ken"] }),
    pose("train", { id: "jc/1", service: "line-jc", vehicleModel: "jr-e233", passengers: ["ren"] }),
  ]);
  assert.equal(sbahn?.model, "sbahn-br481");
  assert.deepEqual(sbahn?.riders?.map((r) => r.id), ["bob", "cara"]);
  assert.ok(sbahn?.canopy && sbahn.canopy.alpha < 1);
  assert.equal(bvgTram?.model, "yellow-tram");
  assert.deepEqual(bvgTram?.riders?.map((r) => r.id), ["dan"]);
  assert.equal(bvgBus?.model, "double-decker-bus");
  assert.deepEqual(bvgBus?.riders?.map((r) => r.id), ["eve", "fay"]);
  assert.equal(subway?.mode, "subway");
  assert.equal(subway?.underground, true);
  assert.equal(atMini?.model, "at-minibus");
  assert.deepEqual(atMini?.riders?.map((r) => r.id), ["hal"]);
  assert.ok(atMini?.canopy && atMini.canopy.alpha < 1);
  assert.equal(yamanote?.model, "jr-e235");
  assert.deepEqual(yamanote?.riders?.map((r) => r.id), ["hana", "ken"]);
  assert.ok(yamanote?.canopy && yamanote.canopy.alpha < 1);
  assert.equal(chuo?.model, "jr-e233");
  assert.deepEqual(chuo?.riders?.map((r) => r.id), ["ren"]);
});

test("riding bicycles emit visible bicycle geometry plus a seated rider while parked bikes stay riderless", () => {
  const [parkedBike, ridingBike] = trafficInstances([
    pose("cycle", { id: "bicycle:alice", driver: "alice", parked: true }),
    pose("cycle", { id: "bicycle:alice", driver: "alice", parked: false }),
  ]);
  assert.ok(parkedBike && ridingBike);
  assert.equal(parkedBike.body, undefined, "a parked bicycle has no seated rider");
  assert.ok(parkedBike.mesh.faces.length > 0 && parkedBike.mesh.vertices.length > 0);
  assert.equal(ridingBike.body?.posture, "riding", "a riding bicycle carries its rider on the saddle");
  const carrier = ridingBike.body?.carrierMesh;
  assert.ok(carrier && carrier.faces.length > 0 && carrier.vertices.length > 0, "a riding bicycle emits visible carrier mesh geometry");
  assert.equal(carrier.faces.length, parkedBike.mesh.faces.length, "the riding carrier matches the full bicycle frame and wheels");
  assert.ok(ridingBike.mesh.faces.length > parkedBike.mesh.faces.length, "the distant riding bicycle includes both bike and seated rider");
  assert.notEqual(parkedBike.mesh, ridingBike.mesh, "parked and riding bicycles use distinct templates");
  assert.ok(dimensions(parkedBike)[1] < dimensions(ridingBike)[1], "a parked bicycle is shorter without a seated rider");
});

test("road vehicles read style data from city configuration without hardcoded city ids in shared code", () => {
  const sharedSource = readFileSync(new URL("../../../shared/three/city-road-vehicles.ts", import.meta.url), "utf8");
  assert.doesNotMatch(sharedSource, /\b(amsterdam|berlin|paris|tokyo|florence)\b/i);
  const tokyoVehicles = cityById("tokyo").definition.traffic?.vehicles;
  const berlinVehicles = cityById("berlin").definition.traffic?.vehicles;
  assert.ok(tokyoVehicles && berlinVehicles);
  const [tokyoCar] = trafficInstances([pose("drive", { id: "car-1" })], "modern", {}, tokyoVehicles);
  const [berlinCar] = trafficInstances([pose("drive", { id: "car-1" })], "modern", {}, berlinVehicles);
  assert.ok(tokyoCar && berlinCar);
  assert.ok(dimensions(tokyoCar)[0] < dimensions(berlinCar)[0], "kei car is shorter than sedan");
  assert.notDeepEqual(tokyoCar.ink, berlinCar.ink, "distinct city car palettes produce distinct ink");
});

// What the bundled scene exposes to the page, and the pixel counts it reports.
interface TrafficProbe { pixels: number; x: number }
interface TrafficReport {
  behind: TrafficProbe; before: TrafficProbe; after: TrafficProbe; parked: TrafficProbe; paired: TrafficProbe;
  cleared: TrafficProbe; largestBatch: number; newUploads: number; amber: number; dark: number; restored: number;
}

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("moving vehicles share city depth in WebGL and the software renderer", { skip: !driver }, async t => {
  const { build } = await import("esbuild");
  const bundle = await build({ stdin: {
    contents: `
      import {cityMesh,illuminated} from "../../../shared/three/city-mesh.ts";
      import {cityLighting} from "../../../shared/layout/city-lighting.ts";
      import { sceneCamera as cityCamera } from "../../../shared/layout/scene-camera.ts";
      import { countGl, testPainter } from "../../../shared/view/painter-test-support.ts";
      import { trafficInstances } from "../../../shared/three/index.ts";
      window.inspectTraffic = backend => {
        const canvas = document.createElement("canvas");
        canvas.width = 384; canvas.height = 220;
        const gl = backend === "software" ? null : countGl();
        const readCanvas = document.createElement("canvas");
        readCanvas.width = canvas.width; readCanvas.height = canvas.height;
        const read = readCanvas.getContext("2d", { willReadFrequently: true });
        const mesh = cityMesh();
        mesh.ground(0, 0, 14, 12, -.02, "#93846c");
        mesh.box(0, 0, 0, 5.2, 3.35, .85, "#a27665");
        mesh.box(0, 1.2, .44, 1, .8, .03, illuminated("#527d89"));
        const painter = testPainter(backend, canvas, mesh);
        const camera = cityCamera([-7,7,-6,6], 3, { yaw:0,tilt:.44,zoom:1,orbitPan:{x:0,y:0} },
          canvas.width, canvas.height, false, [0, .8, 0]);
        const picture = (specs, lighting) => {
          painter.draw(camera, 1, null, trafficInstances(specs), lighting);
          read.clearRect(0,0,canvas.width,canvas.height);
          read.drawImage(canvas,0,0);
          return read.getImageData(0,0,canvas.width,canvas.height).data;
        };
        // Warm the empty night pass before counting model uploads. Its fullscreen triangle owns two static buffers.
        const nightLight = cityLighting({ light: 0 });
        picture([], nightLight);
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
        const loaded = gl?.uploads ?? 0;
        const before = changed(picture([moving(-2.4,2.3)])), after = changed(picture([moving(2.4,2.3)]));
        const parked = changed(picture([moving(2.4,2.3)]));
        const paired = changed(picture([moving(-2.4,2.3), {...moving(2.4,2.3), id:"other"}]));
        const cleared = changed(picture([]));
        const night = picture([], nightLight);
        let amber = 0, dark = 0;
        for (let i = 0; i < night.length; i += 4) if (night[i + 3] > 250) {
          if (night[i] > 250 && Math.abs(night[i + 1] - 201) <= 2 && Math.abs(night[i + 2] - 122) <= 2) amber++;
          if (night[i] < base[i] * .5) dark++;
        }
        const restored = changed(picture([])).pixels;
        const newUploads = (gl?.uploads ?? 0) - loaded, largestBatch = gl?.largestBatch ?? 0;
        painter.dispose();
        gl?.restore();
        return { behind, before, after, parked, paired, cleared, largestBatch, newUploads, amber, dark, restored };
      };`,
    resolveDir: fileURLToPath(new URL(".", import.meta.url)),
  }, bundle: true, write: false, format: "iife", logLevel: "silent" });
  const browser = await launchChrome();
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  await page.context().setOffline(true);
  await page.addScriptTag({ content: bundle.outputFiles[0]?.text ?? "" });
  for (const backend of ["webgl", "software"]) {
    const result = await page.evaluate<TrafficReport>(`window.inspectTraffic(${JSON.stringify(backend)})`);
    assert.equal(result.behind.pixels, 0, backend + " draws the closed wall in front of the car");
    assert.ok(result.before.pixels > 70 && result.after.pixels > 70);
    assert.ok(result.after.x > result.before.x + 35);
    assert.deepEqual(result.parked, result.after);
    assert.ok(result.paired.pixels > result.after.pixels * 1.7);
    assert.equal(result.cleared.pixels, 0);
    assert.ok(result.amber > 30 && result.dark > 1000, backend + " lights the window and darkens the street");
    assert.equal(result.restored, 0, backend + " restores the daylight colour without rebuilding the scene");
    assert.equal(result.newUploads, 0, "changing position or paint does not allocate another GPU model");
    if (backend === "webgl") assert.equal(result.largestBatch, 2);
  }
});
