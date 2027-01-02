import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { sceneCamera, screenToPlane } from "../layout/index.ts";
import { zoomAt } from "../three/index.ts";
import { bindOrbitInput } from "./orbit-input.ts";

class Surface extends EventTarget {
  dataset = {};
  classList = { add() {}, remove() {} };
  label = false;
  closest(selector: string) { return this.label && selector === "[data-orbit-id]" ? { dataset: { orbitId: "person" } } : null; }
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

  let frame: FrameRequestCallback | undefined, stamp = 0;
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { frame = fn; return 1; });
  vi.stubGlobal("cancelAnimationFrame", () => { frame = undefined; });
  const ui = { yaw: .45, tilt: .6, zoom: 2, orbitPan: { x: 16, y: -7 }, cameraTool: "orbit" };
  let pivot: readonly number[] | undefined;
  const camera = () => sceneCamera([-100, 100, -100, 100], 5, ui, 390, space.height, false, pivot);
  const open = vi.fn();
  const element = space as Surface & HTMLElement;
  const sync = bindOrbitInput(element, ui, element, {
    groundTurn: true,
    orbitStart(at) {
      if (!at) return;
      pivot = screenToPlane(camera(), at.x, at.y);
      ui.orbitPan = { x: at.x - 195, y: at.y - space.height / 2 };
    },
    open, fit() {}, up() {}, draw() {},
    zoom(delta, at) { zoomAt(ui, ui.zoom + delta, camera(), at); },
  }, new AbortController().signal);
  const flight = vi.fn();
  space.addEventListener("click", event => {
    if (!space.label && !event.defaultPrevented) sync.afterTap(event as MouseEvent, flight);
  });
  const send = (type: string, pointerId: number, clientX: number, clientY: number, elapsed = interval) => {
    const target = type === "pointerdown" || type === "click" ? space : win;
    const event = new Event(type, { cancelable: true });
    Object.defineProperty(event, "timeStamp", { value: stamp += elapsed });
    target.dispatchEvent(Object.assign(event, {
      pointerId, pointerType: "touch", clientX, clientY, button: 0, detail: 1,
    }));
    return event;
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
  return { flight, space, send, track, ui, open, resize, advance: (ms: number) => frame?.(performance.now() + ms) };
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
  const { send, open, space } = map();
  space.label = true;
  for (const dx of [24, 1]) {
    send("pointerdown", 1, 120, 310);
    send("pointermove", 1, 120 + dx, 310);
    send("pointerup", 1, 120 + dx, 310);
    const click = send("click", 1, 120 + dx, 310);
    assert.equal(click.defaultPrevented, dx === 24);
    assert.equal(open.mock.calls.length, dx === 1 ? 1 : 0);
  }
});

