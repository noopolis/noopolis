import { describe, expect, it, vi } from "vitest";
import type { AxisView } from "../layout/index.ts";
import { TREE_CARD, trackTreeLoad, type Backdrop, type TileSource, type TreeSource } from "../three/index.ts";
import { backdropPainter } from "./backdrop-painter.ts";

const plan = (scale: number, cx = 50, cz = 50, w = 200, h = 200): AxisView => ({
  right: [1, 0, 0], down: [0, 0, 1], front: [0, 1, 0], scale, ox: w / 2 - cx * scale, oy: h / 2 - cz * scale, w, h,
});

function mockTrees(height: number): TreeSource {
  const data = new Float32Array([50, 0, 50, height]);
  return {
    cells: [{ box: [0, 100, 0, 100], floor: 0, ceiling: 10, trees: [0] }],
    count: 1,
    stride: 4,
    model: () => TREE_CARD,
    instances: () => data,
  };
}

function mockSource(tag: number): TileSource {
  return {
    left: 0, near: 0, width: 100, depth: 100,
    levels: [{
      size: 50, from: 0, floor: 0, ceiling: 10,
      box: (c, r) => [c * 50, c * 50 + 50, r * 50, r * 50 + 50],
      build: () => ({ flats: new Float32Array(18).fill(tag) }),
    }],
  };
}

function mockBackdrop(tiles: TileSource, trees: TreeSource, extra: Partial<Backdrop> = {}): Backdrop {
  return {
    tiles,
    reach: 100,
    land: new Float32Array(0),
    buildingsOf: () => [],
    trees: () => trees,
    ...extra,
  };
}

describe("backdropPainter", () => {
  it("keeps trees drawn across every frame while a refined backdrop streams in, then swaps and fires onRefined", () => {
    let clock = 0;
    const now = vi.spyOn(performance, "now").mockImplementation(() => clock);
    try {
      const painter = backdropPainter();
      const view = plan(2);
      const plainTrees = mockTrees(4), roofTrees = mockTrees(5);
      const plain = mockBackdrop(mockSource(1), plainTrees);

      // Settle the initial plain backdrop until trees are planted.
      for (let i = 0; i < 20; i++) {
        clock += 50;
        const draw = painter.frame(plain, view, true);
        if (draw?.trees && !(painter.stats()?.pending)) break;
      }
      const settled = painter.frame(plain, view, true);
      expect(settled?.trees?.groups.length).toBeGreaterThan(0);
      expect(settled?.trees?.source).toBe(plainTrees);

      // Refine with a multi-tile survey backdrop that takes several frames and a 250 ms dissolve to settle.
      const onRefined = vi.fn();
      const prepareTrees = vi.fn().mockReturnValueOnce(false).mockReturnValueOnce(false).mockReturnValue(true);
      const refined = mockBackdrop(mockSource(2), roofTrees, { refines: plain.tiles, onRefined, prepareTrees });
      let sawPending = false;
      for (let i = 0; i < 40; i++) {
        clock += 50;
        const draw = painter.frame(refined, view, true);
        // Trees must never disappear on any frame while refined tiles are still streaming.
        expect(draw?.trees?.groups.length).toBeGreaterThan(0);
        const pending = painter.stats()?.pending ?? 0;
        if (prepareTrees.mock.calls.length > 0 && prepareTrees.mock.calls.length < 3) {
          expect(pending).toBeGreaterThan(0);
          expect(draw?.trees?.source).toBe(plainTrees);
          expect(onRefined).not.toHaveBeenCalled();
        }
        if (pending > 0 && !onRefined.mock.calls.length) sawPending = true;
        if (!pending) break;
      }
      expect(sawPending).toBe(true);
      expect(onRefined).toHaveBeenCalledTimes(1);
      const done = painter.frame(refined, view, true);
      expect(done?.trees?.source).toBe(roofTrees);
      expect(prepareTrees).toHaveBeenCalledTimes(3);
      expect(painter.stats()?.pending).toBe(0);
    } finally {
      now.mockRestore();
    }
  });

  it("forwards roofPhotos spec onto painted frames", () => {
    const painter = backdropPainter();
    const tiles = { left: 0, near: 0, width: 10, depth: 10, prepare: () => true, levels: [] };
    const view = { w: 1280, h: 720, scale: 10, ox: 640, oy: 360, right: [1, 0, 0] as const, down: [0, 0, 1] as const, front: [0, 1, 0] as const };
    const painted = painter.frame(
      { tiles, land: new Float32Array(), reach: 50, buildingsOf: () => [], roofPhotos: { city: "amsterdam" } },
      view, true, null, null, [], 0.5, 0,
    );
    expect(painted?.roofPhotos).toEqual({ city: "amsterdam" });
    painter.clear();
  });
});

