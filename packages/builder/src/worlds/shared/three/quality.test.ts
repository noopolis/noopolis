import assert from "node:assert/strict";
import { onTestFinished, test, vi } from "vitest";
import { detailPressure, pinLook, pinQuality, qualityProfiles } from "../../core/index.ts";
import { StreetPeople } from "./library/gate.ts";
import { mayKeep } from "./motion-level.ts";
import { cardReturned, cityStands, strained, zoomDetail, zoomVertices, detectTier, noteFrame, resolutionGovernor, resolutionScale, streetPixelRatio, takePicture } from "./quality.ts";

const gpu = { maxTexture: 16384, software: false };

test("the detected tier follows the machine: cores, memory, the GPU and the viewer's preferences", () => {
  assert.equal(detectTier({ hardwareConcurrency: 10, deviceMemory: 16 }, gpu, false), "high");
  assert.equal(detectTier({ hardwareConcurrency: 4, deviceMemory: 8 }, gpu, false), "medium");
  assert.equal(detectTier({ hardwareConcurrency: 2, deviceMemory: 8 }, gpu, false), "low");
  assert.equal(detectTier({ hardwareConcurrency: 10, deviceMemory: 16 }, { maxTexture: 16384, software: true }, false), "low");
  assert.equal(detectTier({ hardwareConcurrency: 10, deviceMemory: 16 }, null, false), "low");
  assert.equal(detectTier({ hardwareConcurrency: 10, deviceMemory: 16 }, { maxTexture: 2048, software: false }, false), "low");
  // Data saver and reduced motion keep a strong machine at medium.
  assert.equal(detectTier({ hardwareConcurrency: 10, deviceMemory: 16, connection: { saveData: true } }, gpu, false), "medium");
  assert.equal(detectTier({ hardwareConcurrency: 10, deviceMemory: 16 }, gpu, true), "medium");
});

test("tiers only lower looks, from high (today's drawing) down to low", () => {
  const { high, medium, low } = qualityProfiles;
  assert.deepEqual([high.maxPixelRatio, high.antialias, high.weather, high.detailedRobots], [2, true, true, Infinity]);
  assert.ok(low.maxPixelRatio <= medium.maxPixelRatio && medium.maxPixelRatio <= high.maxPixelRatio);
  assert.ok(low.detailedRobots <= medium.detailedRobots && medium.detailedRobots <= high.detailedRobots);
  assert.equal(low.weather, false);
});

test("dynamic resolution changes at most once per hold under fluctuating frame times and never flips straight back", () => {
  const governor = resolutionGovernor(() => 0.5, 4000);
  const changes: { at: number; scale: number }[] = [];
  let now = 0, scale = governor.scale;
  // A minute of frames whose spacing swings between smooth and slow every second or two.
  for (let frame = 0; now < 60_000; frame++) {
    now += Math.floor(frame / 100) % 2 ? 31 : 12;
    const next = governor.note(now);
    if (next !== scale) changes.push({ at: now, scale: (scale = next) });
  }
  for (const [i, change] of changes.entries()) {
    const before = changes[i - 1];
    if (!before) continue;
    assert.ok(change.at - before.at >= 4000, "two changes " + (change.at - before.at) + " ms apart");
    if (change.scale > before.scale) assert.ok(change.at - before.at >= 8000, "a step back up waits twice the hold");
  }
  assert.ok(changes.length >= 2, "the probe swung the resolution " + changes.length + " times");
  // Steady slow frames step down one size at a time, and steady fast ones bring it back up.
  const steady = resolutionGovernor(() => 0.5, 4000);
  let t = 0;
  for (; t < 5000; t += 30) steady.note(t);
  assert.equal(steady.scale, 0.85);
  for (; t < 30_000; t += 10) steady.note(t);
  assert.equal(steady.scale, 1);
});

