import { afterEach, expect, it, vi } from "vitest";
import { inOneStep } from "../../../core/index.ts";
import { MapTiles } from "../../../shared/three/index.ts";
import { sceneCamera } from "../../../shared/layout/index.ts";
import type { StreetLive } from "./street-live.ts";
import { trafficStage } from "./street-traffic-stage.ts";

const camera = sceneCamera([-90, 90, -195, 195], 1, { yaw: 0, tilt: .6, zoom: 1, orbitPan: { x: 0, y: 0 } }, 360, 780);

function setup(steps = 4) {
  let now = 0, calls = 0;
  const controller = new AbortController(), again = vi.fn(), timeline = { currentTime: 0 };
  const full = vi.fn(() => ["full"]);
  const live = {
    set() { now += 9; },
    traffic: full,
    *trafficSteps() {
      for (let i = 0; i < steps; i++) { now += 3; calls++; yield; }
      return ["ready"];
    },
  };
  vi.stubGlobal("navigator", { maxTouchPoints: 5 });
  vi.stubGlobal("innerWidth", 360);
  vi.stubGlobal("document", { timeline });
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => setTimeout(run, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const repeat = vi.fn(), stage = trafficStage(live as unknown as StreetLive, again, controller.signal, repeat);
  const draw = (slice = true) => stage.draw(slice, undefined, camera, undefined, false);
  return { stage, draw, controller, full, again, timeline, repeat, calls: () => calls };
}

afterEach(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); vi.useRealTimers(); });

it("shares the picture with the live update and finishes before taking the latest tick", () => {
  vi.useFakeTimers();
  const { stage, draw, again, timeline, calls } = setup();
  const discarded = vi.fn(), latest = vi.fn();
  stage.set({});
  expect(draw()).toBeUndefined();
  expect(again).toHaveBeenCalledOnce();
  expect(calls()).toBe(1);
  expect(stage.hold(discarded)).toBe(true);
  expect(stage.hold(latest)).toBe(true);
  expect(draw()).toBeUndefined();
  expect(calls()).toBe(1);
  timeline.currentTime++;
  expect(draw()).toEqual(["ready"]);
  expect(calls()).toBe(4);
  expect(latest).not.toHaveBeenCalled();
  vi.runAllTimers();
  expect(latest).toHaveBeenCalledOnce();
  expect(discarded).not.toHaveBeenCalled();
});

it("a seek, a change to the full view or disposal cannot revive an old tick", () => {
  vi.useFakeTimers();
  const { stage, draw, controller } = setup();
  const stale = vi.fn();
  expect(draw()).toBeUndefined();
  expect(stage.hold(stale)).toBe(true);
  expect(stage.hold()).toBe(false);
  expect(draw(false)).toEqual(["full"]);
  expect(draw()).toBeUndefined();
  expect(stage.hold(stale)).toBe(true);
  stage.moved();
  controller.abort();
  vi.runAllTimers();
  expect(stale).not.toHaveBeenCalled();
});

it("leaves a desktop repaint synchronous", () => {
  const { draw, full, again } = setup();
  vi.stubGlobal("innerWidth", 1440);
  expect(draw()).toEqual(["full"]);
  expect(full).toHaveBeenCalledOnce();
  expect(again).not.toHaveBeenCalled();
});

it("keeps the unfinished batch across a camera refresh but places a real pan immediately", () => {
  const { stage, timeline, calls, full } = setup();
  const refresh = (ox: number) => stage.draw(true, undefined, { ...camera, ox }, null, false, true);
  expect(refresh(0)).toEqual(["full"]);
  expect(refresh(0)).toBeUndefined();
  expect(calls()).toBe(4);
  timeline.currentTime++;
  expect(refresh(0)).toEqual(["ready"]);
  expect(calls()).toBe(4);
  expect(refresh(20)).toEqual(["full"]);
  expect(full).toHaveBeenCalledTimes(2);
});

