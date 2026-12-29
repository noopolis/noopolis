import { afterEach, expect, it, vi } from "vitest";
import { pinLook, pinQuality } from "../../../core/index.ts";
import { realRoofs, type RoofedScene } from "./street-real-roofs.ts";

const read = vi.hoisted(() => vi.fn(() => Promise.resolve(undefined)));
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
  const canvas = {} as HTMLCanvasElement;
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
