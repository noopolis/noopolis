import { afterEach, expect, it, vi } from "vitest";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { idleSquares } from "./street-square-preparation.ts";

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

it("starts after the live picture and resumes the same batch only after the last finger lifts", () => {
  const panel = new EventTarget(), abort = new AbortController();
  const idle = new Map<number, IdleRequestCallback>();
  let id = 0, calls = 0;
  vi.stubGlobal("navigator", { maxTouchPoints: 5 });
  vi.stubGlobal("innerWidth", 360);
  vi.stubGlobal("requestIdleCallback", (fn: IdleRequestCallback) => { idle.set(++id, fn); return id; });
  vi.stubGlobal("cancelIdleCallback", (ticket: number) => idle.delete(ticket));
  const next = () => {
    const [key, fn] = Array.from(idle)[0]!;
    idle.delete(key);
    fn({ timeRemaining: () => 0, didTimeout: true });
  };
  const event = (type: string, pointerId: number) => panel.dispatchEvent(Object.assign(new Event(type), { pointerId, pointerType: "touch" }));
  const start = idleSquares(panel as HTMLElement, abort.signal, function* () {
    calls++; yield;
    calls++; yield;
    calls++;
  });
  const camera = {} as SceneCamera;
  expect(idle.size).toBe(0);
  event("pointerdown", 1);
  start(camera);
  expect(idle.size).toBe(0);
  event("pointerup", 1);
  next();
  expect(calls).toBe(1);
  event("pointerdown", 1);
  event("pointerdown", 2);
  event("pointerup", 2);
  start(camera);
  expect(idle.size).toBe(0);
  event("pointercancel", 1);
  next();
  expect(calls).toBe(2);
  abort.abort();
  expect(idle.size).toBe(0);
});
