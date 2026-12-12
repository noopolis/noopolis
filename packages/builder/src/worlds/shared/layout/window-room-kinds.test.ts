import { describe, expect, it } from "vitest";
import { facadeRand, ROOM_SHARE, STAIR, WindowRoomKind, windowRoomKind } from "./window-room-kinds.ts";

const HOUSE = 1, SHOP = 2, BLOCK = 3;

describe("windowRoomKind", () => {
  it("is the same for the same window every time", () => {
    for (let seed = 0; seed < 64; seed++) for (let col = 0; col < 4; col++) for (let k = 0; k < 4; k++)
      expect(windowRoomKind(seed, col, k, HOUSE)).toBe(windowRoomKind(seed, col, k, HOUSE));
  });

  it("puts shops and offices on the ground floor of shops and blocks, never a home's", () => {
    const work: number[] = [WindowRoomKind.office, WindowRoomKind.shop];
    let shops = 0, total = 0;
    for (let seed = 0; seed < 512; seed++) for (let col = 0; col < 3; col++) {
      for (const style of [SHOP, BLOCK]) {
        const kind = windowRoomKind(seed, col, 0, style);
        expect(work).toContain(kind);
        shops += kind === WindowRoomKind.shop ? 1 : 0;
        total++;
      }
      expect(work).not.toContain(windowRoomKind(seed, col, 0, HOUSE));
      expect(work).not.toContain(windowRoomKind(seed, col, 2, SHOP));
    }
    expect(shops / total).toBeGreaterThan(ROOM_SHARE.shop - 0.05);
    expect(shops / total).toBeLessThan(ROOM_SHARE.shop + 0.05);
  });

  it("runs a stairwell up one column of a house, the same on every upper floor", () => {
    let stairs = 0;
    for (let seed = 0; seed < 512; seed++) {
      const columns = [0, 1, 2, 3].filter((col) => windowRoomKind(seed, col, 1, HOUSE) === WindowRoomKind.stair);
      expect(columns.length).toBeLessThanOrEqual(1);
      for (const col of columns) {
        expect(col).toBeLessThan(STAIR.columns);
        for (let k = 2; k < 6; k++) expect(windowRoomKind(seed, col, k, HOUSE)).toBe(WindowRoomKind.stair);
        expect(windowRoomKind(seed, col, 0, HOUSE)).not.toBe(WindowRoomKind.stair);
      }
      stairs += columns.length;
    }
    expect(stairs / 512).toBeGreaterThan(STAIR.share - 0.08);
    expect(stairs / 512).toBeLessThan(STAIR.share + 0.08);
  });

  it("mixes living rooms, kitchens and bedrooms in their shares", () => {
    const count = [0, 0, 0, 0, 0];
    for (let seed = 0; seed < 512; seed++) for (let col = 2; col < 6; col++) for (let k = 1; k < 5; k++) count[windowRoomKind(seed, col, k, HOUSE)]!++;
    const total = count.reduce((a, b) => a + b, 0);
    expect(count[WindowRoomKind.living]! / total).toBeCloseTo(ROOM_SHARE.living, 1);
    expect(count[WindowRoomKind.kitchen]! / total).toBeCloseTo(ROOM_SHARE.kitchen - ROOM_SHARE.living, 1);
    expect(count[WindowRoomKind.bedroom]! / total).toBeCloseTo(1 - ROOM_SHARE.kitchen, 1);
  });

  it("hashes like the shader: spread over 0 to 1", () => {
    const values = Array.from({ length: 4000 }, (_, i) => facadeRand(i % 512, i >> 9, 7));
    expect(Math.min(...values)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...values)).toBeLessThanOrEqual(1);
    expect(values.reduce((a, b) => a + b, 0) / values.length).toBeCloseTo(0.5, 1);
  });
});
