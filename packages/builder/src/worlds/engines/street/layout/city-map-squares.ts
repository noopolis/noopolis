// Squares kept off the water: an open square mapped over a river, a canal or a pond (its outline drawn to the far bank,
// a fountain inside it) keeps only its land, so nothing paves the water and no one is placed on it.
import type { MapBox, MapRings } from "./city-map-buildings.ts";
import { clipPolygonPieces, orientRing, signedArea, subtractPolygon } from "./city-map-clip.ts";
import { pointInRing, ringCentre } from "./city-map-plane.ts";
import type { Point2 } from "./street-path-types.ts";

// Pieces smaller than this (square units) are slivers along a bank, left out.
const MIN_PIECE = 0.5;
// How far a traced cut's land may miss its sums (square units): the crossing points are nudged a ten-millionth apart.
const TRACE_SLACK = 0.01;

const boxOverlaps = (a: MapBox, b: MapBox): boolean => a[0] <= b[1] && a[1] >= b[0] && a[2] <= b[3] && a[3] >= b[2];
const ringBox = (ring: readonly Point2[]): MapBox => [Math.min(...ring.map((p) => p[0])), Math.max(...ring.map((p) => p[0])),
  Math.min(...ring.map((p) => p[1])), Math.max(...ring.map((p) => p[1]))];

/** A square's rings less every water area's (an island in the water stays land): the pieces left, each an outline
 *  and its holes. */
export function ringsOffWater(rings: MapRings, water: readonly { rings: MapRings; box: MapBox }[]): MapRings[] {
  const outer = rings[0];
  if (!outer || outer.length < 3) return [rings];
  const reach = ringBox(outer), near = water.filter(({ box }) => boxOverlaps(box, reach));
  if (!near.length) return [rings];
  let pieces: { outer: Point2[]; holes: Point2[][] }[] = [{ outer: orientRing(outer, true), holes: rings.slice(1).map((hole) => orientRing(hole, true)) }];
  for (const { rings: [bank, ...islands] } of near) {
    if (!bank || bank.length < 3) continue;
    const cut = orientRing(bank, true), cutBox = ringBox(cut);
    // An island in the water stays land, where the square reaches it (found once for every piece the water cuts).
    const isles = islands.filter((island) => island.length >= 3 && pointInRing(ringCentre(island), cut))
      .map((island) => ({ ring: orientRing(island, true), box: ringBox(island) }));
    pieces = pieces.flatMap((piece) => {
      const pieceBox = ringBox(piece.outer);
      if (!boxOverlaps(pieceBox, cutBox)) return [piece];
      const { pieces: left, hole } = subtractPolygon(piece.outer, cut);
      const land = isles.flatMap(({ ring, box }) => boxOverlaps(box, pieceBox) ? clipPolygonPieces(ring, piece.outer) : []);
      // A pond the square already leaves open (a fountain's basin) is not cut again.
      const holes = hole && !piece.holes.some((h) => pointInRing(ringCentre(hole), h)) ? [...piece.holes, hole] : piece.holes;
      const kept = [...left, ...land], area = Math.abs(signedArea(piece.outer)), after = kept.reduce((sum, ring) => sum + Math.abs(signedArea(ring)), 0);
      // An outline the crossings cannot be traced along (one that crosses itself, or runs exactly along the water's edge
      // where the city's map was cut) keeps its square whole rather than gain land or lose more than the water holds.
      if (after > area + TRACE_SLACK || area - after > Math.abs(signedArea(cut)) + TRACE_SLACK) return [piece];
      return kept.map((ring) => ({ outer: ring, holes: holes.filter((h) => pointInRing(ringCentre(h), ring)) }));
    });
  }
  return pieces.filter(({ outer }) => Math.abs(signedArea(outer)) >= MIN_PIECE)
    .map(({ outer, holes }): MapRings => [outer, ...holes.map((hole) => orientRing(hole, false))]);
}
