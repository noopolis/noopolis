import assert from "node:assert/strict";
import { test } from "vitest";
import { fileURLToPath } from "node:url";
import type { cityMesh as makeCityMesh, Posture, SeatedBody } from "./city-mesh.ts";
import type { sceneCamera } from "../layout/scene-camera.ts";
import type { SceneCamera } from "../layout/scene-camera.ts";
import type { placeAt as pickAt } from "../view/scene-picking.ts";
import type { Backend, countGl as makeCountGl, testPainter as makePainter } from "../view/painter-test-support.ts";
import type { Overlay, TrafficItem } from "./scene-input.ts";
import type { detailedRobotParts as makeParts } from "./robot-body.ts";
import type { trafficInstances as makeInstances, TrafficInstance } from "./traffic-models.ts";

// What the bundled scene reports for one painter: pixel differences, and the pick and GPU counters.
interface BodyReport {
  far: number; close: number; repeat: number; detail: number; stepOpacity: number; seat: number; seatOpacity: number;
  seatArea: number; absent: number; wall: number; picked: string | null; reuploads: number; buffers: number; errors: number;
  sleep: number; farSleep: number; idleChange: number; cacheChange: number; paused: number; reduce: number;
  eligibility: boolean[];
}

// This function is serialised into the page, so it can use only its own parameters and the DOM.
function compareBodies(backend: Backend, testPainter: typeof makePainter, countGl: typeof makeCountGl,
  cityCamera: typeof sceneCamera, cityMesh: typeof makeCityMesh, trafficInstances: typeof makeInstances,
  detailedRobotParts: typeof makeParts, placeAt: typeof pickAt): BodyReport {
  const must = <T>(value: T | null | undefined): T => {
    if (value === null || value === undefined) throw new Error("missing scene value");
    return value;
  };
  const canvas = document.createElement("canvas");
  canvas.width = 280; canvas.height = 180;
  const gl = backend === "software" ? null : countGl();
  const read = document.createElement("canvas");
  read.width = canvas.width; read.height = canvas.height;
  const ctx = must(read.getContext("2d", { willReadFrequently: true }));
  const room = cityMesh(), painter = testPainter(backend, canvas, room);
  const camera = (zoom: number): SceneCamera => cityCamera([-2.5,2.5,-1,1], 1.6,
    { yaw: Math.PI / 2, tilt: .24, zoom, orbitPan: { x: 0, y: 0 } }, canvas.width, canvas.height, false, [0,.58,0]);
  const close = camera(1.7), far = camera(.22);
  const id = "curious-rivet", walker = must(trafficInstances([{ id, mode: "walk", at: [0,0,0], heading: .26, stride: .16 }])[0]);
  const body = must(walker.body), hardware = body.hardware;
  const rich = (posture: Posture, item: TrafficInstance): TrafficItem[] =>
    detailedRobotParts(hardware, posture).map(mesh => ({ ...item, mesh, body: undefined }));
  const low = { ...walker, body: undefined };
  function picture(cam: SceneCamera, traffic: readonly TrafficItem[] | null, overlay?: Overlay | null, motion?: unknown): Uint8ClampedArray {
    painter.draw(cam, 1, overlay, traffic, undefined, undefined, undefined, id, motion);
    ctx.clearRect(0, 0, read.width, read.height);
    ctx.drawImage(canvas, 0, 0);
    return ctx.getImageData(0,0,read.width,read.height).data;
  }
  const at = (data: Uint8ClampedArray, i: number): number => data[i] ?? 0;
  function difference(a: Uint8ClampedArray, b: Uint8ClampedArray): number {
    let n = 0;
    for (let i = 0; i < a.length; i += 4)
      if (Math.abs(at(a, i) - at(b, i)) + Math.abs(at(a, i+1) - at(b, i+1)) + Math.abs(at(a, i+2) - at(b, i+2)) + Math.abs(at(a, i+3) - at(b, i+3)) > 6) n++;
    return n;
  }
  function opacity(solid: Uint8ClampedArray, faded: Uint8ClampedArray): number {
    let visible = 0, half = 0;
    for (let i = 3; i < solid.length; i += 4) if (solid[i] === 255) {
      visible++;
      if (at(faded, i) >= 124 && at(faded, i) <= 132) half++;
    }
    return half / visible;
  }
  const farAuto = picture(far, [walker]), farCheap = picture(far, [low]);
  const nearAuto = picture(close, [walker]), warmed = gl?.uploads ?? 0;
  const nearRepeat = picture(close, [walker]), reuploads = (gl?.uploads ?? 0) - warmed;
  const nearManual = picture(close, rich("standing", walker)), nearCheap = picture(close, [low]);
  const fade = picture(close, [{ ...walker, alpha: .5 }]);
  const floor = cityMesh(), marker: SeatedBody = { ...body, id, at: walker.at, heading: walker.heading,
    scale: walker.scale, ink: [...walker.ink], posture: "seated" };
  floor.robotBodies.push(marker);
  floor.tag(id); floor.figure(id);
  floor.box(0,0,0,.5,1.1,.5,"#00ff00");
  const cut = (alpha = 1, hidden?: ReadonlySet<string>): Overlay => ({ replaceAll: true, ...(hidden && { hidden }), layers: [{ mesh: floor, alpha }] });
  const unseen = new Set([id]), empty = picture(close, null, cut(1, unseen));
  const seat = picture(close, null, cut()), seatHalf = picture(close, null, cut(.5));
  const seatManual = picture(close, rich("seated", { ...walker, step: 0 }), cut(1, unseen));
  const point = close.project([0,.5,0]), picked = placeAt(room, close, point.x, point.y, cut());
  const absent = picture(close, null, cut(1, unseen));
  const wall = cityMesh();
  wall.box(1.3,-1,0,.3,3.4,4.5,"#b3ad88");
  const closed: Overlay = { replaceAll: true, layers: [{ mesh: floor, alpha: 1 }, { mesh: wall, alpha: 1 }] };
  const blocked = picture(close, [walker], closed);
  const wallOnly = picture(close, null, { replaceAll: true, layers: [{ mesh: wall, alpha: 1 }] });
  const sleeper = must(trafficInstances([{ id, mode: "walk", posture: "sleeping", at: [0,0,0], heading: 1.14 }])[0]);
  const sleepAuto = picture(close, [sleeper]), sleepManual = picture(close, rich("sleeping", sleeper));
  const farSleep = picture(far, [sleeper]), farSleepCheap = picture(far, [{ ...sleeper, body: undefined } as TrafficItem]);
  const motion = (tick: number) => ({ tick, minute: 380, reducedMotion: false });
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
  const errors = gl?.error() ?? 0;
  painter.dispose();
  const buffers = gl ? gl.created - gl.deleted : 0;
  gl?.restore();
  return { far: difference(farAuto, farCheap), close: difference(nearAuto, nearManual),
    repeat: difference(nearAuto, nearRepeat), detail: difference(nearAuto, nearCheap), stepOpacity: opacity(nearAuto, fade),
    seat: difference(seat, seatManual), seatOpacity: opacity(seat, seatHalf), seatArea: difference(seat, empty),
    absent: difference(absent, empty), wall: difference(blocked, wallOnly), picked, reuploads, buffers, errors,
    sleep: difference(sleepAuto, sleepManual), farSleep: difference(farSleep, farSleepCheap), idleChange, cacheChange,
    paused: difference(initial, frozen), reduce: difference(reduced, seat), eligibility };
}

