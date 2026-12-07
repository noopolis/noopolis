import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { layoutHotspotBadges, type HotspotRect } from "./street-traffic-chrome.ts";

function toRect(left: number, top: number, width: number, height: number): HotspotRect {
  return { left: left - width * 0.5, top: top - height, right: left + width * 0.5, bottom: top };
}

function overlaps(a: HotspotRect, b: HotspotRect): boolean {
  return !(a.right <= b.left || b.right <= a.left || a.bottom <= b.top || b.bottom <= a.top);
}

describe("layoutHotspotBadges", () => {
  test("separates nearby hotspot badges so none overlap each other or obstacles", () => {
    const inputs = [
      { x: 640, y: 310, width: 210, height: 36 },
      { x: 700, y: 315, width: 210, height: 36 },
      { x: 660, y: 325, width: 210, height: 36 },
    ];
    const obstacles: HotspotRect[] = [
      { left: 450, top: 12, right: 990, bottom: 56 },
      { left: 1180, top: 220, right: 1420, bottom: 420 },
    ];
    const placements = layoutHotspotBadges(inputs, { width: 1440, height: 900 }, obstacles);
    const rects = placements
      .map((p, i) => (p.visible ? toRect(p.left, p.top, inputs[i]!.width, inputs[i]!.height) : null))
      .filter((r): r is HotspotRect => r !== null);
    assert.equal(rects.length, 3, "all three badges fit without overlap on desktop viewport");
    for (let i = 0; i < rects.length; i++) {
      for (let j = i + 1; j < rects.length; j++) {
        assert.equal(overlaps(rects[i]!, rects[j]!), false, `badges ${i} and ${j} must not overlap`);
      }
      for (const obs of obstacles) {
        assert.equal(overlaps(rects[i]!, obs), false, `badge ${i} must not overlap obstacle`);
      }
    }
  });
});