it("rebuilds uploaded tiles after context restoration and stops listening on disposal", () => {
  const canvas = new EventTarget(), redraw = vi.fn();
  const painter = backdropPainter(canvas, redraw);
  const city = mockBackdrop(mockSource(3), mockTrees(4)), view = plan(2);
  const draw = () => painter.frame(city, view, true);
  const settled = () => {
    let frame = draw()!;
    for (let i = 0; i < 20 && !frame.tiles.length; i++) frame = draw()!;
    return frame.tiles[0]!.tile;
  };
  const tile = settled();
  const original = tile.take();
  expect(original?.flats[0]).toBe(3);
  expect(tile.take()).toBeNull();
  canvas.dispatchEvent(new Event("webglcontextrestored"));
  expect(redraw).toHaveBeenCalledOnce();
  const restored = draw()!;
  expect(restored.released).toContain(tile);
  expect(settled().take()).toEqual(original);
  expect(draw()!.released).not.toContain(tile);
  painter.clear();
  canvas.dispatchEvent(new Event("webglcontextrestored"));
  expect(redraw).toHaveBeenCalledOnce();
});

it("reads fixed draw options once per backdrop and clears them on a city change", () => {
  const painter = backdropPainter();
  const view = plan(2);
  const city = mockBackdrop(mockSource(1), mockTrees(4), { trafficCity: "rome", hasTerrain: true });
  const read = vi.fn(() => "rome");
  Object.defineProperty(city, "trafficCity", { get: read });
  for (let i = 0; i < 3; i++) {
    expect(painter.frame(city, view, true)).toMatchObject({ trafficCity: "rome", hasTerrain: true });
  }
  expect(read).toHaveBeenCalledOnce();
  const next = mockBackdrop(mockSource(2), mockTrees(4));
  const frame = painter.frame(next, view, true);
  expect(frame).not.toHaveProperty("trafficCity");
  expect(frame).not.toHaveProperty("hasTerrain");
  painter.clear();
});