test("an on-demand scene keeps full resolution when its draws reach the next display frame", () => {
  let next: FrameRequestCallback | undefined, requested = 0;
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => { next = callback; return ++requested; });
  try {
    let stamp = 0;
    for (let frame = 0; frame < 135; frame++) {
      stamp += 1000 / 30;
      noteFrame(stamp);
      noteFrame(stamp);
      next?.(stamp + 1000 / 60);
    }
    assert.equal(requested, 135);
    assert.equal(resolutionScale(), 1);
    for (let frame = 0; frame < 90; frame++) {
      stamp += 1000 / 30;
      noteFrame(stamp);
      next?.(stamp + 1000 / 30);
    }
    assert.ok(resolutionScale() < 1, "sustained missed display frames reduce the resolution");
    for (let frame = 0; frame < 600; frame++) {
      stamp += 1000 / 60;
      noteFrame(stamp);
      next?.(stamp + 1000 / 60);
    }
    assert.equal(resolutionScale(), 1, "smooth display frames restore the full resolution");
  } finally { vi.unstubAllGlobals(); }
});

/** A street view drawn on a machine that needs `cost` milliseconds a picture at a ratio, and whether an older city stood in. */
function streetMachine(t: { onTestFinished(run: () => void): void }, cost: (ratio: number) => number | readonly [ms: number, stood: boolean], density = 2, h = 982, scale = 1) {
  vi.useFakeTimers();
  vi.stubGlobal("navigator", { webdriver: true });
  vi.stubGlobal("location", { search: "" });
  vi.stubGlobal("devicePixelRatio", density);
  let next: FrameRequestCallback | undefined, x = 0, doing: "draw" | "note" | undefined;
  const later: FrameRequestCallback[] = [];
  const abort = new AbortController(), repaint = vi.fn(), stamp = () => performance.now();
  // While the city runs, its own picture comes first in each display frame, then what else asked for that frame.
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => {
    if (doing === "note") next = fn; else if (doing) later.push(fn); else setTimeout(() => fn(stamp()), 16);
    return 1;
  });
  t.onTestFinished(() => { abort.abort(); pinLook(null); pinQuality(null); vi.useRealTimers(); vi.unstubAllGlobals(); });
  const ratio = streetPixelRatio(repaint, abort.signal);
  const view = () => ({ w: 1512, h, scale, ox: x, oy: 0, right: [1, 0, 0], down: [0, 1, 0], front: [0, 0, 1] }) as const;
  const draw = (ms: number, moves: boolean): number[] => {
    const seen: number[] = [];
    for (const end = stamp() + ms; stamp() < end;) {
      if (moves) x++;
      doing = "draw";
      const drawn = ratio(view());
      for (const run of later.splice(0)) run(stamp());
      seen.push(drawn);
      doing = "note";
      const picture = takePicture(), spent = cost(drawn), [ms, stood] = typeof spent === "number" ? [spent, false] : spent;
      if (picture) picture.stood = stood;
      noteFrame(stamp(), picture);
      doing = "draw";
      vi.advanceTimersByTime(ms);
      next?.(stamp());
    }
    doing = undefined;
    return seen;
  };
  return { draw, ratio: () => ratio(view()), repaint, abort };
}

test("a laptop that cannot move every pixel moves whole samples from its first gesture on and rests sharp", t => {
  // A wide view: at rest an older picture of the still city stands in, so only what moves is drawn.
  const { draw, repaint, ratio, abort } = streetMachine(t, ratio => [ratio > 1 && !resting ? 44 : 16, resting]);
  let resting = true;
  assert.deepEqual([...new Set(draw(4000, false))], [2], "sharp at rest, however long the city runs");
  for (let gesture = 0; gesture < 4; gesture++) {
    resting = false;
    assert.deepEqual([...new Set(draw(3000, true))], [1], "no gesture starts slow again");
    resting = true;
    assert.equal(draw(500, false).at(-1), 2, "sharp half a second after the camera stops");
  }
  resting = false;
  // A paused map draws nothing by itself: one more picture, and only when the last one was softer.
  draw(500, true);
  repaint.mockClear();
  vi.advanceTimersByTime(400);
  assert.equal(repaint.mock.calls.length, 1);
  assert.equal(ratio(), 2);
  vi.advanceTimersByTime(2000);
  assert.equal(repaint.mock.calls.length, 1);
  // The still city of the last picture was an older one: the paused map gets one of its own time.
  ratio();
  takePicture()!.stood = true;
  vi.advanceTimersByTime(1100);
  assert.equal(repaint.mock.calls.length, 2);
  draw(500, true);
  abort.abort();
  vi.advanceTimersByTime(2000);
  assert.equal(repaint.mock.calls.length, 2, "no delayed paint after disposal");
  pinQuality("high");
  assert.equal(ratio(), 2);
});

