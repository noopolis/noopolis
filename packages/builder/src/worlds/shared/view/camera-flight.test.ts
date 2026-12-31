import assert from "node:assert/strict";
import { test } from "vitest";
import { cameraFlight, framingPose } from "./camera-flight.ts";
import { sceneCamera as cityCamera, moveCamera } from "../layout/index.ts";

const near = (a: number, b: number): void => assert.ok(Math.abs(a - b) < 0.00001, a + " should be near " + b);

test("the first frame preserves every landmark and the destination tracks straight to the center", () => {
  const town = [-80, 90, -55, 72], house = [41, 48, 22, 27];
  for (const plan of [true, false]) {
    const state = { zoom: 1.8, orbitPan: { x: 92, y: -54 }, yaw: 0.43, tilt: 0.9 };
    const from = cityCamera(town, 7, state, 1050, 680, plan);
    const end = cityCamera(house, 3, { ...state, zoom: 1, orbitPan: { x: 0, y: 0 } }, 800, 520);
    const pose = framingPose(state, from, end, end.fit);
    const initial = from.project(end.center);
    for (const t of [0, 0.2, 0.5, 0.8, 1]) {
      pose(t);
      const current = cityCamera(house, 3, state, 800, 520);
      const center = current.project(end.center);
      near(center.x, initial.x + (400 - initial.x) * t);
      near(center.y, initial.y + (260 - initial.y) * t);
      near(current.scale, from.scale * (end.scale / from.scale) ** t);
      if (!t) for (const point of [[2, 1, -8], [-65, 0, -31], [46, 2, 26]]) {
        near(current.project(point).x, from.project(point).x);
        near(current.project(point).y, from.project(point).y);
      }
      const office = moveCamera(from, end, t).project(end.center);
      near(office.x, center.x);
      near(office.y, center.y);
    }
  }
});

test.each([[230, 100], [500, 16]])("a cut swaps behind the veil when the first frame arrives after %i ms", (delay, step) => {
  const frames: FrameRequestCallback[] = [];
  const origRaf = globalThis.requestAnimationFrame, origCancel = globalThis.cancelAnimationFrame;
  const origDoc = globalThis.document;
  const dataset: Record<string, string> = {};
  const fades: number[] = [];
  const veil = { className: "", hidden: true, style: { opacity: "0" }, isConnected: true, setAttribute: () => {}, remove: () => {} };
  const host = {
    dataset: new Proxy(dataset, {
      set(target, prop, value: string) {
        target[String(prop)] = value;
        if (prop === "cameraTransitionFade") fades.push(Number(value));
        return true;
      },
    }),
    querySelector: () => null,
    append: () => {},
  } as unknown as HTMLElement;
  Object.assign(globalThis, {
    requestAnimationFrame: (cb: FrameRequestCallback) => frames.push(cb),
    cancelAnimationFrame: () => {},
    document: { createElement: () => veil },
  });
  try {
    const ac = new AbortController();
    const flight = cameraFlight(ac.signal, host);
    const poses: number[] = [];
    let finished = 0;
    const plan = { kind: "cut" as const, durationMs: 280, distance: 100, travelScreens: 2, cruiseScale: 1, arcDepth: 0 };
    flight.start((t) => poses.push(t), () => { finished++; }, plan);
    const late = performance.now() + delay;
    frames.shift()?.(late);
    assert.ok(Math.max(0, ...fades) > 0.9, "cut veil reaches peak opacity even on a late frame");
    assert.deepEqual(poses, [1]);
    assert.equal(finished, 0);
    frames.shift()?.(late + step);
    assert.equal(finished, 1);
    assert.equal(dataset["cameraTransitionLast"], "cut");
  } finally {
    Object.assign(globalThis, { requestAnimationFrame: origRaf, cancelAnimationFrame: origCancel, document: origDoc });
  }
});

test("exposes the flight destination while active and clears it on cancel", () => {
  const frames: FrameRequestCallback[] = [];
  const origRaf = globalThis.requestAnimationFrame, origCancel = globalThis.cancelAnimationFrame;
  Object.assign(globalThis, {
    requestAnimationFrame: (cb: FrameRequestCallback) => frames.push(cb),
    cancelAnimationFrame: () => {},
  });
  try {
    const ac = new AbortController();
    const flight = cameraFlight(ac.signal);
    const state = { zoom: 1, orbitPan: { x: 0, y: 0 }, yaw: 0.4, tilt: 0.9 };
    const from = cityCamera([-80, 80, -80, 80], 7, state, 800, 600);
    const to = cityCamera([20, 40, 20, 40], 4, state, 800, 600);
    assert.equal(flight.target, null);
    flight.flyTo(state, from, to, to.fit, () => {});
    assert.equal(flight.target, to);
    flight.cancel();
    assert.equal(flight.target, null);
  } finally {
    Object.assign(globalThis, { requestAnimationFrame: origRaf, cancelAnimationFrame: origCancel });
  }
});
