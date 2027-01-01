import { afterEach, expect, it, vi } from "vitest";
import { pinLook, pinQuality } from "../../../core/index.ts";
import { standInCanvas } from "../../../core/canvas-test-support.ts";
import { realRoofs, type RoofedScene } from "./street-real-roofs.ts";

const read = vi.hoisted(() => vi.fn(() => Promise.resolve(undefined as unknown)));
vi.mock("#city-maps", async importOriginal => ({ ...await importOriginal<object>(), loadCityRoofFaces: read }));

afterEach(() => {
  pinQuality(null);
  pinLook(null);
  vi.unstubAllGlobals();
  read.mockClear();
});

function page(width: number) {
  vi.stubGlobal("location", { search: "" });
  vi.stubGlobal("innerWidth", width);
  const frames: FrameRequestCallback[] = [];
  vi.stubGlobal("requestAnimationFrame", (cb: FrameRequestCallback) => frames.push(cb));
  const roofs = realRoofs("berlin"), abort = new AbortController();
  const scene = { mesh: {}, roofed: vi.fn() } as unknown as RoofedScene;
  const canvas = standInCanvas();
  return { abort, frame: () => frames.splice(0).forEach(draw => draw(0)),
    draw: (scale: number) => roofs.approach(scene, canvas, scale, abort.signal, vi.fn()) };
}

it.each(["medium", "high"] as const)("streams the survey after the first %s desktop picture, even when the camera rests", tier => {
  pinQuality(tier);
  const city = page(1440);
  city.draw(1);
  city.draw(1);
  expect(read).not.toHaveBeenCalled();
  city.frame();
  expect(read).not.toHaveBeenCalled();
  city.frame();
  expect(read).toHaveBeenCalledTimes(1);
});

it("a phone waits for approach, and leaving or changing looks cancels deferred work", () => {
  pinQuality("medium");
  const phone = page(390);
  phone.draw(1);
  phone.frame(); phone.frame();
  expect(read).not.toHaveBeenCalled();
  phone.draw(18);
  expect(read).toHaveBeenCalledTimes(1);
  const city = page(1440);
  city.draw(1);
  city.abort.abort();
  city.frame(); city.frame();
  const other = page(1440);
  other.draw(1);
  pinLook("pixel");
  other.frame(); other.frame();
  expect(read).toHaveBeenCalledTimes(1);
});

it("keeps scene monuments visible while streamed roofs refine and hides them via onRefined", async () => {
  vi.stubGlobal("location", { search: "" });
  read.mockResolvedValueOnce({} as unknown);
  const plainTiles = { left: 0, near: 0, width: 10, depth: 10, levels: [] };
  const roofTiles = { left: 0, near: 0, width: 10, depth: 10, levels: [] };
  const span = { first: 12, end: 24, hidden: false };
  const plain = { tiles: plainTiles, reach: 10, land: new Float32Array(0), buildingsOf: () => [] };
  const roofed = { tiles: roofTiles, reach: 10, land: new Float32Array(0), buildingsOf: () => [] };
  const scene = {
    mesh: { backdrop: plain, culledSpans: [span] },
    monuments: new Set([12]),
    *roofed() { yield; return roofed; },
  } as unknown as RoofedScene;
  const roofs = realRoofs("berlin");
  expect(await roofs.dress(scene)).toBe(true);
  expect(scene.mesh.backdrop?.refines).toBe(plainTiles);
  expect(span.hidden).toBe(false);
  scene.mesh.backdrop?.onRefined?.();
  expect(scene.mesh.backdrop?.refines).toBeUndefined();
  expect(span.hidden).toBe(true);
});

it("drops the unroofed plain backdrop after onRefined when plainBackdrop factory exists and rebuilds it on Current", async () => {
  vi.stubGlobal("location", { search: "" });
  read.mockResolvedValueOnce({} as unknown);
  const plainTiles = { left: 0, near: 0, width: 10, depth: 10, levels: [] };
  const roofTiles = { left: 0, near: 0, width: 10, depth: 10, levels: [] };
  const plain = { tiles: plainTiles, reach: 10, land: new Float32Array(0), buildingsOf: () => [] };
  const rebuiltPlain = { tiles: plainTiles, reach: 10, land: new Float32Array(0), buildingsOf: () => [] };
  const roofed = { tiles: roofTiles, reach: 10, land: new Float32Array(0), buildingsOf: () => [] };
  const plainBackdrop = vi.fn(() => rebuiltPlain);
  const scene = {
    mesh: { backdrop: plain, culledSpans: [] },
    plainBackdrop,
    *roofed() { yield; return roofed; },
  } as unknown as RoofedScene;
  const roofs = realRoofs("berlin");
  expect(await roofs.dress(scene)).toBe(true);
  scene.mesh.backdrop?.onRefined?.();
  // Approach after refinement must not re-fetch roofs.
  roofs.approach(scene, standInCanvas(), 18, new AbortController().signal, vi.fn());
  expect(read).toHaveBeenCalledTimes(1);
  // Switching back to Current rebuilds plain backdrop through plainBackdrop instead of retaining the old one.
  pinLook("current");
  expect(await roofs.dress(scene)).toBe(true);
  expect(plainBackdrop).toHaveBeenCalledTimes(1);
  expect(scene.mesh.backdrop).toBe(rebuiltPlain);
});

it("releases surveyed roofs on phone automatic overview after idle and cancels when zooming back in", async () => {
  vi.useFakeTimers();
  try {
    vi.stubGlobal("location", { search: "" });
    vi.stubGlobal("innerWidth", 390);
    vi.stubGlobal("navigator", { maxTouchPoints: 5 });
    read.mockResolvedValueOnce({} as unknown);
    const plainTiles = { left: 0, near: 0, width: 10, depth: 10, levels: [] };
    const roofTiles = { left: 0, near: 0, width: 10, depth: 10, levels: [] };
    const plain = { tiles: plainTiles, reach: 10, land: new Float32Array(0), buildingsOf: () => [] };
    const rebuiltPlain = { tiles: plainTiles, reach: 10, land: new Float32Array(0), buildingsOf: () => [] };
    const roofed = { tiles: roofTiles, reach: 10, land: new Float32Array(0), buildingsOf: () => [] };
    const plainBackdrop = vi.fn(() => rebuiltPlain);
    const draw = vi.fn();
    const scene = {
      mesh: { backdrop: plain, culledSpans: [] },
      plainBackdrop,
      *roofed() { yield; return roofed; },
    } as unknown as RoofedScene;
    const roofs = realRoofs("berlin"), abort = new AbortController(), canvas = standInCanvas();
    expect(await roofs.dress(scene)).toBe(true);
    scene.mesh.backdrop?.onRefined?.();
    // Brief return to overview then back to near cancels the release timer.
    roofs.approach(scene, canvas, 1, abort.signal, draw);
    vi.advanceTimersByTime(4000);
    roofs.approach(scene, canvas, 18, abort.signal, draw);
    vi.advanceTimersByTime(10000);
    expect(plainBackdrop).not.toHaveBeenCalled();
    // Resting at overview for 8 seconds swaps back to plainBackdrop to free roof-faces JS memory.
    roofs.approach(scene, canvas, 1, abort.signal, draw);
    vi.advanceTimersByTime(8000);
    expect(plainBackdrop).toHaveBeenCalledTimes(1);
    expect(scene.mesh.backdrop).toBe(rebuiltPlain);
    expect(draw).toHaveBeenCalledTimes(1);
  } finally {
    vi.useRealTimers();
  }
});
