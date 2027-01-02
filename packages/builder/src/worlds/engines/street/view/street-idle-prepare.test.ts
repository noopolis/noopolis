import { afterEach, expect, it, vi } from "vitest";
import type { SceneCamera } from "../../../shared/layout/index.ts";
import { framesOf, guest, holding } from "../../../shared/three/library/house-test-support.ts";
import { romansIn } from "../../../shared/three/index.ts";
import { cityMapFor } from "../layout/city-map-crop.ts";
import { colosseumSeating } from "../layout/colosseum-crowd.ts";
import { houseSits, seatHouse } from "./colosseum-romans.ts";
import { idleStreetWork, visibleStreetWork } from "./street-idle-prepare.ts";

afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks(); });

function phone() {
  const panel = new EventTarget(), abort = new AbortController();
  const idle = new Map<number, IdleRequestCallback>();
  let id = 0;
  vi.stubGlobal("navigator", { maxTouchPoints: 5 });
  vi.stubGlobal("innerWidth", 360);
  vi.stubGlobal("requestIdleCallback", (fn: IdleRequestCallback) => { idle.set(++id, fn); return id; });
  vi.stubGlobal("cancelIdleCallback", (ticket: number) => idle.delete(ticket));
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { idle.set(++id, () => fn(0)); return id; });
  vi.stubGlobal("cancelAnimationFrame", (ticket: number) => idle.delete(ticket));
  const next = () => {
    const [key, fn] = Array.from(idle)[0]!;
    idle.delete(key);
    fn({ timeRemaining: () => 0, didTimeout: true });
  };
  const event = (type: string, pointerId: number, isPrimary = false) => panel.dispatchEvent(Object.assign(new Event(type), { pointerId, pointerType: "touch", isPrimary }));
  const canvas = { parentElement: panel } as HTMLCanvasElement;
  const start = idleStreetWork(canvas, abort.signal)!;
  expect(visibleStreetWork(canvas)).toBeDefined();
  return { canvas, abort, idle, event, next, start };
}

it("resumes a single queue only after the last finger lifts and drops it on close", () => {
  const { canvas, abort, idle, event, next, start } = phone();
  let calls = 0;
  function* steps() {
    calls++; yield;
    calls++; yield;
    calls++;
  }
  expect(idle.size).toBe(0);
  event("pointerdown", 1);
  start(steps, steps);
  expect(idle.size).toBe(0);
  event("pointerup", 1);
  next();
  expect(calls).toBe(1);
  event("pointerdown", 1);
  event("pointerdown", 2);
  event("pointerup", 2);
  start(steps, steps);
  expect(idle.size).toBe(0);
  event("pointercancel", 1);
  next();
  expect(calls).toBe(2);
  abort.abort();
  expect(visibleStreetWork(canvas)).toBeUndefined();
  expect(idle.size).toBe(0);
});

it.each(["visible", "background"])("finishes overlapping %s jobs once, in order, even after a pause", kind => {
  const { canvas, abort, idle, event, next, start } = phone();
  const add = kind === "visible" ? visibleStreetWork(canvas)! : start;
  const calls: number[] = [];
  function* first() { calls.push(1); yield; calls.push(2); }
  function* second() { calls.push(3); yield; calls.push(4); }
  add(first, first);
  add(second, second);
  event("pointerdown", 1);
  event("pointerup", 1);
  add(first, first);
  for (let i = 0; i < 8 && idle.size; i++) next();
  expect(calls).toEqual([1, 2, 3, 4]);
  expect(idle.size).toBe(0);
  abort.abort();
});

it.each(["primary touch", "hidden tab"])("recovers a lost release on a new %s", recovery => {
  const page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal("document", page);
  const { canvas, abort, idle, event, next } = phone();
  const done = vi.fn();
  event("pointerdown", 1, true);
  event("pointerdown", 2);
  visibleStreetWork(canvas)!({}, function* () { yield; done(); });
  if (recovery === "primary touch") {
    event("pointerdown", 3, true);
    expect(idle.size).toBe(0);
    event("pointerup", 3);
  } else {
    page.hidden = true;
    page.dispatchEvent(new Event("visibilitychange"));
    expect(idle.size).toBe(0);
    page.hidden = false;
    page.dispatchEvent(new Event("visibilitychange"));
  }
  expect(idle.size).toBe(1);
  for (let i = 0; i < 3 && idle.size; i++) next();
  expect(done).toHaveBeenCalledOnce();
  abort.abort();
});

it("leaves the old crowd in place through a pinch and switches all seats together", async () => {
  while (!romansIn(() => {})) await new Promise(ok => setTimeout(ok, 10));
  const map = cityMapFor("rome"), b = map.buildings.find(o => o.name === "Amphitheatrum Flavium")!;
  const { canvas, abort, idle, event, next } = phone(), again = vi.fn();
  vi.stubGlobal("requestIdleCallback", () => { throw Error("A busy street need not go idle for its crowd"); });
  let clock = 0;
  vi.spyOn(performance, "now").mockImplementation(() => ++clock);
  const camera = { scale: 1, w: 100, h: 100, project: () => ({ x: 0, y: 0 }) } as unknown as SceneCamera;
  const draw = () => seatHouse(map, b, camera, 700, undefined, () => false, again, [], canvas);
  holding.set(canvas, guest.library!.data);
  event("pointerdown", 1);
  expect(draw()).toBe(false);
  expect(idle.size).toBe(0);
  event("pointerup", 1);
  next();
  expect(houseSits(700, canvas, b)).toBe(false);
  expect(draw()).toBe(false);
  event("pointerdown", 1);
  event("pointerdown", 2);
  event("pointerup", 2);
  expect(idle.size).toBe(0);
  expect(again).not.toHaveBeenCalled();
  event("pointercancel", 1);
  let count = 0;
  while (idle.size && ++count < 5000) next();
  expect(again).toHaveBeenCalledTimes(1);
  expect(houseSits(700, canvas, b)).toBe(true);
  expect(draw()).toBe(true);
  const house = framesOf.get(guest.now!.figures)!.house;
  expect(house.who.length).toBe(colosseumSeating(map, b).length);
  // A second view without a phone queue makes the whole house in one step.
  const second = {};
  holding.set(second, guest.library!.data);
  expect(seatHouse(map, { ...b }, camera, 700, undefined, () => false, again, [], second)).toBe(true);
  const original = framesOf.get(guest.now!.figures)!.house;
  expect(house.at.every((x, i) => original.at[i] === x)).toBe(true);
  expect(house.who.every(({ person, size, offset, inks }, i) => {
    const other = original.who[i]!;
    return person === other.person && size === other.size && offset === other.offset && inks.every((ink, j) => ink === other.inks[j]);
  })).toBe(true);
  expect(idle.size).toBe(0);
  abort.abort();
}, 60_000);
