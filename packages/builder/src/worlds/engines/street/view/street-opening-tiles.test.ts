import { afterEach, expect, it, vi } from "vitest";
import { OpeningTrafficCadence, openingTileTraffic, primeOpeningTileIndex } from "./street-opening-tiles.ts";
import type { DrawnTraffic } from "./street-walkers.ts";

const frame = { items: [], crowd: [], dots: null, drawnWalkers: 0, drawnDots: 0, drawnRobots: 0 } satisfies DrawnTraffic;

afterEach(() => vi.unstubAllGlobals());

it("returns a paintable snapshot while waiting for traffic and samples it only every third opening frame", () => {
  const cadence = new OpeningTrafficCadence(), draw = vi.fn<() => DrawnTraffic | undefined>();
  draw.mockReturnValueOnce(undefined).mockReturnValue({ ...frame, drawnWalkers: 1 });
  expect(cadence.draw(true, 1, draw)).toEqual(frame);
  expect(cadence.draw(true, 1, draw)).toEqual(frame);
  expect(cadence.draw(true, 2, draw)).toEqual(frame);
  expect(cadence.draw(true, 3, draw)).toEqual(frame);
  expect(cadence.draw(true, 4, draw)?.drawnWalkers).toBe(1);
  expect(draw).toHaveBeenCalledTimes(2);
});

it("restores normal traffic in the same frame on touch, then stops priority when visible tiles settle", () => {
  const doc = Object.assign(new EventTarget(), { timeline: { currentTime: 16 } });
  vi.stubGlobal("document", doc);
  vi.stubGlobal("navigator", { maxTouchPoints: 1 });
  vi.stubGlobal("innerWidth", 360);
  const signal = new AbortController().signal;
  const opening = openingTileTraffic(true, signal), draw = vi.fn(() => frame);
  expect(opening.mode(false)).toBe("prioritize");
  opening.draw(opening.mode(false), draw);
  opening.draw(opening.mode(false), draw);
  expect(draw).toHaveBeenCalledTimes(1);
  doc.dispatchEvent(Object.assign(new Event("pointerdown"), { pointerId: 1, pointerType: "touch" }));
  expect(opening.mode(false)).toBe("track");
  opening.draw(opening.mode(false), draw);
  expect(draw).toHaveBeenCalledTimes(2);
  doc.dispatchEvent(Object.assign(new Event("pointerup"), { pointerId: 1 }));
  expect(opening.mode(false)).toBe("prioritize");
  const pane = { setAttribute: vi.fn(), toggleAttribute: vi.fn() };
  opening.report(pane, { resident: 1, vertices: 10, pending: 1, built: 1, slowest: 1, visiblePending: false, treesPending: true });
  expect(opening.mode(false)).toBeUndefined();
  expect(pane.toggleAttribute).toHaveBeenCalledWith("data-map-visible-complete", true);
  expect(pane.setAttribute).not.toHaveBeenCalled();
  opening.report(pane, { resident: 1, vertices: 10, pending: 0, built: 1, slowest: 1, treesPending: false });
  expect(pane.setAttribute).toHaveBeenCalledWith("data-map-trees-complete", "");
});

it("cancels the queued index slice when preparation hands off to playback", () => {
  const request = vi.fn(() => 17), cancel = vi.fn();
  const prepare = vi.fn(() => false);
  vi.stubGlobal("navigator", { maxTouchPoints: 1 });
  vi.stubGlobal("innerWidth", 360);
  vi.stubGlobal("requestAnimationFrame", request);
  vi.stubGlobal("cancelAnimationFrame", cancel);
  const stop = primeOpeningTileIndex({ prepare });
  expect(request).toHaveBeenCalledOnce();
  stop?.();
  expect(cancel).toHaveBeenCalledExactlyOnceWith(17);
  expect(prepare).not.toHaveBeenCalled();
});