it("finishes opening tiles while every traffic slice is still waiting", () => {
  const { stage, timeline, calls } = setup(100);
  const tiles = new MapTiles({
    left: -500, near: -500, width: 1000, depth: 1000,
    levels: [{ size: 1000, from: 0, floor: 0, ceiling: 1, box: () => [-500, 500, -500, 500],
      build: () => ({ flats: new Float32Array(60) }) }],
  });
  let visible = 0;
  for (let frame = 0; frame < 3; frame++) {
    timeline.currentTime++;
    if (frame === 0) stage.set({});
    const drawn = stage.draw(true, undefined, camera, undefined, false, false, true);
    if (drawn) visible = tiles.frame(camera, 0).tiles.length;
    expect(drawn).not.toEqual(["ready"]);
  }
  expect(visible).toBe(1);
  expect(tiles.pending).toBe(0);
  expect(calls()).toBeGreaterThan(0);
});

it("reuses only a complete traffic picture for the same opening view", () => {
  const { stage, timeline } = setup();
  const draw = (opening: boolean) => stage.draw(true, undefined, camera, undefined, false, false, opening);
  expect(draw(true)).toMatchObject({ items: [] });
  timeline.currentTime++;
  const shown = draw(true);
  expect(shown).toEqual(["ready"]);
  timeline.currentTime++;
  expect(draw(true)).toBe(shown);
  expect(draw(false)).toBeUndefined();
});

it("places traffic in slices on the first full paint after a touch pan", () => {
  const { stage, timeline, full, again } = setup();
  const paint = (ox: number) => stage.draw(true, undefined, { ...camera, ox }, null, false, true);
  expect(paint(0)).toEqual(["full"]);
  stage.moved();
  expect(paint(50)).toBeUndefined();
  expect(again).toHaveBeenCalledOnce();
  timeline.currentTime++;
  expect(paint(50)).toEqual(["ready"]);
  expect(full).toHaveBeenCalledOnce();
  expect(paint(80)).toEqual(["full"]);
});

it("keeps the last complete buffers on screen until the released view can replace them", () => {
  const { stage, timeline, repeat } = setup(9);
  const target = { ...camera, ox: camera.ox + 50 };
  const paint = () => stage.draw(true, undefined, target, null, false, true);
  stage.moved();
  expect(paint()).toBeUndefined();
  expect(repeat).toHaveBeenLastCalledWith(target);
  timeline.currentTime++;
  expect(paint()).toBeUndefined();
  expect(repeat).toHaveBeenCalledTimes(2);
  timeline.currentTime++;
  expect(paint()).toEqual(["ready"]);
  timeline.currentTime++;
  expect(paint()).toBeUndefined();
  expect(repeat).toHaveBeenCalledTimes(2);
});

const movingDot = (x: number) => ({ crowd: [], items: [], drawnWalkers: 1, drawnRobots: 0, drawnDots: 1,
    dots: { count: 1, ids: ["one"], cars: new Set(["one"]), data: new Float32Array([x, 0, 0, 2, 1, 0, 0, 1, 0, 0]) } });

