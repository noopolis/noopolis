import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { sceneCamera, screenToPlane } from "../layout/index.ts";
import { zoomAt } from "../three/index.ts";
import { bindOrbitInput } from "./orbit-input.ts";

class Surface extends EventTarget {
  dataset = {};
  classList = { add() {}, remove() {} };
  closest(selector: string) { return selector === "[data-orbit-id]" ? { dataset: { orbitId: "person" } } : null; }
  querySelectorAll() { return []; }
  focus() {}
  setPointerCapture() {}
  hasPointerCapture() { return false; }
  height = 844;
  getBoundingClientRect() { return { left: 0, top: 0, width: 390, height: this.height }; }
}

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function map(interval = 16) {
  const space = new Surface(), win = new EventTarget();
  vi.stubGlobal("Element", Surface);
  vi.stubGlobal("window", win);
  vi.stubGlobal("MouseEvent", Event);
  let frame: FrameRequestCallback | undefined, stamp = 0;
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { frame = fn; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => { frame = undefined; });
  const ui = { yaw: .45, tilt: .6, zoom: 2, orbitPan: { x: 16, y: -7 }, cameraTool: "orbit" };
  const camera = () => sceneCamera([-100, 100, -100, 100], 5, ui, 390, space.height);
  const open = vi.fn();
  const element = space as Surface & HTMLElement;
  bindOrbitInput(element, ui, element, {
    open, fit() {}, up() {}, draw() {},
    zoom(delta, at) { zoomAt(ui, ui.zoom + delta, camera(), at); },
  }, new AbortController().signal);
  const send = (type: string, pointerId: number, clientX: number, clientY: number) => {
    const target = type === "pointerdown" || type === "click" ? space : win;
    const event = new Event(type, { cancelable: true });
    Object.defineProperty(event, "timeStamp", { value: stamp += interval });
    target.dispatchEvent(Object.assign(event, {
      pointerId, pointerType: "touch", clientX, clientY, button: 0, detail: 1,
    }));
  };
  function track(x: number, y: number) {
    const point = screenToPlane(camera(), x, y);
    return (atX: number, atY: number, limit: number) => {
      const p = camera().project(point);
      const error = Math.hypot(p.x - atX, p.y - atY);
      assert.ok(error < limit, `ground error ${error} px`);
    };
  }
  function resize(height: number) {
    space.height = height;
    win.dispatchEvent(new Event("resize"));
  }
  return { send, track, ui, open, resize, advance: (ms: number) => frame?.(performance.now() + ms) };
}

test("touch pans regardless of desktop tool and continues when either finger lifts", () => {
  for (const lift of [1, 2]) {
    const { send, track } = map();
    const check = track(100, 300);
    send("pointerdown", 1, 100, 300);
    send("pointermove", 1, 132, 314);
    check(132, 314, 2);
    send("pointerdown", 2, 242, 314);
    check(132, 314, 1);
    send("pointerup", lift, lift === 1 ? 132 : 242, 314);
    check(132, 314, 1);
    send("pointermove", 3 - lift, lift === 1 ? 252 : 142, 324);
    check(142, 324, 2);
  }
});

test("a diagonal pinch carries its midpoint without a turn or tilt, even with later drift", () => {
  const { send, track, ui } = map();
  const check = track(170, 340);
  send("pointerdown", 1, 110, 310);
  send("pointerdown", 2, 230, 370);
  for (let i = 1; i <= 6; i++) {
    send("pointermove", 1, 110 - 6*i, 310);
    send("pointermove", 2, 230 + 10*i, 370 + 8*i);
    check(170 + 2*i, 340 + 4*i, 4);
  }
  assert.ok(Math.abs(ui.zoom - 3.6) < .001);
  send("pointermove", 2, 290, 445);
  assert.equal(ui.yaw, .45);
  assert.equal(ui.tilt, .6);
});

test("a parallel swipe tilts, a deliberate twist turns", () => {
  const { send, ui } = map();
  send("pointerdown", 1, 110, 300);
  send("pointerdown", 2, 230, 300);
  for (const y of [308, 318, 336]) {
    send("pointermove", 1, 110, y);
    send("pointermove", 2, 230, y);
  }
  assert.ok(ui.tilt < .6);
  assert.equal(ui.yaw, .45);
  assert.equal(ui.zoom, 2);
  send("pointerup", 2, 230, 336);
  send("pointerdown", 2, 230, 336);
  send("pointermove", 1, 110, 330);
  assert.equal(ui.yaw, .45);
  send("pointermove", 2, 230, 362);
  assert.notEqual(ui.yaw, .45);
});

test("a label selects on tap but never after a drag", () => {
  vi.useFakeTimers();
  const { send, open } = map();
  for (const dx of [24, 1]) {
    send("pointerdown", 1, 120, 310);
    send("pointermove", 1, 120 + dx, 310);
    send("pointerup", 1, 120 + dx, 310);
    send("click", 1, 120 + dx, 310);
    vi.advanceTimersByTime(500);
    assert.equal(open.mock.calls.length, dx === 1 ? 1 : 0);
  }
});

test("double tap and second-tap drag zoom at the tap without selecting", () => {
  vi.useFakeTimers();
  for (const dy of [0, 120, -120]) {
    const { send, open, track, ui } = map();
    const check = track(134, 200);
    for (const amount of [0, dy]) {
      send("pointerdown", 1, 134, 200);
      send("pointermove", 1, 134, 200 + amount);
      send("pointerup", 1, 134, 200 + amount);
      send("click", 1, 134, 200 + amount);
    }
    vi.advanceTimersByTime(500);
    assert.equal(open.mock.calls.length, 0);
    assert.equal(ui.zoom, dy < 0 ? 1 : 4);
    check(134, 200, 1);
  }
});

test("a flick decelerates until a new contact stops it", () => {
  const { send, ui, advance } = map();
  send("pointerdown", 1, 120, 310);
  send("pointermove", 1, 140, 310);
  send("pointerup", 1, 140, 310);
  const x = ui.orbitPan.x;
  advance(40);
  const y = ui.orbitPan.x;
  advance(80);
  const z = ui.orbitPan.x;
  assert.ok(z > y && y > x && z - y < y - x);
  send("pointerdown", 1, 120, 310);
  advance(120);
  assert.equal(ui.orbitPan.x, z);
});

test("a change in toolbar height during a drag keeps the contact fixed", () => {
  const { send, resize, track } = map();
  const check = track(150, 300);
  send("pointerdown", 1, 150, 300);
  send("pointermove", 1, 160, 300);
  resize(788);
  check(160, 300, 1);
  send("pointermove", 1, 170, 300);
  resize(844);
  check(170, 300, 1);
});

test("fast touch samples and different frame rates give the same glide at equal elapsed time", () => {
  vi.useFakeTimers();
  function distance(samples: number, frames: number) {
    const { send, ui, advance } = map(48 / samples);
    send("pointerdown", 1, 100, 300);
    for (let i = 1; i <= samples; i++) send("pointermove", 1, 100 + i * 48 / samples, 300);
    send("pointerup", 1, 148, 300);
    for (let i = 1; i <= frames; i++) advance(i * 100 / frames);
    return ui.orbitPan.x;
  }
  const sixty = distance(3, 6);
  assert.ok(sixty > 64);
  assert.ok(Math.abs(sixty - distance(12, 12)) < .001);
});
