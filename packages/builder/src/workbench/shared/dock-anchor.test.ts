import assert from "node:assert/strict";
import { describe, test } from "vitest";
import { computeDockAnchor } from "./dock-anchor.ts";

describe("computeDockAnchor", () => {
  test("docks downward flush under a top-left desktop trigger", () => {
    const pos = computeDockAnchor({
      trigger: { left: 76, right: 420, top: 68, bottom: 112, width: 344, height: 44 },
      viewport: { width: 1440, height: 900 },
      panelWidth: 344,
      direction: "down",
      align: "start",
      maxBottom: 820,
    });
    assert.equal(pos.left, 76);
    assert.equal(pos.top, 112);
    assert.equal(pos.width, 344);
    assert.equal(pos.maxHeight, 708);
    assert.equal(pos.bottom, undefined);
  });

  test("docks downward aligned to right edge and clamps within desktop margin", () => {
    const pos = computeDockAnchor({
      trigger: { left: 1380, right: 1424, top: 10, bottom: 56, width: 44, height: 46 },
      viewport: { width: 1440, height: 900 },
      panelWidth: 320,
      direction: "down",
      align: "end",
    });
    assert.equal(pos.left, 1104);
    assert.equal(pos.top, 56);
    assert.equal(pos.left + pos.width, 1424);
  });

  test("docks upward from a bottom playback bar control without exceeding top header", () => {
    const pos = computeDockAnchor({
      trigger: { left: 960, right: 1030, top: 828, bottom: 884, width: 70, height: 56 },
      viewport: { width: 1440, height: 900 },
      panelWidth: 120,
      direction: "up",
      align: "center",
      gap: 8,
      minTop: 72,
    });
    assert.equal(pos.left, 935);
    assert.equal(pos.bottom, 80);
    assert.equal(pos.maxHeight, 748);
    assert.equal(pos.top, undefined);
  });

  test("centers and shrinks panel cleanly inside phone viewport", () => {
    const pos = computeDockAnchor({
      trigger: { left: 12, right: 180, top: 56, bottom: 100, width: 168, height: 44 },
      viewport: { width: 390, height: 844 },
      panelWidth: 424,
      direction: "down",
      maxBottom: 720,
    });
    assert.equal(pos.width, 370);
    assert.equal(pos.left, 10);
    assert.equal(pos.top, 100);
    assert.equal(pos.maxHeight, 620);
  });
});
