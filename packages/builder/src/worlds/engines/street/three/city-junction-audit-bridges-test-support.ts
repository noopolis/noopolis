// Bridges and tram tracks for the junction audit: bridge parapets standing inside a deck (deck on both sides, where
// side-by-side bridge ways meet or a bridge crosses a mapped bridge area's wide deck), bridge areas' outlines over the
// water left without a wall, and lane lines painted along a tram track's bed.
import { ringsHold, type Point2 } from "../../../shared/layout/index.ts";
import { onWater } from "../layout/city-bridge-arches.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { WAY_BRIDGE, WAY_TUNNEL } from "../layout/city-map-format.ts";
import { projectOnSegment } from "../layout/city-map-plane.ts";
import { drawnRailPoints, isTramTrack } from "../layout/city-rail-drawn.ts";
import { BackdropSink } from "./city-backdrop-sink.ts";
import { backdropWayWidth } from "./city-backdrop-lines.ts";
import { drawParapets } from "./city-bridge-parapets.ts";
import { TRAM_BED_HALF } from "../layout/city-map-way-width.ts";
import { onBridgeArea } from "../layout/city-bridge-decks.ts";

const CELL = 8;

// Segments filed by cell, with a reach each, for "within reach of any" queries.
class Reach {
  private readonly cells = new Map<string, [Point2, Point2, number][]>();
  add(a: Point2, b: Point2, reach: number): void {
    for (let i = Math.floor((Math.min(a[0], b[0]) - reach) / CELL); i <= Math.floor((Math.max(a[0], b[0]) + reach) / CELL); i++)
      for (let j = Math.floor((Math.min(a[1], b[1]) - reach) / CELL); j <= Math.floor((Math.max(a[1], b[1]) + reach) / CELL); j++) {
        const list = this.cells.get(`${i},${j}`) ?? [];
        list.push([a, b, reach]);
        this.cells.set(`${i},${j}`, list);
      }
  }
  covers(p: Point2): boolean {
    return (this.cells.get(`${Math.floor(p[0] / CELL)},${Math.floor(p[1] / CELL)}`) ?? []).some(([a, b, reach]) => projectOnSegment(p, a, b).distance < reach);
  }
}

/** Parapet lengths (a point a unit) with a bridge deck on both sides, bridge areas' outlines over the water with no wall
 *  along them (a point a unit), and lane lines (thin paint quads) along a tram track's bed. */
export function bridgeAndTrackCounts(map: CityMap, markings: readonly Point2[][]): { parapetsInDecks: Point2[]; bridgeRimsOpen: Point2[]; linesOnTracks: Point2[] } {
  const decks = new Reach(), beds = new Reach(), walls = new Reach();
  for (const way of map.ways) {
    if (!(way.flags & WAY_BRIDGE) || way.flags & WAY_TUNNEL) continue;
    for (let i = 0; i + 1 < way.points.length; i++) decks.add(way.points[i]!, way.points[i + 1]!, backdropWayWidth(way.kind) / 2);
  }
  for (const rail of map.rails) {
    if (!isTramTrack(rail)) continue;
    const line = drawnRailPoints(map.rails, rail);
    for (let i = 0; i + 1 < line.length; i++) beds.add(line[i]!, line[i + 1]!, TRAM_BED_HALF);
  }
  const sink = new BackdropSink(1 << 16), parapetsInDecks: Point2[] = [], seen = new Set<string>();
  drawParapets(sink, map.ways, map.city, map, map.cover);
  const data = sink.result();
  for (let o = 0; o + 35 < data.length; o += 36) {
    // Only upright faces: the second triangle's third corner stands over the first corner.
    const a: Point2 = [data[o]!, data[o + 2]!], b: Point2 = [data[o + 6]!, data[o + 8]!];
    if (Math.abs(data[o + 1]! - data[o + 7]!) > 1e-4 || Math.hypot(data[o + 12]! - b[0], data[o + 14]! - b[1]) > 1e-4) continue;
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]);
    if (length < 1e-3) continue;
    walls.add(a, b, 1);
    // Sampled every unit along the face, so the count is a length whichever way the parapet is cut.
    const n: Point2 = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length], samples = Math.max(1, Math.round(length));
    for (let k = 0; k < samples; k++) {
      const t = (k + 0.5) / samples, m: Point2 = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const key = `${Math.round(m[0] * 2)},${Math.round(m[1] * 2)}`;
      if (seen.has(key)) continue;
      const onDeck = (p: Point2): boolean => decks.covers(p) || onBridgeArea(map, p[0], p[1]);
      if (onDeck([m[0] + n[0] * 0.3, m[1] + n[1] * 0.3]) && onDeck([m[0] - n[0] * 0.3, m[1] - n[1] * 0.3])) {
        seen.add(key);
        parapetsInDecks.push(m);
      }
    }
  }
  const bridgeRimsOpen: Point2[] = [];
  for (const area of map.cover) {
    if (area.kind !== "bridge") continue;
    for (const ring of area.rings)
      ring.forEach((a, i) => {
        const b = ring[(i + 1) % ring.length]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]);
        for (let t = 0.5; t < length; t++) {
          const p: Point2 = [a[0] + ((b[0] - a[0]) * t) / length, a[1] + ((b[1] - a[1]) * t) / length];
          // Open water a step out from the outline, on whichever side the area is not (not another deck).
          const n: Point2 = [-(b[1] - a[1]) / length * 0.6, (b[0] - a[0]) / length * 0.6];
          const out: Point2 = ringsHold(area.rings, p[0] + n[0], p[1] + n[1]) ? [p[0] - n[0], p[1] - n[1]] : [p[0] + n[0], p[1] + n[1]];
          if (onWater(map, out[0], out[1]) && !decks.covers(out) && !onBridgeArea(map, out[0], out[1]) && !walls.covers(p)) bridgeRimsOpen.push(p);
        }
      });
  }
  // A lane line is long and thin; crossings' stripes are broad.
  const linesOnTracks = markings.filter((q) => Math.min(Math.hypot(q[1]![0] - q[0]![0], q[1]![1] - q[0]![1]), Math.hypot(q[3]![0] - q[0]![0], q[3]![1] - q[0]![1])) < 0.2)
    .map((q): Point2 => [(q[0]![0] + q[2]![0]) / 2, (q[0]![1] + q[2]![1]) / 2]).filter((c) => beds.covers(c));
  return { parapetsInDecks, bridgeRimsOpen, linesOnTracks };
}
