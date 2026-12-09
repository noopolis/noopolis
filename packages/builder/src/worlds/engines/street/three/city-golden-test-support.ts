// What the Amsterdam goldens share: digests that stay the same on every machine, and the check each golden runs.
// The goldens (amsterdam-golden-*.test.ts, one file per part so a change to one never collides with another) hold
// digests of Amsterdam on the generic real-city pipeline, taken on main before the pipeline was made generic. A
// change to one is a change to what Amsterdam looks like or how it runs; run with NOOPOLIS_PRINT_GOLDEN=1 to print
// the new values, and only take them with screenshots that show why.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { afterAll, expect } from "vitest";
import type { Backdrop } from "../../../shared/three/city-mesh.ts";

export type Golden = Record<string, string | number>;

// A value as one string: typed arrays by their bytes, maps and sets as lists, functions left out. Values here hold
// no cycles (a scene's graph and sites are digested through their plain parts).
// `digits` hashes plain numbers at that many significant digits: the drawn scene's trigonometry can differ in the
// last bit between the Mac (arm64) and the Linux runner (x64).
export function hash(value: unknown, digits?: number): string {
  const sha = createHash("sha256");
  sha.update(JSON.stringify(value, (_key, v: unknown) => {
    if (ArrayBuffer.isView(v)) {
      sha.update(new Uint8Array(v.buffer, v.byteOffset, v.byteLength));
      return "#" + v.byteLength;
    }
    if (v instanceof Map) return [...v];
    if (v instanceof Set) return [...v];
    if (digits && typeof v === "number") return Number(v.toPrecision(digits));
    return typeof v === "function" ? undefined : v;
  }));
  return sha.digest("hex").slice(0, 16);
}
export const fileHash = (url: URL): string => createHash("sha256").update(readFileSync(url)).digest("hex").slice(0, 16);

// Every tile of every level, built in order.
export function tileDigest(backdrop: Backdrop): { tiles: number; vertices: number; hash: string } {
  const { tiles } = backdrop, parts: unknown[] = [];
  let count = 0, vertices = 0;
  while (tiles.prepare && !tiles.prepare());
  for (const level of tiles.levels)
    for (let row = 0; row < Math.ceil(tiles.depth / level.size); row++)
      for (let column = 0; column < Math.ceil(tiles.width / level.size); column++) {
        const box = level.box(column, row);
        if (!box) continue;
        const tile = level.build(column, row);
        count++;
        vertices += tile.flats.length / 6;
        parts.push(hash([box, tile.flats, tile.facades ?? [], tile.ground ?? [], tile.layers ?? [], [...tile.spans ?? []]]));
      }
  return { tiles: count, vertices, hash: hash(parts) };
}

// The check a golden runs on each measured value; with NOOPOLIS_PRINT_GOLDEN set it prints them all instead.
export function goldenCheck(name: string, golden: Golden): (key: string, value: string | number) => void {
  const measured: Golden = {};
  afterAll(() => {
    if (process.env["NOOPOLIS_PRINT_GOLDEN"]) console.log(name + " golden:\n" + JSON.stringify(measured, null, 2));
  });
  return (key, value) => {
    measured[key] = value;
    if (process.env["NOOPOLIS_PRINT_GOLDEN"]) return;
    expect(value, key).toBe(golden[key]);
  };
}
