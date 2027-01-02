import { afterEach, expect, it, vi } from "vitest";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { StreetLive } from "./street-live.ts";
import { trafficStage } from "./street-traffic-stage.ts";

function setup() {
  let now = 0, calls = 0;
  const controller = new AbortController(), again = vi.fn(), timeline = { currentTime: 0 };
  const full = vi.fn(() => ["full"]);
  const live = {
    set() { now += 9; },
    traffic: full,
    *trafficSteps() {
      for (let i = 0; i < 4; i++) { now += 3; calls++; yield; }
      return ["ready"];
    },
  };
  vi.stubGlobal("navigator", { maxTouchPoints: 5 });
  vi.stubGlobal("innerWidth", 360);
  vi.stubGlobal("document", { timeline });
  vi.stubGlobal("requestAnimationFrame", (run: () => void) => setTimeout(run, 16));
  vi.stubGlobal("cancelAnimationFrame", clearTimeout);
  vi.spyOn(performance, "now").mockImplementation(() => now);
  const stage = trafficStage(live as unknown as StreetLive, again, controller.signal);
  const camera = {} as SceneCamera;
  const draw = (slice = true) => stage.draw(slice, undefined, camera, undefined, false);
  return { stage, draw, controller, full, again, timeline, calls: () => calls };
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
  stage.cancel();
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
