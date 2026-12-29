// A surveyed roof is a patchwork of single faces, so none of them stands for the whole roof from afar.
import { lowest, type RoofModel, type RoofPiece } from "./city-map-roof-parts.ts";
import type { Point2 } from "./street-path-types.ts";

// A face over less of the footprint than this drops out from afar.
const SHARE = 0.08;

/** A surveyed roof as seen from afar: its large faces, and its small ones flat at the middle height they stand at. */
export function farPatchwork(model: RoofModel, sizes: readonly number[], area: number, outer: readonly Point2[]): RoofModel {
  const large = (_: RoofPiece, i: number): boolean => sizes[i]! >= SHARE * area;
  const small = model.pieces.flatMap((piece, i): [height: number, size: number][] =>
    large(piece, i) ? [] : [[lowest(piece.planes, ...middle(piece.region ?? outer)), sizes[i]!]]).sort((a, b) => a[0] - b[0]);
  const half = small.reduce((sum, [, size]) => sum + size, 0) / 2;
  let under = 0;
  const base = small.find(([, size]) => (under += size) >= half)?.[0];
  return base === undefined ? model : { base: Math.max(base, 0.1), pieces: model.pieces.filter(large) };
}

const middle = (ring: readonly Point2[]): Point2 =>
  [ring.reduce((sum, p) => sum + p[0], 0) / ring.length, ring.reduce((sum, p) => sum + p[1], 0) / ring.length];
