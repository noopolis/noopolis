import { describe, expect, it } from "vitest";
import { cityMap } from "../layout/city-map-data.ts";
import { facadeFloats, FacadeStyle, unpackFacade } from "../../../shared/three/facade-shader.ts";
import { cityBackdrop } from "./city-backdrop.ts";
import { SIGN_CODE } from "./city-backdrop-neon.ts";

const HOUSES = 2;

describe("tokyo-backdrop", () => {
  const map = cityMap("tokyo");
  const backdrop = cityBackdrop(map, new Set());
  while (backdrop.tiles.prepare && !backdrop.tiles.prepare());
  const level = backdrop.tiles.levels[HOUSES]!;
  const columns = Math.ceil(backdrop.tiles.width / level.size);
  const rows = Math.ceil(backdrop.tiles.depth / level.size);

  it("builds valid finite triangles inside each tile culling box across Ginza, Kanda and Marunouchi", () => {
    let tilesBuilt = 0;
    let neonVerts = 0;
    let totalFlatVerts = 0;
    let maxPerTile = 0;

    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const box = level.box(col, row);
        if (!box) continue;
        // Sample every third tile to keep unit test fast while covering all districts.
        if ((row * columns + col) % 3 !== 0) continue;
        const tile = level.build(col, row);
        tilesBuilt++;
        const flats = tile.flats;
        const facades = tile.facades ?? new Float32Array();
        expect(flats.length % 18).toBe(0);
        expect(facades.length % (3 * facadeFloats)).toBe(0);
        const verts = flats.length / 6 + facades.length / facadeFloats;
        totalFlatVerts += flats.length / 6;
        if (verts > maxPerTile) maxPerTile = verts;
        const [l, r, n, f] = box;
        for (let i = 0; i < flats.length; i += 6) {
          const x = flats[i]!, y = flats[i + 1]!, z = flats[i + 2]!;
          if (!(x >= l - 1e-2 && x <= r + 1e-2 && z >= n - 1e-2 && z <= f + 1e-2 && y >= level.floor - 1e-2 && y <= level.ceiling + 1e-2)) {
            throw new Error(`tokyo house tile ${col},${row} flat (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}) outside box`);
          }
        }
        for (let i = 0; i < facades.length; i += facadeFloats) {
          const x = facades[i]!, y = facades[i + 1]!, z = facades[i + 2]!;
          const code = facades[i + 9]!;
          if (code === SIGN_CODE) neonVerts++;
          const unpacked = unpackFacade(code);
          expect(unpacked.style === FacadeStyle.blank || facades[i + 8]! >= facades[i + 7]! - 1e-3).toBe(true);
          if (!(x >= l - 1e-2 && x <= r + 1e-2 && z >= n - 1e-2 && z <= f + 1e-2 && y >= level.floor - 1e-2 && y <= level.ceiling + 1e-2)) {
            throw new Error(`tokyo house tile ${col},${row} facade (${x.toFixed(2)}, ${y.toFixed(2)}, ${z.toFixed(2)}) outside box`);
          }
        }
      }
    }

    expect(tilesBuilt).toBeGreaterThan(20);
    expect(neonVerts).toBeGreaterThan(10000);
    expect(totalFlatVerts).toBeGreaterThan(50000);
    // Keep every house tile well under the per-tile vertex budget.
    expect(maxPerTile).toBeLessThan(180000);
  });

  it("is deterministic across repeated builds of the same tile", () => {
    const col = Math.floor((-78 - backdrop.tiles.left) / level.size);
    const row = Math.floor((448 - backdrop.tiles.near) / level.size);
    const a = level.build(col, row);
    const b = level.build(col, row);
    expect(a.flats.length).toBe(b.flats.length);
    expect(a.facades?.length).toBe(b.facades?.length);
    for (let i = 0; i < a.flats.length; i += 97) expect(a.flats[i]).toBe(b.flats[i]);
  });

  it("gives Marunouchi office towers modern curtain-wall facades instead of 4-pane mullions", () => {
    const col = Math.floor((-120 - backdrop.tiles.left) / level.size);
    const row = Math.floor((40 - backdrop.tiles.near) / level.size);
    const tile = level.build(col, row);
    const facades = tile.facades ?? new Float32Array();
    let curtainVerts = 0, dutchHouseVerts = 0;
    for (let i = 0; i < facades.length; i += facadeFloats) {
      const style = unpackFacade(facades[i + 9]!).style;
      if (style === FacadeStyle.curtain) curtainVerts++;
      else if (style === FacadeStyle.house || style === FacadeStyle.block) dutchHouseVerts++;
    }
    expect(curtainVerts).toBeGreaterThan(200);
    expect(dutchHouseVerts).toBe(0);
  });
});
