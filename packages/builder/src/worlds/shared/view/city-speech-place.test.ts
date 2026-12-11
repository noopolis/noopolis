import { describe, expect, it } from "vitest";
import type { Occupied } from "./scene-labels.ts";
import { placeSpeech } from "./city-speech-place.ts";

const bounds = { w: 800, h: 600 };
const clear = (at: { x: number; y: number }, w: number, h: number, box: Occupied): boolean =>
  at.x + w <= box.x - 3 || at.x >= box.x + box.w + 3 || at.y + h <= box.y - 3 || at.y >= box.y + box.h + 3;

describe("speech bubble placement", () => {
  it("sits a bubble centred just above its speaker", () => {
    expect(placeSpeech([{ w: 100, h: 40, ax: 400, ay: 300 }], [], bounds)).toEqual([{ x: 350, y: 260 }]);
  });

  it("stacks bubbles over one spot without overlap, the first placed nearest the head", () => {
    const [first, second] = placeSpeech([{ w: 100, h: 40, ax: 400, ay: 300 }, { w: 100, h: 40, ax: 405, ay: 300 }], [], bounds);
    expect(first).toEqual({ x: 350, y: 260 });
    expect(clear(second!, 100, 40, { ...first!, w: 100, h: 40 })).toBe(true);
  });

  it("keeps a bubble where it sat while that stays clear, and moves it only when something takes the spot", () => {
    const lifted = { x: -50, y: -120 };
    expect(placeSpeech([{ w: 100, h: 40, ax: 400, ay: 300, kept: lifted }], [], bounds)).toEqual([{ x: 350, y: 180 }]);
    const [moved] = placeSpeech([{ w: 100, h: 40, ax: 400, ay: 300, kept: lifted }], [{ x: 340, y: 170, w: 120, h: 30 }], bounds);
    expect(moved).toEqual({ x: 350, y: 260 });
  });

  it("never sits over another bubble's line to its speaker when it can lean aside", () => {
    const [up, next] = placeSpeech([
      { w: 100, h: 40, ax: 400, ay: 300, kept: { x: -50, y: -200 } },
      { w: 100, h: 40, ax: 420, ay: 300 },
    ], [], bounds);
    expect(up).toEqual({ x: 350, y: 100 });
    // Centred, it would cover the line from the first bubble down to x 400; it leans right of it instead.
    expect(next).toEqual({ x: 410, y: 260 });
  });

  it("never covers a name, a label or a face it can get clear of", () => {
    const name = { x: 330, y: 250, w: 140, h: 18 }, face = { x: 385, y: 300, w: 30, h: 20 };
    const neighbour = { x: 300, y: 200, w: 90, h: 18 };
    const [at] = placeSpeech([{ w: 100, h: 40, ax: 400, ay: 300 }], [name, face, neighbour], bounds);
    for (const box of [name, face, neighbour]) expect(clear(at!, 100, 40, box)).toBe(true);
  });

  it("on a screen full of labels still keeps bubbles apart, and stays on screen left of a card", () => {
    const wall = { x: 0, y: 0, w: 800, h: 600 };
    const [a, b] = placeSpeech([{ w: 100, h: 40, ax: 400, ay: 300 }, { w: 100, h: 40, ax: 400, ay: 300 }], [wall], bounds);
    expect(a).toEqual({ x: 350, y: 260 });
    expect(clear(b!, 100, 40, { ...a!, w: 100, h: 40 })).toBe(true);
    expect(placeSpeech([{ w: 200, h: 40, ax: 790, ay: 20 }], [], { ...bounds, right: 700 })).toEqual([{ x: 500, y: 4 }]);
  });
});
