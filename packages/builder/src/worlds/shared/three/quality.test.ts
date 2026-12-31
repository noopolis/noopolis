import assert from "node:assert/strict";
import { test, vi } from "vitest";
import { detailPressure, pinLook, pinQuality, qualityProfiles } from "../../core/index.ts";
import { StreetPeople } from "./library/gate.ts";
import { stillCity } from "./still-layer.ts";
import { strained, zoomDetail, zoomVertices, detectTier, noteFrame, resolutionGovernor, resolutionScale, streetPixelRatio } from "./quality.ts";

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

/** A street view drawn on a machine that needs `cost` milliseconds a picture at a ratio. */
function streetMachine(t: { onTestFinished(run: () => void): void }, cost: (ratio: number) => number, density = 2) {
  vi.useFakeTimers();
  vi.stubGlobal("navigator", { webdriver: true });
  vi.stubGlobal("location", { search: "" });
  vi.stubGlobal("devicePixelRatio", density);
  let next: FrameRequestCallback | undefined, x = 0;
  const abort = new AbortController(), repaint = vi.fn(), stamp = () => performance.now();
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { next = fn; return 1; });
  t.onTestFinished(() => { abort.abort(); pinLook(null); pinQuality(null); vi.useRealTimers(); vi.unstubAllGlobals(); });
  const ratio = streetPixelRatio(repaint, abort.signal);
  const view = () => ({ w: 1512, h: 982, scale: 1, ox: x, oy: 0, right: [1, 0, 0], down: [0, 1, 0], front: [0, 0, 1] }) as const;
  const draw = (ms: number, moves: boolean): number[] => {
    const seen: number[] = [];
    for (const end = stamp() + ms; stamp() < end;) {
      if (moves) x++;
      const drawn = ratio(view());
      seen.push(drawn);
      noteFrame(stamp());
      vi.advanceTimersByTime(cost(drawn));
      next?.(stamp());
    }
    return seen;
  };
  return { draw, ratio: () => ratio(view()), repaint, abort };
}

test("a laptop that cannot move every pixel moves whole samples from its first gesture on and rests sharp", t => {
  const { draw, repaint, ratio, abort } = streetMachine(t, ratio => ratio > 1 ? 44 : 16);
  stillCity.keeps = true; // A wide view: at rest only what moves is drawn.
  t.onTestFinished(() => { Object.assign(stillCity, { keeps: false, stood: false }); });
  assert.deepEqual([...new Set(draw(4000, false))], [2], "sharp at rest, however long the city runs");
  for (let gesture = 0; gesture < 4; gesture++) {
    assert.deepEqual([...new Set(draw(3000, true))], [1], "no gesture starts slow again");
    assert.equal(draw(500, false).at(-1), 2, "sharp half a second after the camera stops");
  }
  // A paused map draws nothing by itself: one more picture, and only when the last one was softer.
  draw(500, true);
  repaint.mockClear();
  vi.advanceTimersByTime(400);
  assert.equal(repaint.mock.calls.length, 1);
  assert.equal(ratio(), 2);
  vi.advanceTimersByTime(2000);
  assert.equal(repaint.mock.calls.length, 1);
  // The still city of the last picture was an older one: the paused map gets one of its own time.
  stillCity.stood = true;
  ratio();
  vi.advanceTimersByTime(1100);
  assert.equal(repaint.mock.calls.length, 2);
  stillCity.stood = false;
  draw(500, true);
  abort.abort();
  vi.advanceTimersByTime(2000);
  assert.equal(repaint.mock.calls.length, 2, "no delayed paint after disposal");
  pinQuality("high");
  assert.equal(ratio(), 2);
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