/** A running wide view at rest on a machine that needs `whole` ms for a whole sharp picture and `copy` ms where the still
 *  city stands in: `changes` says when something of the city is another one. As still-layer.ts: two whole pictures after
 *  each change and one every half second, and none is kept that is larger than its cap. */
function wideMachine(t: Parameters<typeof streetMachine>[0], changes: (now: number) => boolean, h: number, whole = 45, copy = 16) {
  let soon = 0, keptAt = 0, size = 0, moves = false;
  const machine = streetMachine(t, (ratio) => {
    const now = performance.now(), keeps = mayKeep(ratio * 1512 * ratio * h);
    if (moves || ratio !== size || changes(now)) soon = 2;
    size = ratio;
    const stood = keeps && !soon && now - keptAt < 500;
    if (soon) soon--; else if (!stood) keptAt = now;
    return [stood || ratio <= 1 ? copy : whole, stood];
  }, 2, h);
  const turns = (seen: readonly number[]): number => seen.filter((ratio, i) => i && ratio !== seen[i - 1]).length;
  return { ...machine, turns, draw: (ms: number, moving: boolean) => { moves = moving; return machine.draw(ms, moving); } };
}

test.each([["fast", 45, 16], ["slow", 120, 33]] as const)("a wide view that has to draw its whole city in each picture goes softer as a near one does, on a %s display", (_, whole, copy) => {
  const { draw, repaint, ratio, turns } = wideMachine({ onTestFinished }, () => true, 926, whole, copy);
  assert.equal(draw(1000, true).at(-1), 1);
  const rest = draw(9000, false);
  assert.ok(rest.includes(2), "sharp at first");
  assert.equal(rest.at(-1), 1, `but not at ${whole} ms a picture for good`);
  assert.ok(turns(rest) <= 2, `${turns(rest)} changes in nine seconds`);
  repaint.mockClear();
  vi.advanceTimersByTime(500);
  assert.deepEqual([repaint.mock.calls.length, ratio()], [1, 2], "a pause is sharp within half a second");
});

test.each([["a fast display", 16], ["a slow display", 33], ["a display slower than any rule", 48]] as const)("whole pictures between kept ones leave a wide view sharp on %s", (_, copy) => {
  const machine = wideMachine({ onTestFinished }, (now) => now % 1000 < 17, 926, 90, copy);
  assert.equal(machine.draw(1000, true).at(-1), 1);
  const rest = machine.draw(30_000, false);
  assert.equal(machine.turns(rest), 1, "sharp once, for good");
  assert.equal(rest.at(-1), 2);
  assert.equal(machine.draw(1000, true)[1], 1, "and cheap pictures do not prove that it can move them");
});

test("a kept city brings a wide view back to sharp, and one that comes and goes does not turn it over and over", t => {
  let still = false;
  const { draw, turns } = wideMachine(t, () => !still, 926);
  draw(1000, true);
  assert.equal(draw(4000, false).at(-1), 1);
  still = true;
  assert.equal(draw(200, false).at(-1), 2, "sharp at once when the city stands still again");
  const seen: number[] = [];
  for (let i = 0; i < 40; i++) { still = i % 2 > 0; seen.push(...draw(2500, false)); }
  assert.ok(turns(seen) <= 6, `${turns(seen)} changes in 100 seconds`);
  assert.equal(seen.at(-1), 2);
});

test("a scene whose sharp picture is too large to keep does not turn sharp because its softer one is kept", t => {
  const { draw, repaint, ratio, turns } = wideMachine(t, () => false, 982);
  assert.ok(!mayKeep(4 * 1512 * 982) && mayKeep(1512 * 982));
  draw(1000, true);
  const rest = draw(60_000, false);
  assert.ok(turns(rest) <= 6, `${turns(rest)} changes in a minute`);
  repaint.mockClear();
  vi.advanceTimersByTime(500);
  assert.deepEqual([repaint.mock.calls.length, ratio()], [1, 2], "a pause is sharp");
});