it("uses the street repaint for each intermediate position and stops on pause", () => {
  vi.useFakeTimers();
  const { controller, timeline } = setup();
  let x = 0, now = 0;
  vi.mocked(performance.now).mockImplementation(() => now);
  const live = { trafficSteps: () => inOneStep(() => movingDot(x)) };
  const again = vi.fn(), repeat = vi.fn(), update = vi.fn();
  const stage = trafficStage(live as unknown as StreetLive, again, controller.signal, repeat, update);
  const paint = () => stage.draw(true, undefined, camera, undefined, false);
  stage.hold(() => {});
  expect(paint()?.dots?.data[0]).toBe(0);
  x = 2;
  now = timeline.currentTime = 50;
  stage.hold(() => {});
  expect(paint()?.dots?.data[0]).toBe(0);
  expect(again).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
  now = timeline.currentTime = 90;
  expect(paint()).toBeUndefined();
  expect(paint()).toBeUndefined();
  expect(repeat).toHaveBeenCalledOnce();
  expect(update.mock.calls[0]![1].dots.data[0]).toBeGreaterThan(0);
  expect(update.mock.calls[0]![1].dots.data[0]).toBeLessThan(2);
  const last = update.mock.calls[0]![1].dots.data[0];
  expect(stage.blending).toBe(true);
  x = 4;
  now = timeline.currentTime = 275;
  expect(stage.hold(() => {})).toBe(false);
  expect(paint()?.dots?.data[0]).toBe(last);
  stage.hold();
  expect(stage.blending).toBe(false);
  now = timeline.currentTime = 300;
  expect(paint()?.dots?.data[0]).toBe(4);
  expect(repeat).toHaveBeenCalledOnce();
});

it("continues around a pavement corner when the same view repaints at the same tick", () => {
  const { controller, timeline } = setup();
  vi.mocked(performance.now).mockImplementation(() => timeline.currentTime);
  const room = { nodes: new Float32Array(30), count: 3, step: 1, wide: 1, narrow: 1, from: 0, to: 2 };
  room.nodes[10] = room.nodes[20] = room.nodes[22] = 1;
  let tick = 0;
  const live = { trafficSteps: () => inOneStep(() => ({
    items: [], crowd: [], drawnWalkers: 1, drawnRobots: 0, drawnDots: 1,
    dots: { count: 1, ids: ["one"], data: new Float32Array([tick, 0, tick, 2, 1, 0, 0, 1, 0, 0]),
      walks: new Map([["one", { room, along: 2 * tick, side: 0, lap: 0, tick, speed: 2, dir: 1 }]]) },
  })) };
  const update = vi.fn();
  const stage = trafficStage(live as unknown as StreetLive, vi.fn(), controller.signal, vi.fn(), update);
  const paint = (refresh = false) => stage.draw(true, undefined, { ...camera }, undefined, false, refresh);
  stage.hold(() => {});
  paint();
  tick++;
  timeline.currentTime = 50;
  stage.hold(() => {});
  expect(paint()?.dots?.data[0]).toBe(0);
  timeline.currentTime = 200;
  expect(paint(true)).toBeUndefined();
  expect([...update.mock.calls[0]![1].dots.data.slice(0, 3)]).toEqual([1, 0, 0]);
});

it("continues from the last drag picture when running ticks resume, but never after a pause", () => {
  const { controller } = setup();
  const live = { trafficSteps: () => inOneStep(() => movingDot(2)) };
  const stage = trafficStage(live as unknown as StreetLive, vi.fn(), controller.signal, vi.fn(), vi.fn());
  const paint = () => stage.draw(true, undefined, camera, undefined, false, true);
  // A gesture sends individual ticks until the dragging stops.
  stage.hold();
  const underFinger = movingDot(1);
  stage.touched(underFinger);
  stage.moved();
  underFinger.dots.data.fill(42);
  stage.hold();
  stage.moved();
  stage.hold(() => {});
  expect(paint()?.dots?.data[0]).toBe(1);
  expect(stage.blending).toBe(true);
  stage.touched(movingDot(0));
  stage.moved();
  stage.hold();
  expect(paint()?.dots?.data[0]).toBe(2);
  expect(stage.blending).toBe(false);
});

it("gives a busy release its own paint after the last placement slice", () => {
  const { stage, timeline, calls, repeat } = setup(3);
  stage.moved();
  const paint = () => stage.draw(true, undefined, camera, null, false);
  expect(paint()).toBeUndefined();
  expect(calls()).toBe(3);
  expect(repeat).toHaveBeenCalledOnce();
  timeline.currentTime++;
  expect(paint()).toEqual(["ready"]);
  expect(calls()).toBe(3);
  expect(repeat).toHaveBeenCalledOnce();
});
