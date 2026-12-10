import { test } from "vitest";
import assert from "node:assert/strict";
import { materialRgb } from "./city-solids.ts";
import { markedSlot, packRgb, paletteSlots, slotMarker, unpackRgb } from "./look-palette.ts";

test("every slot marker reads back as its slot under any face light, and plain colours never do", () => {
  for (let slot = 1; slot <= paletteSlots; slot++) for (const light of [.55, .8, 1, 1.12]) {
    const [r = 0, g = 0, b = 0] = materialRgb(slotMarker(slot)).map((c) => c * light);
    assert.equal(markedSlot(r, g, b)?.slot, slot);
    assert.ok(Math.abs((markedSlot(r, g, b)?.light ?? 0) - light) < 1e-9);
  }
  for (const hex of ["#ff00ff", "#000000", "#ff0000", "#3a2a1c", "#ffffff"]) assert.equal(markedSlot(...materialRgb(hex)), undefined, hex);
});

test("a packed colour unpacks to the same colour", () => {
  for (const hex of ["#000000", "#ffffff", "#c8a07a", "#2d6cdf"]) {
    assert.deepEqual(unpackRgb(packRgb(hex)).map((c) => Math.round(c * 255)), materialRgb(hex).map((c) => Math.round(c * 255)));
  }
});
