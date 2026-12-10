import { describe, expect, it } from "vitest";
import { placeSpeech } from "./city-speech-place.ts";

const bounds = { w: 800, h: 600 };
const none = { hard: [], soft: [] };

describe("speech bubble placement", () => {
  it("sits a bubble centred just above its speaker", () => {
    expect(placeSpeech([{ w: 100, h: 40, ax: 400, ay: 300 }], none, bounds)).toEqual([{ x: 350, y: 260 }]);
  });

  it("stacks bubbles over one spot without overlap, the first placed nearest the head", () => {
    const [newest, older] = placeSpeech([{ w: 100, h: 40, ax: 400, ay: 300 }, { w: 100, h: 40, ax: 405, ay: 300 }], none, bounds);
    expect(newest).toEqual({ x: 350, y: 260 });
    expect(older!.y + 40).toBeLessThanOrEqual(newest!.y - 3);
  });

  it("keeps clear of faces, and of labels while there is room", () => {
    const face = { x: 380, y: 250, w: 40, h: 20 };
    const [moved] = placeSpeech([{ w: 100, h: 40, ax: 400, ay: 300 }], { hard: [face], soft: [] }, bounds);
    expect(moved!.y + 40 <= face.y - 3 || moved!.x >= face.x + face.w + 3 || moved!.x + 100 <= face.x - 3).toBe(true);
    // A label covering every spot within reach gives way: the line is what the viewer came to read.
    const wall = { x: 0, y: 0, w: 800, h: 600 };
    expect(placeSpeech([{ w: 100, h: 40, ax: 400, ay: 300 }], { hard: [], soft: [wall] }, bounds)).toEqual([{ x: 350, y: 260 }]);
  });

  it("stays on screen and left of a card on the right", () => {
    const [at] = placeSpeech([{ w: 200, h: 40, ax: 790, ay: 20 }], none, { ...bounds, right: 700 });
    expect(at).toEqual({ x: 500, y: 4 });
  });
});