it("gives a still phone time to finish a tile but keeps the normal slice for motion and desktops", () => {
  const deadlines: number[] = [];
  const now = vi.spyOn(performance, "now").mockReturnValue(0);
  vi.stubGlobal("navigator", { maxTouchPoints: 5 });
  vi.stubGlobal("innerWidth", 390);
  const painter = backdropPainter();
  try {
    const city = mockBackdrop({ ...mockSource(1), step: end => deadlines.push(end) }, mockTrees(4));
    const camera = plan(2);
    const draw = (tick: number | undefined, view = camera) => painter.frame(city, view, true, null, null, [], 0, 0, undefined, [], tick);
    for (let i = 0; i < 4; i++) draw(undefined);
    expect(deadlines.splice(0)).toEqual([4, 4, 4, 9]);
    for (let i = 0; i < 5; i++) draw(1);
    draw(2);
    for (let i = 0; i < 4; i++) draw(2);
    draw(2, plan(2, 55));
    vi.stubGlobal("innerWidth", 1280);
    for (let i = 0; i < 5; i++) draw(2);
    expect(deadlines).toEqual([4, 4, 4, 9, 9, 4, 4, 4, 9, 9, 4, 4, 4, 4, 4, 4]);
  } finally {
    painter.clear();
    now.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("prepares a complete yard without repainting each batch and pauses it while dragging", () => {
  vi.stubGlobal("navigator", { maxTouchPoints: 5 });
  vi.stubGlobal("innerWidth", 390);
  const calls = new Map<number, FrameRequestCallback>();
  let next = 0, ready = false;
  vi.stubGlobal("requestAnimationFrame", (fn: FrameRequestCallback) => { calls.set(++next, fn); return next; });
  vi.stubGlobal("cancelAnimationFrame", (id: number) => calls.delete(id));
  const step = () => {
    const run = calls.get(next)!;
    calls.delete(next);
    run(0);
  };
  const redraw = vi.fn(), painter = backdropPainter(undefined, redraw);
  try {
    const camera = plan(2), trees = mockTrees(4);
    const prepareTrees = vi.fn<(ms: number, day?: number) => boolean>(() => ready);
    const city = mockBackdrop(mockSource(1), trees, { prepareTrees });
    const draw = () => painter.frame(city, camera, true, null, null, [], 173);
    for (let i = 0; i < 10 && !calls.size; i++) draw();
    expect(painter.stats()).toMatchObject({ pending: 1, asyncOnly: true });
    // Several slow frames reduce the ordinary tile allowance to 1 ms. The clock
    // keeps moving even though the camera is fixed and the tiles have finished.
    const timeline = { currentTime: 500000 };
    vi.stubGlobal("document", { timeline });
    for (let tick = 1; tick <= 5; tick++) {
      timeline.currentTime += 50;
      painter.frame(city, camera, true, null, null, [], 173, 0, undefined, [], tick);
      step();
      expect(prepareTrees.mock.lastCall).toEqual([4, 173]);
    }
    vi.stubGlobal("document", undefined);
    painter.pauseTrees();
    expect(calls.size).toBe(0);
    expect(painter.stats()?.asyncOnly).toBeFalsy();
    expect(draw()?.trees).toBeUndefined();
    for (let i = 0; i < 4; i++) step();
    expect(prepareTrees.mock.lastCall).toEqual([9, 173]);
    expect(redraw).not.toHaveBeenCalled();
    ready = true;
    step();
    expect(redraw).toHaveBeenCalledOnce();
    expect(draw()?.trees?.source).toBe(trees);
    expect(calls.size).toBe(0);
  } finally {
    painter.clear();
    vi.unstubAllGlobals();
  }
});

it("finishes the opening map on a stationary phone even when the clock ticks every frame", () => {
  vi.stubGlobal("navigator", { maxTouchPoints: 5 });
  vi.stubGlobal("innerWidth", 360);
  const timeline = { currentTime: 500000 };
  vi.stubGlobal("document", { timeline });
  let clock = 0;
  const now = vi.spyOn(performance, "now").mockImplementation(() => clock);
  const painter = backdropPainter();
  try {
    const source = mockSource(1), camera = plan(2);
    const city = mockBackdrop({ ...source, levels: [{ ...source.levels[0]!, size: 100, from: 1.5,
      *buildInSteps() {
        for (let i = 0; i < 32; i++) { clock++; yield; }
        return { flats: new Float32Array(60) };
      },
    }] }, mockTrees(4));
    for (let tick = 1; tick <= 10; tick++) {
      timeline.currentTime += 50;
      painter.frame(city, camera, true, null, null, [], 106, 0, undefined, [], tick);
    }
    expect(painter.stats()?.resident).toBe(1);
    // Let the new tile finish its fade after it becomes resident.
    for (let tick = 11; tick <= 20; tick++) {
      clock += 50;
      timeline.currentTime += 50;
      painter.frame(city, camera, true, null, null, [], 106, 0, undefined, [], tick);
    }
    expect(painter.stats()?.pending).toBe(0);
  } finally {
    painter.clear();
    now.mockRestore();
    vi.unstubAllGlobals();
  }
});

it("clears the last map item when the crown atlas request aborts", async () => {
  const painter = backdropPainter();
  const camera = plan(2), city = mockBackdrop(mockSource(1), mockTrees(4));
  for (let frame = 0; frame < 20; frame++) {
    if (painter.frame(city, camera, true)?.trees && !painter.stats()?.pending) break;
  }
  expect(painter.stats()?.pending).toBe(0);
  const request = new AbortController();
  const atlas = trackTreeLoad(new Promise<void>((_, reject) => {
    request.signal.addEventListener("abort", () => reject(request.signal.reason), { once: true });
  }));
  expect(painter.stats()).toMatchObject({ pending: 1, asyncOnly: true });

  request.abort();
  await expect(atlas).rejects.toMatchObject({ name: "AbortError" });
  expect(painter.stats()?.pending).toBe(0);
  painter.clear();
});
