import { expect, it, vi } from "vitest";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import type { ScenePainter } from "../../../shared/view/index.ts";
import { touchView, trafficSlices } from "./street-touch-view.ts";

it("reuses the phone view only while moving and restores a paused scene after the last move", () => {
  const panel = Object.assign(new EventTarget(), { setAttribute: vi.fn(), removeAttribute: vi.fn() });
  const stop = new AbortController(), restore = vi.fn(), moveCamera = vi.fn(() => true);
  const event = (type: string, pointerType = "touch") => panel.dispatchEvent(Object.assign(new Event(type), { pointerType }));
  const camera = {} as SceneCamera;
  vi.stubGlobal("navigator", { maxTouchPoints: 5 });
  vi.stubGlobal("innerWidth", 390);
  vi.useFakeTimers();
  try {
    const draw = touchView(panel as unknown as HTMLElement, stop.signal, { moveCamera } as unknown as ScenePainter, restore, function* () { yield; });
    event("pointerdown");
    expect(draw(camera)).toBe(false);
    event("pointerup");
    expect(panel.setAttribute).not.toHaveBeenCalled();
    event("pointermove", "mouse");
    expect(draw(camera)).toBe(false);
    event("pointermove");
    expect(draw(camera)).toBe(true);
    expect(draw(camera)).toBe(true);
    expect(panel.setAttribute).toHaveBeenCalledOnce();
    vi.advanceTimersByTime(75);
    event("pointermove");
    vi.advanceTimersByTime(75);
    expect(restore).not.toHaveBeenCalled();
    vi.runAllTimers();
    expect(restore).toHaveBeenCalledOnce();
    expect(draw(camera)).toBe(false);
    for (const end of ["pointerup", "pointercancel"]) {
      event("pointermove");
      expect(draw(camera)).toBe(true);
      event(end);
      vi.advanceTimersByTime(46);
      expect(draw(camera)).toBe(false);
    }
    event("pointermove");
    expect(draw(camera)).toBe(true);
    event("pointerup");
    event("noopolis-orbit-settled");
    expect(draw(camera)).toBe(false);
    vi.stubGlobal("innerWidth", 1440);
    event("pointermove");
    expect(draw(camera)).toBe(false);
    vi.stubGlobal("innerWidth", 390);
    event("pointermove");
    expect(draw(camera)).toBe(true);
    stop.abort();
    vi.runAllTimers();
    expect(panel.removeAttribute).toHaveBeenCalledTimes(5);
    expect(restore).toHaveBeenCalledTimes(4);
  } finally { vi.useRealTimers(); vi.unstubAllGlobals(); }
});

it("splits a crowd across pictures and skips the work when the camera needs the whole budget", () => {
  const view = {} as SceneCamera;
  let now = 0, calls = 0;
  const time = vi.spyOn(performance, "now").mockImplementation(() => now);
  try {
    const slices = trafficSlices(function* () {
      for (let i = 0; i < 10; i++) { now++; calls++; yield; }
    });
    slices(view, 0);
    expect(calls).toBe(3);
    now = 16;
    slices(view, 8);
    expect(calls).toBe(3);
    for (let i = 2; i < 10; i++) slices(view, now = 8 * i);
    expect(calls).toBe(10);
    slices(view, now = 160);
    expect(calls).toBe(13);
  } finally { time.mockRestore(); }
});

it("keeps the previous traffic between simulation ticks and finishes work already started", () => {
  const view = {} as SceneCamera;
  let now = 0;
  const time = vi.spyOn(performance, "now").mockImplementation(() => now);
  const started = vi.fn(), done = vi.fn();
  try {
    const slices = trafficSlices(function* () {
      started();
      now += 4;
      yield;
      done();
    }, 3);
    slices(view, 0, 3);
    expect(started).not.toHaveBeenCalled();
    slices(view, now = 16, 4);
    slices(view, now = 32, 4);
    expect(done).toHaveBeenCalledOnce();
    slices(view, now = 160, 4);
    expect(started).toHaveBeenCalledOnce();
    slices(view, now = 176, 5);
    expect(started).toHaveBeenCalledTimes(2);
  } finally { time.mockRestore(); }
});
