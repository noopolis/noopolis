import assert from "node:assert/strict";
import { test } from "vitest";
import { fileURLToPath } from "node:url";

function compareBodies(backend, cityPainter, cityCamera, cityMesh, trafficInstances, detailedRobotParts, placeAt) {
  const canvas = document.createElement("canvas");
  canvas.width = 280; canvas.height = 180;
  const context = canvas.getContext.bind(canvas);
  const gl = backend === "software" ? null : context("webgl", { alpha: true, antialias: true });
  if (!gl && backend !== "software") throw Error("WebGL unavailable");
  const buffers = new Set();
  let uploads = 0;
  if (gl) {
    const create = gl.createBuffer.bind(gl), remove = gl.deleteBuffer.bind(gl), upload = gl.bufferData.bind(gl);
    gl.createBuffer = () => { const buffer = create(); buffers.add(buffer); return buffer; };
    gl.deleteBuffer = buffer => { buffers.delete(buffer); remove(buffer); };
    gl.bufferData = (target, data, usage) => { if (usage === gl.STATIC_DRAW) uploads++; upload(target, data, usage); };
    if (backend === "plain") {
      const extension = gl.getExtension.bind(gl);
      gl.getExtension = name => name === "ANGLE_instanced_arrays" ? null : extension(name);
    } else if (!gl.getExtension("ANGLE_instanced_arrays")) throw Error("Instancing unavailable");
  }
  canvas.getContext = (type, ...args) => type === "webgl" ? gl : context(type, ...args);
  const read = document.createElement("canvas");
  read.width = canvas.width; read.height = canvas.height;
  const ctx = read.getContext("2d", { willReadFrequently: true });
  const room = cityMesh(), painter = cityPainter(canvas, room);
  const camera = zoom => cityCamera([-2.5,2.5,-1,1], 1.6,
    { yaw: Math.PI / 2, tilt: .24, zoom, orbitPan: { x: 0, y: 0 } }, canvas.width, canvas.height, false, [0,.58,0]);
  const close = camera(1.7), far = camera(.22);
  const id = "curious-rivet", walker = trafficInstances([{ id, mode: "walk", at: [0,0,0], heading: .26, stride: .16 }])[0];
  const hardware = walker.body.hardware;
  const rich = (posture, item) => detailedRobotParts(hardware, posture).map(mesh => ({ ...item, mesh, body: undefined }));
  const low = { ...walker, body: undefined };
  function picture(cam, traffic, overlay, motion) {
    painter.draw(cam, 1, overlay, traffic, undefined, undefined, undefined, id, motion);
    ctx.clearRect(0, 0, read.width, read.height);
    ctx.drawImage(canvas, 0, 0);
    return ctx.getImageData(0,0,read.width,read.height).data;
  }
  function difference(a, b) {
    let n = 0;
    for (let i = 0; i < a.length; i += 4)
      if (Math.abs(a[i] - b[i]) + Math.abs(a[i+1] - b[i+1]) + Math.abs(a[i+2] - b[i+2]) + Math.abs(a[i+3] - b[i+3]) > 6) n++;
    return n;
  }
  function opacity(solid, faded) {
    let visible = 0, half = 0;
    for (let i = 3; i < solid.length; i += 4) if (solid[i] === 255) {
      visible++;
      if (faded[i] >= 124 && faded[i] <= 132) half++;
    }
    return half / visible;
  }
  const farAuto = picture(far, [walker]), farCheap = picture(far, [low]);
  const nearAuto = picture(close, [walker]), warmed = uploads;
  const nearRepeat = picture(close, [walker]), reuploads = uploads - warmed;
  const nearManual = picture(close, rich("standing", walker)), nearCheap = picture(close, [low]);
  const fade = picture(close, [{ ...walker, alpha: .5 }]);
  const floor = cityMesh(), marker = { id, ...walker.body, at: walker.at, heading: walker.heading,
    scale: walker.scale, ink: walker.ink, posture: "seated" };
  floor.robotBodies.push(marker);
  floor.tag(id); floor.figure(id);
  floor.box(0,0,0,.5,1.1,.5,"#00ff00");
  const cut = (alpha = 1, hidden) => ({ replaceAll: true, hidden, layers: [{ mesh: floor, alpha }] });
  const unseen = new Set([id]), empty = picture(close, null, cut(1, unseen));
  const seat = picture(close, null, cut()), seatHalf = picture(close, null, cut(.5));
  const seatManual = picture(close, rich("seated", { ...walker, step: 0 }), cut(1, unseen));
  const point = close.project([0,.5,0]), picked = placeAt(room, close, point.x, point.y, cut());
  const absent = picture(close, null, cut(1, unseen));
  const wall = cityMesh();
  wall.box(1.3,-1,0,.3,3.4,4.5,"#b3ad88");
  const closed = { replaceAll: true, layers: [{ mesh: floor, alpha: 1 }, { mesh: wall, alpha: 1 }] };
  const blocked = picture(close, [walker], closed);
  const wallOnly = picture(close, null, { replaceAll: true, layers: [closed.layers[1]] });
  const sleeper = trafficInstances([{ id, mode: "walk", posture: "sleeping", at: [0,0,0], heading: 1.14 }])[0];
  const sleepAuto = picture(close, [sleeper]), sleepManual = picture(close, rich("sleeping", sleeper));
  const farSleep = picture(far, [sleeper]), farSleepCheap = picture(far, [{ ...sleeper, body: undefined }]);
  const motion = tick => ({ tick, minute: 380, reducedMotion: false });
  const initial = picture(close, null, cut(), motion(0));
  const idleChange = Math.max(...[1, 3, 7].map(t => difference(initial, picture(close, null, cut(), motion(t)))));
  const frozen = picture(close, null, cut(), motion(0));
  const reduced = picture(close, null, cut(), { ...motion(3), reducedMotion: true });
  const eligibility = [
    painter.draw(far, 1, cut()), painter.draw(close, 1, cut(1, unseen), [walker]),
    painter.draw(close, 1, cut()), painter.draw(close, 1, cut(), null, undefined, undefined, undefined, id, {reducedMotion:true}),
  ];
  // A whole building thumbnail can supply its furnished figures directly on the base mesh.
  painter.replace(floor);
  const baseActor = picture(close, null, null, motion(0));
  const cacheChange = Math.max(...[1, 3, 7].map(t => difference(baseActor, picture(close, null, null, motion(t)))));
  const errors = gl?.getError() ?? 0;
  painter.dispose();
  return { far: difference(farAuto, farCheap), close: difference(nearAuto, nearManual),
    repeat: difference(nearAuto, nearRepeat), detail: difference(nearAuto, nearCheap), stepOpacity: opacity(nearAuto, fade),
    seat: difference(seat, seatManual), seatOpacity: opacity(seat, seatHalf), seatArea: difference(seat, empty),
    absent: difference(absent, empty), wall: difference(blocked, wallOnly), picked, reuploads, buffers: buffers.size, errors,
    sleep: difference(sleepAuto, sleepManual), farSleep: difference(farSleep, farSleepCheap), idleChange, cacheChange,
    paused: difference(initial, frozen), reduce: difference(reduced, seat), eligibility };
}

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("each city painter draws the actual avatar, seats, floor fades and occluding walls", { skip: !driver }, async t => {
  const [{ chromium }, { build }] = await Promise.all([import(driver), import("esbuild")]);
  const bundle = await build({ stdin: { contents: `
    import {cityCamera,cityPainter,placeAt} from "../render/city-painter.js";
    import {cityMesh} from "../graphics/city-mesh.js";
    import {trafficInstances} from "../render/traffic-models.js";
    import {detailedRobotParts} from "./robot-body.js";
    window.sample = backend => (${compareBodies.toString()})(backend,cityPainter,cityCamera,cityMesh,trafficInstances,detailedRobotParts,placeAt);
  `, resolveDir: fileURLToPath(new URL(".", import.meta.url)) }, bundle: true, write: false, logLevel: "silent" });
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  await page.context().setOffline(true);
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  for (const backend of ["instanced", "plain", "software"]) {
    const result = await page.evaluate(name => window.sample(name), backend);
    const info = backend + " " + JSON.stringify(result);
    for (const field of ["far", "close", "repeat", "seat", "absent", "wall", "reuploads", "buffers", "errors",
      "sleep", "farSleep", "paused", "reduce"])
      assert.equal(result[field], 0, info);
    assert.equal(result.picked, "curious-rivet", info);
    assert.deepEqual(result.eligibility, [false, false, true, true], info);
    assert.ok(result.detail > 150 && result.seatArea > 400, info);
    assert.ok(result.idleChange > 5 && result.cacheChange > 5, info);
    assert.ok(result.stepOpacity > .9 && result.seatOpacity > .9, info);
  }
});