test("Default and Pixel move sharp until frames are late, for a smaller picture there changes the canvas", t => {
  t.onTestFinished(() => pinLook(null));
  for (const look of ["current", "pixel"] as const) {
    pinLook(look);
    const quick = streetMachine(t, () => 16);
    assert.deepEqual([...new Set([...quick.draw(1000, true), ...quick.draw(500, false), ...quick.draw(1000, true)])], [2], look + " keeps up");
    const slow = streetMachine(t, ratio => ratio > 1 ? 44 : 16, 1.5), first = slow.draw(2000, true);
    assert.equal(first[0], 1.5);
    assert.ok(first.filter((ratio, i) => i && ratio !== first[i - 1]).length === 1, "one change of size for the gesture");
  }
});

test("a running city too heavy to draw sharp at rest is softer, once, and sharp as soon as it pauses", t => {
  const { draw, repaint, ratio } = streetMachine(t, ratio => ratio > 1 ? 60 : 16);
  const seen = draw(9000, false);
  assert.equal(seen[0], 2);
  assert.deepEqual([...new Set(seen.slice(40))], [1], "it does not jump back and forth");
  vi.advanceTimersByTime(1100);
  assert.equal(repaint.mock.calls.length, 1);
  assert.equal(ratio(), 2);
});

test("a city that ran softer has its one sharp picture within half a second of its last, paused at rest or after a drag", t => {
  const { draw, repaint, ratio } = streetMachine(t, ratio => ratio > 1 ? 60 : 16);
  const painted: number[][] = [];
  let last = 0;
  // What the view does when it is asked for a picture: it draws one, which may ask for the next.
  repaint.mockImplementation(() => { painted.push([performance.now() - last, ratio()]); });
  const pause = (): number[][] => { last = performance.now(); painted.length = 0; vi.advanceTimersByTime(20_000); return [...painted]; };
  for (const drag of [false, true]) {
    assert.equal(draw(40_000, false).at(-1), 1, "it runs soft at rest");
    if (drag) assert.equal(draw(500, true).at(-1), 1);
    const [first, ...more] = pause();
    assert.deepEqual([first?.[1], more.length], [2, 0], "one picture, the sharp one, and none after it");
    assert.ok(first![0]! <= 500, `sharp after ${first![0]} ms`);
  }
  // Moved while paused: again one.
  draw(500, true);
  const [first, ...more] = pause();
  assert.deepEqual([first?.[1], more.length, first![0]! <= 500], [2, 0, true]);
});

test("a stall in a heavy running city is no pause: it does not turn sharp for it", t => {
  let n = 0, stalls = false;
  const { draw, repaint } = streetMachine(t, ratio => ratio > 1 ? 60 : stalls && ++n % 50 === 0 ? 700 : 16);
  draw(20_000, false); // Well before it is next tried sharp by itself.
  stalls = true;
  assert.deepEqual([...new Set(draw(5000, false))], [1]);
  assert.equal(repaint.mock.calls.length, 0);
});

test("what one city learned about a slow machine ends with it", t => {
  const STREET = 16, slow = streetMachine(t, ratio => ratio > 1 ? 60 : 16, 2, 982, STREET);
  for (let i = 0; i < 40; i++) { slow.draw(40_000, false); slow.draw(2000, true); }
  slow.abort.abort();
  const next = streetMachine(t, () => 16, 2, 982, STREET);
  assert.deepEqual([...new Set(next.draw(3000, false))], [2], "the next city is sharp at rest");
  assert.deepEqual([...new Set(next.draw(2000, true))], [2], "and in motion once it has shown that it can");
});

test("Detailed chosen in the menu gives way on a machine that misses frames, a pinned look never does", t => {
  const strain = vi.spyOn(detailPressure, "strain", "get"), canvas = {};
  t.onTestFinished(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); pinLook(null); });
  vi.stubGlobal("navigator", { webdriver: true });
  vi.stubGlobal("localStorage", { getItem: (key: string) => key === "noopolis.look" ? "detailed" : null });
  strain.mockReturnValue(0);
  assert.equal(zoomDetail(canvas, 1), 2);
  strain.mockReturnValue(1);
  assert.equal(zoomDetail(canvas, 1), 0);
  assert.equal(zoomDetail(canvas, 40), 2);
  pinLook("detailed");
  assert.equal(zoomDetail(canvas, 1), 2);
});

