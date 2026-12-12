import assert from "node:assert/strict";
import { afterEach, test, vi } from "vitest";
import { hotspotBoxes } from "./traffic-hotspot-boxes.ts";

// A box that counts how often its layout is read.
function box(left: number, top: number, width: number, height: number, reads: { count: number }) {
  return {
    hidden: false,
    get offsetWidth() { reads.count++; return width; },
    get offsetHeight() { reads.count++; return height; },
    getBoundingClientRect() { reads.count++; return { left, top, right: left + width, bottom: top + height, width, height }; },
  };
}

afterEach(() => { vi.unstubAllGlobals(); });

test("the badges and obstacles are read once the page is laid out, never when asked", () => {
  let laidOut = (): void => {};
  vi.stubGlobal("ResizeObserver", class {
    constructor(callback: () => void) { laidOut = callback; }
    observe(): void {}
    disconnect(): void {}
  });
  const reads = { count: 0 };
  const space = box(10, 20, 800, 600, reads);
  const banner = box(310, 30, 200, 40, reads);
  const badge = box(0, 0, 160, 36, reads);
  const boxes = hotspotBoxes(space as unknown as HTMLElement, [banner as unknown as HTMLElement],
    [badge as unknown as HTMLElement], new AbortController().signal);

  assert.equal(boxes.size(0), undefined);
  assert.deepEqual(boxes.obstacles(), []);
  laidOut();
  const afterLayout = reads.count;
  assert.deepEqual(boxes.size(0), { width: 160, height: 36 });
  assert.deepEqual(boxes.obstacles(), [{ left: 300, top: 10, right: 500, bottom: 50 }]);
  assert.equal(reads.count, afterLayout, "asking for the boxes reads no layout");
});
