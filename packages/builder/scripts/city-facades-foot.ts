// Finds a restored front whose picture shows the street below the house. Pavement, kerb and road run even from side to
// side, while the foot of a house is broken by its doors, steps, plinths and shop windows.
// Run over a folder of restored pictures: node city-facades-foot.ts <folder> <meta.json>, which names the fronts to look at.
import { readFileSync } from "node:fs";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { PNG } from "pngjs";

/** Even ground from here up is street or a wall without openings: a door over it would hang more than a step above the quay. */
export const STREET_FROM = 0.45;
// Rows of 6 cm, cut into 16 pieces; a piece differs from the row's middle colour by more than this (0 to 255).
const ROW_M = 0.06, PIECES = 16, APART = 26, UP_TO = 2.4;
// The restoration may leave a smear or a line at the very foot, and one uneven row (a kerb line) inside the street.
const NOISE_ROWS = 4, KERB = 2;

const middle = (values: number[]): number => values.sort((a, b) => a - b)[values.length >> 1]!;

/** How many metres of the lowest part of a picture, between columns `x0` and `x1` and up from row `foot`, are even from side to side. */
export function evenFootM(rgba: Uint8Array, w: number, foot: number, pxPerM: number, x0 = 0, x1 = w): number {
  const rowPx = Math.max(1, Math.floor(pxPerM * ROW_M)), left = x0 + (x1 - x0) * 0.04, piecePx = (x1 - x0) * 0.92 / PIECES;
  const uneven: number[] = [];
  for (let row = 0; row < UP_TO / ROW_M && foot - (row + 1) * rowPx >= 0; row++) {
    const pieces = Array.from({ length: PIECES }, (_, k) => [0, 1, 2].map((c) => {
      const values: number[] = [];
      for (let y = foot - (row + 1) * rowPx; y < foot - row * rowPx; y++)
        for (let x = Math.floor(left + k * piecePx); x < Math.floor(left + (k + 1) * piecePx); x++) values.push(rgba[(y * w + x) * 4 + c]!);
      return middle(values);
    }));
    const row3 = [0, 1, 2].map((c) => middle(pieces.map((piece) => piece[c]!)));
    uneven.push(pieces.filter((piece) => piece.some((v, c) => Math.abs(v - row3[c]!) > APART)).length);
  }
  const from = (start: number): number => {
    let end = start;
    while (end < uneven.length && (uneven[end]! <= 1 || (uneven[end]! <= KERB && (uneven[end + 1] ?? PIECES) <= 1))) end++;
    return end - start;
  };
  return Math.max(...Array.from({ length: NOISE_ROWS + 1 }, (_, start) => from(start))) * ROW_M;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [folder, metaFile] = process.argv.slice(2) as [string, string];
  const metas = JSON.parse(readFileSync(metaFile, "utf8")) as { id: string; maxHM: number }[];
  for (const { id, maxHM } of metas) {
    const png = PNG.sync.read(readFileSync(path.join(folder, `${id}.png`))), even = evenFootM(png.data, png.width, png.height, png.height / maxHM);
    if (even >= STREET_FROM) console.log(`${id}: look at the foot, ${even.toFixed(2)} m run even from side to side`);
  }
}
