// The trees and bushes of one street tile's yards as two short strings (city-map-street.ts, `y`): a place in steps of a
// tenth of a unit (a bush: a fifth) and a size, in digits of base 91 that JSON writes as they are.
import { CITY_UNIT } from "./city-map-format.ts";
import type { YardPlantCodes } from "./city-map-street.ts";
import type { YardShrub, YardTree } from "./city-map-yards.ts";
import { TREE_KINDS, type TreeKind } from "./city-tree-species.ts";

const BASE = 91, STEP = 0.1, BUSH_STEP = 0.2, SIDE = 481;
// Tree heights from 2 m, crown widths from 0.6 of the height in tenths; bush radii from 0.5 m and heights from 0.4 m in steps of 0.2 m.
const HEIGHTS = 27, WIDTHS = 13, RADII = 4, BUSH_DM = 2;

export interface YardPlants { readonly trees: readonly YardTree[]; readonly shrubs: readonly YardShrub[] }

const clamp = (v: number, high: number): number => Math.max(0, Math.min(high, Math.round(v)));
const digits = (value: number, count: number): string => {
  let out = "";
  for (let i = 0, rest = value; i < count; i++, rest = Math.floor(rest / BASE)) {
    const code = 35 + rest % BASE;
    out = String.fromCharCode(code < 92 ? code : code + 1) + out;
  }
  return out;
};
const read = (text: string, from: number, count: number): number => {
  let value = 0;
  for (let i = from; i < from + count; i++) { const code = text.charCodeAt(i); value = value * BASE + code - (code < 92 ? 35 : 36); }
  return value;
};

/** Packs plants whose places are map units; `left` and `near` are the tile's corner. */
export function encodeYardPlants({ trees, shrubs }: YardPlants, left: number, near: number): YardPlantCodes {
  const place = ([x, z]: YardTree["at"], step: number): number => clamp((x - left) / step, SIDE - 1) * SIDE + clamp((z - near) / step, SIDE - 1);
  const dm = (units: number): number => units * CITY_UNIT * 10;
  const pack = (list: readonly (readonly [number, string])[]): string => [...list].sort((a, b) => a[0] - b[0]).map(([at, size]) => digits(at, 3) + size).join("");
  return [
    pack(trees.map((t) => [place(t.at, STEP), digits((TREE_KINDS.indexOf(t.kind) * WIDTHS + clamp(t.widthRatio * 10 - 6, WIDTHS - 1)) * HEIGHTS + clamp(t.heightM - 2, HEIGHTS - 1), 2)])),
    pack(shrubs.map((s) => [place(s.at, BUSH_STEP), digits(clamp((dm(s.height) - 4) / BUSH_DM, 9) * RADII + clamp((dm(s.radius) - 5) / BUSH_DM, RADII - 1), 1)])),
  ];
}

export function decodeYardPlants([trees, shrubs]: YardPlantCodes, left: number, near: number): YardPlants {
  const place = (text: string, i: number, step: number): YardTree["at"] => {
    const value = read(text, i, 3);
    return [left + Math.floor(value / SIDE) * step, near + value % SIDE * step];
  };
  const outTrees: YardTree[] = [], outShrubs: YardShrub[] = [];
  for (let i = 0; i < trees.length; i += 5) {
    const size = read(trees, i + 3, 2), wide = Math.floor(size / HEIGHTS);
    outTrees.push({ at: place(trees, i, STEP), kind: TREE_KINDS[Math.floor(wide / WIDTHS)] as Exclude<TreeKind, "unknown">, heightM: 2 + size % HEIGHTS, widthRatio: (6 + wide % WIDTHS) / 10 });
  }
  for (let i = 0; i < shrubs.length; i += 4) {
    const size = read(shrubs, i + 3, 1), units = 10 * CITY_UNIT;
    outShrubs.push({ at: place(shrubs, i, BUSH_STEP), radius: (5 + size % RADII * BUSH_DM) / units, height: (4 + Math.floor(size / RADII) * BUSH_DM) / units, evergreen: true, color: [0, 0, 0] });
  }
  return { trees: outTrees, shrubs: outShrubs };
}