test("the automatic phone profile limits the shadow map and defers the near pack without changing saved styles", (t) => {
  vi.stubGlobal("navigator", { webdriver: true, maxTouchPoints: 5, hardwareConcurrency: 8, deviceMemory: 8 });
  vi.stubGlobal("innerWidth", 390);
  t.onTestFinished(() => { vi.unstubAllGlobals(); pinLook(null); });
  const canvas = {};
  assert.equal(zoomDetail(canvas, 8), 0);
  assert.equal(zoomDetail(canvas, 12), 1);
  assert.equal(zoomDetail(canvas, 17), 2);
  assert.equal(zoomVertices(), 1_500_000);
  pinLook("detailed");
  assert.equal(zoomDetail(canvas, 1), 2);
  pinLook("pixel");
  assert.equal(zoomVertices(), 3_500_000);
});

test("perspective flights use altitude above local ground, even with a fixed focal length", t => {
  pinQuality("high");
  t.onTestFinished(() => pinQuality(null));
  const canvas = {};
  const view = (y: number) => ({ scale: 50, perspective: { eye: [0, y, 0], groundY: 10, focal: 900, near: .08, far: 500 } });
  assert.equal(zoomDetail(canvas, view(310)), 0);
  assert.equal(zoomDetail(canvas, view(160)), 1);
  assert.equal(zoomDetail(canvas, view(120)), 2);
  assert.equal(zoomDetail(canvas, view(12)), 2);
});

test("the same near pack survives a quick return, then releases once while idle or on a look change", t => {
  vi.useFakeTimers();
  t.onTestFinished(() => { vi.useRealTimers(); });
  const held = new StreetPeople(), dispose = vi.fn(), load = vi.fn(() => ({ emit: () => false, dispose }));
  const original = held.use(load);
  held.away(true);
  vi.advanceTimersByTime(6000);
  assert.equal(held.use(load), original);
  vi.advanceTimersByTime(6000);
  assert.equal(load.mock.calls.length, 1);
  assert.equal(dispose.mock.calls.length, 0);
  held.away(true);
  vi.advanceTimersByTime(12000);
  assert.equal(dispose.mock.calls.length, 1);
  assert.notEqual(held.use(load), original);
  held.away(false);
  held.dispose();
  assert.equal(dispose.mock.calls.length, 2);
});

test("a strained phone drops what only an eye close by sees, then the street, also at eye height", (t) => {
  vi.stubGlobal("navigator", { webdriver: true, maxTouchPoints: 5, hardwareConcurrency: 8, deviceMemory: 8 });
  vi.stubGlobal("innerWidth", 390);
  t.onTestFinished(() => { vi.restoreAllMocks(); vi.unstubAllGlobals(); pinLook(null); });
  const canvas = {}, strain = vi.spyOn(detailPressure, "strain", "get");
  const atEye = { scale: 56, perspective: { eye: [0, 1, 0], groundY: 0, focal: 900, near: .08, far: 500 } } as never;
  const levels = [0, 1, 2].map((step) => { strain.mockReturnValue(step); return [strained(), zoomDetail(canvas, atEye)]; });
  assert.deepEqual(levels, [[false, 2], [true, 2], [true, 1]]);
  pinLook("detailed");
  assert.deepEqual([strained(), zoomDetail(canvas, atEye)], [false, 2], "a chosen look keeps everything");
});

test("pictures that put the city back after a lost graphics context say nothing about the machine, later ones do again", (t) => {
  let next: FrameRequestCallback | undefined, now = 1e6;
  vi.stubGlobal("navigator", { webdriver: true });
  vi.stubGlobal("location", { search: "" });
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { next = fn; return 1; });
  t.onTestFinished(() => { vi.unstubAllGlobals(); detailPressure.reset(); });
  const pictures = (ms: number, gap: number): void => { for (const end = now + ms; now < end;) { noteFrame(now); next?.(now += gap); } };
  zoomVertices();
  detailPressure.reset();
  const whole = zoomVertices(), sharp = resolutionScale();
  cardReturned(now);
  pictures(8000, 60);
  cityStands(now);
  pictures(2500, 60);
  cityStands(now);
  assert.deepEqual([zoomVertices(), resolutionScale()], [whole, sharp]);
  pictures(8000, 60);
  assert.ok(zoomVertices() < whole, "a slow machine still sheds detail");
});
