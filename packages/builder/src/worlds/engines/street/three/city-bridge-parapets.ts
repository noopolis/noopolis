// The low walls along bridge decks: along both edges of every mapped bridge way, and around the outline of every mapped
// bridge area (a wide deck, a square built over the water) where it stands over the water. A wall stops where another
// deck runs on beyond it, so none stands in the middle of a deck.
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import type { CityMap, MapCover, MapWay } from "../layout/city-map-data.ts";
import { WAY_BRIDGE, WAY_TUNNEL } from "../layout/city-map-format.ts";
import { BRIDGE_Y } from "../layout/city-map-levels.ts";
import { bridgeOffset, subdivideLine } from "../layout/city-map-terrain.ts";
import { rgb, wallLight, type BackdropSink, type Rgb } from "./city-backdrop-sink.ts";
import { backdropWayWidth, ribbonEdges } from "./city-backdrop-lines.ts";
import { insideRings, onBridgeDeck, overWater } from "./city-bridge-decks.ts";
import { cityPalette } from "./city-palettes.ts";

const PARAPET = rgb("#3a3230"), FLORENCE_PARAPET = rgb("#8c7d6b"), PARIS_PARAPET = rgb("#8f877b"), PARAPET_HEIGHT = 0.35, PARAPET_THICK = 0.12;
// How far past a parapet another deck may run on for the parapet to stop: a deck touching it, or one mapped a narrow
// gap away (a footpath beside a road bridge), whose own parapet stands on the far side.
const PARAPET_CLEAR = [0.15, 0.35, 0.6];
// How far outside a wall the water must lie for it to stand there (a bridge area's outline, a bridge's heads).
const RIM_PROBE = 0.4;
// How many unit pieces a bridge's walls run on ashore past the last water beside them.
const HEAD_REACH = 1;

const parapetColor = (city: string): Rgb => {
  const pal = cityPalette(city);
  return city === "florence" ? FLORENCE_PARAPET : city === "paris" ? PARIS_PARAPET : pal.customWallRoof || city === "tokyo" ? pal.parapet : PARAPET;
};

/** The parapets of every bridge among the ways and, given the map, around the bridge areas among `areas`. */
export function drawParapets(sink: BackdropSink, ways: readonly MapWay[], city = "amsterdam", map?: CityMap, areas: readonly MapCover[] = []): void {
  const color = parapetColor(city);
  for (const way of ways) {
    if (!(way.flags & WAY_BRIDGE) || way.flags & WAY_TUNNEL || way.points.length < 2) continue;
    const half = backdropWayWidth(way.kind) / 2, pts = map ? subdivideLine(way.points, 1) : way.points;
    const start = pts[0]!, end = pts.at(-1)!, nSeg = Math.max(1, pts.length - 1), terrain = !!map?.hasTerrain;
    const base = (i: number): number => BRIDGE_Y + (terrain && map ? 0.1 + bridgeOffset(start, end, i / nSeg, map.groundOffset, 0.55) : 0);
    for (const side of [1, -1]) {
      const offset = side * (half - PARAPET_THICK / 2);
      const mid = (line: readonly Point2[], i: number): Point2 => [(line[i]![0] + line[i + 1]![0]) / 2, (line[i]![1] + line[i + 1]![1]) / 2];
      const beyond = PARAPET_CLEAR.map((clear) => ribbonEdges(pts, 0, offset + side * clear)[0]);
      // A bridge over water ends its walls where its heads come ashore; one over land (a flyover) keeps them whole.
      const [outside] = ribbonEdges(pts, 0, offset + side * RIM_PROBE), wet: number[] = [];
      if (map) for (let i = 0; i + 1 < outside.length; i++) if (overWater(map, ...mid(outside, i))) wet.push(i);
      const first = wet.length ? wet[0]! - HEAD_REACH : 0, last = wet.length ? wet.at(-1)! + HEAD_REACH : Infinity;
      const keep = (i: number): boolean => !map || (i >= first && i <= last && !beyond.some((line) => onBridgeDeck(map, ...mid(line, i))));
      wall(sink, pts, offset, color, base, keep);
    }
  }
  if (map) for (const area of areas) if (area.kind === "bridge") for (const ring of area.rings) rim(sink, map, area, ring, color);
}

// A bridge area's wall along one ring of its outline, just inside it, where the water lies outside and no other deck.
function rim(sink: BackdropSink, map: CityMap, area: MapCover, ring: readonly Point2[], color: Rgb): void {
  if (ring.length < 3) return;
  const pts = subdivideLine([...ring, ring[0]!], 1), pieces = pts.length - 1;
  // The side the area lies on: the left of the ring's way round, or its right.
  let leftInside = 0;
  const middle = (i: number): Point2 => [(pts[i]![0] + pts[i + 1]![0]) / 2, (pts[i]![1] + pts[i + 1]![1]) / 2];
  const leftOf = (i: number): Point2 => {
    const dx = pts[i + 1]![0] - pts[i]![0], dz = pts[i + 1]![1] - pts[i]![1], l = Math.hypot(dx, dz) || 1;
    return [-dz / l, dx / l];
  };
  for (let i = 0; i < pieces; i++) {
    const m = middle(i), n = leftOf(i);
    leftInside += insideRings(area.rings, m[0] + n[0] * 0.2, m[1] + n[1] * 0.2) ? 1 : -1;
  }
  const out = leftInside >= 0 ? -1 : 1;
  const keep = (i: number): boolean => {
    const m = middle(i), n = leftOf(i), at = (d: number): Point2 => [m[0] + n[0] * out * d, m[1] + n[1] * out * d];
    return overWater(map, ...at(RIM_PROBE)) && !PARAPET_CLEAR.some((clear) => onBridgeDeck(map, ...at(clear)));
  };
  const base = (i: number): number => BRIDGE_Y + (map.hasTerrain ? 0.1 + map.groundOffset(pts[i]![0], pts[i]![1]) : 0);
  wall(sink, pts, -out * PARAPET_THICK / 2, color, base, keep);
}

// A low wall along a line, shifted `offset` to its left: two faces and a cap on each piece `keep` keeps.
function wall(sink: BackdropSink, pts: readonly Point2[], offset: number, color: Rgb, base: (i: number) => number, keep: (i: number) => boolean): void {
  const [left, right] = ribbonEdges(pts, PARAPET_THICK / 2, offset);
  for (let i = 0; i + 1 < left.length; i++) {
    if (!keep(i)) continue;
    const ya = base(i), yb = base(i + 1);
    for (const [a, b] of [[left[i]!, left[i + 1]!], [right[i]!, right[i + 1]!]] as const) {
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
      sink.quad([a[0], ya, a[1]], [b[0], yb, b[1]], [b[0], yb + PARAPET_HEIGHT, b[1]], [a[0], ya + PARAPET_HEIGHT, a[1]], color,
        wallLight(Math.abs(dz) / length, Math.abs(dx) / length));
    }
    const a = left[i]!, b = left[i + 1]!, c = right[i + 1]!, d = right[i]!;
    sink.quad([a[0], ya + PARAPET_HEIGHT, a[1]], [b[0], yb + PARAPET_HEIGHT, b[1]], [c[0], yb + PARAPET_HEIGHT, c[1]], [d[0], ya + PARAPET_HEIGHT, d[1]], color);
  }
}