test("double tap and second-tap drag zoom at the tap without selecting", () => {
  vi.useFakeTimers();
  for (const dy of [0, 120, -120]) {
    const { send, open, track, ui, flight } = map();
    const check = track(134, 200);
    for (const amount of [0, dy]) {
      send("pointerdown", 1, 134, 200);
      send("pointermove", 1, 134, 200 + amount);
      send("pointerup", 1, 134, 200 + amount);
      send("click", 1, 134, 200 + amount);
    }
    vi.advanceTimersByTime(500);
    assert.equal(open.mock.calls.length, 0);
    assert.equal(flight.mock.calls.length, 0);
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

test("a clockwise 30 degree twist preserves scale and the ground under the midpoint", () => {
  const { send, track, ui } = map();
  const middle = track(195, 330);
  send("pointerdown", 1, 135, 330);
  send("pointerdown", 2, 255, 330);
  for (let i = 1; i <= 10; i++) {
    const angle = i * Math.PI / 60;
    const dx = 60 * Math.cos(angle), dy = 60 * Math.sin(angle);
    send("pointermove", 1, 195 - dx, 330 - dy);
    send("pointermove", 2, 195 + dx, 330 + dy);
    if (i >= 3) {
      middle(195, 330, 1);
      assert.equal(ui.zoom, 2);
      assert.ok(Math.abs(ui.yaw - .45 - angle) < .001);
    }
  }
});

test("one late sample does not change the glide by more than five percent", () => {
  vi.useFakeTimers();
  function glide(hz: number, late: boolean) {
    const dt = 1000 / hz;
    const { send, ui, advance } = map(dt);
    send("pointerdown", 1, 100, 300);
    for (let i = 1; i <= hz / 6; i++)
      send("pointermove", 1, 100 + i * dt * .6, 300, dt + (late && i === hz / 6 ? 9 : 0));
    send("pointerup", 1, 200, 300);
    const x = ui.orbitPan.x;
    advance(300);
    return ui.orbitPan.x - x;
  }
  const reference = glide(60, false);
  assert.ok(reference > 50);
  for (const hz of [60, 120, 240]) for (const late of [false, true])
    assert.ok(Math.abs(glide(hz, late) / reference - 1) < .05);
});

test("a single tap on a district starts its flight once the double tap window closes", () => {
  vi.useFakeTimers();
  const { send, flight } = map();
  send("pointerdown", 1, 110, 300);
  send("pointerup", 1, 110, 300);
  send("click", 1, 110, 300);
  assert.equal(flight.mock.calls.length, 0);
  vi.advanceTimersByTime(300);
  assert.equal(flight.mock.calls.length, 1);
});

test.each([-1, 1])("a pinch joining a twist crosses the zoom threshold without a jump (%i)", direction => {
  const { send, track, ui } = map();
  const middle = track(195, 330);
  send("pointerdown", 1, 135, 330);
  send("pointerdown", 2, 255, 330);
  const move = (angle: number, radius: number) => {
    const dx = radius * Math.cos(angle), dy = radius * Math.sin(angle);
    send("pointermove", 1, 195 - dx, 330 - dy);
    send("pointermove", 2, 195 + dx, 330 + dy);
  };
  for (let i = 1; i <= 10; i++) move(i * Math.PI / 60, 60);
  for (const change of [.095, .105, .16, .08]) {
    move(Math.PI / 6, 60 * 2 ** (change * direction));
    const expected = change === .095 ? 2 : 2 * 2 ** ((change - .1) * direction);
    assert.ok(Math.abs(ui.zoom - expected) < .0001, `zoom ${ui.zoom} instead of ${expected}`);
    middle(195, 330, 1);
    assert.ok(Math.abs(ui.yaw - .45 - Math.PI / 6) < .001);
  }
});

test("the final touch reports a stationary map immediately and a flick only after coasting", () => {
  const { space, send, advance } = map();
  const settled = vi.fn();
  space.addEventListener("noopolis-orbit-settled", settled);
  send("pointerdown", 1, 100, 300);
  send("pointermove", 1, 140, 300);
  send("pointerup", 1, 140, 300, 100);
  assert.equal(settled.mock.calls.length, 1);
  send("pointerdown", 2, 100, 300);
  send("pointermove", 2, 125, 300);
  send("pointermove", 2, 150, 300);
  send("pointerup", 2, 150, 300);
  advance(120);
  assert.equal(settled.mock.calls.length, 1);
  advance(800);
  assert.equal(settled.mock.calls.length, 2);
});

test("the map settles only on the last lift after a pinch without a final pan", () => {
  const { space, send } = map();
  const settled = vi.fn();
  space.addEventListener("noopolis-orbit-settled", settled);
  send("pointerdown", 1, 120, 330);
  send("pointerdown", 2, 240, 330);
  send("pointermove", 1, 100, 330);
  send("pointermove", 2, 260, 330);
  send("pointerup", 1, 100, 330);
  assert.equal(settled.mock.calls.length, 0);
  send("pointerup", 2, 260, 330);
  assert.equal(settled.mock.calls.length, 1);
});