const driver = process.env.NOOPOLIS_PLAYWRIGHT;
test("each city painter draws the actual avatar, seats, floor fades and occluding walls", { skip: !driver }, async t => {
  const { chromium } = (await import(driver ?? "playwright-core")) as typeof import("playwright-core");
  const { build } = await import("esbuild");
  const bundle = await build({ stdin: { contents: `
    import {sceneCamera as cityCamera} from "../layout/scene-camera.ts";
    import {placeAt} from "../view/scene-picking.ts";
    import {countGl,testPainter} from "../view/painter-test-support.ts";
    import {cityMesh} from "./city-mesh.ts";
    import {trafficInstances} from "./traffic-models.ts";
    import {detailedRobotParts} from "./robot-body.ts";
    window.sample = backend => (${compareBodies.toString()})(backend,testPainter,countGl,cityCamera,cityMesh,trafficInstances,detailedRobotParts,placeAt);
  `, resolveDir: fileURLToPath(new URL(".", import.meta.url)) }, bundle: true, write: false, logLevel: "silent" });
  const browser = await chromium.launch({ headless: true, channel: "chrome" });
  t.onTestFinished(() => browser.close());
  const page = await browser.newPage();
  await page.context().setOffline(true);
  await page.addScriptTag({ content: bundle.outputFiles[0]?.text ?? "" });
  for (const backend of ["webgl", "software"] as const) {
    const result = await page.evaluate<BodyReport>(`window.sample(${JSON.stringify(backend)})`);
    const info = backend + " " + JSON.stringify(result);
    for (const field of ["far", "close", "repeat", "seat", "absent", "wall", "reuploads", "buffers", "errors",
      "sleep", "farSleep", "paused", "reduce"] as const)
      assert.equal(result[field], 0, info);
    assert.equal(result.picked, "curious-rivet", info);
    assert.deepEqual(result.eligibility, [false, false, true, true], info);
    assert.ok(result.detail > 150 && result.seatArea > 400, info);
    assert.ok(result.idleChange > 5 && result.cacheChange > 5, info);
    assert.ok(result.stepOpacity > .9 && result.seatOpacity > .9, info);
  }
});
