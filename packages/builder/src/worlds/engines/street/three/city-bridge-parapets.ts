// The low walls along bridge decks: along both edges of every mapped bridge way, and around the outline of every mapped
// bridge area (a wide deck, a square built over the water) where it stands over the water. A wall stops where another
// deck runs on beyond it, so none stands in the middle of a deck.
import { ringsHold, type Point2 } from "../../../shared/layout/index.ts";
import { onWater } from "../layout/city-bridge-arches.ts";
import type { CityMap, MapCover, MapWay } from "../layout/city-map-data.ts";
import { WAY_BRIDGE, WAY_TUNNEL } from "../layout/city-map-format.ts";
import { BRIDGE_Y } from "../layout/city-map-levels.ts";
import { bridgeOffset, subdivideLine } from "../layout/city-map-terrain.ts";
import { rgb, wallLight, type BackdropSink, type Rgb } from "./city-backdrop-sink.ts";
import { deckWidth } from "../layout/city-map-way-width.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { onBridgeDeck } from "../layout/city-bridge-decks.ts";
import { cityPalette } from "./city-palettes.ts";
import { railSpan } from "./street-kit.ts";

const PARAPET = rgb("#3a3230"), FLORENCE_PARAPET = rgb("#8c7d6b"), PARIS_PARAPET = rgb("#8f877b"), PARAPET_HEIGHT = 0.35, PARAPET_THICK = 0.12;
// How far past a parapet another deck may run on for the parapet to stop: a deck touching it, or one mapped a narrow
// gap away (a footpath beside a road bridge), whose own parapet stands on the far side.
const PARAPET_CLEAR = [0.15, 0.35, 0.6];
// How far outside a wall the water must lie for it to stand there (a bridge area's outline, a bridge's heads).
const RIM_PROBE = 0.4, RIM_REACH = 0.6;
// How many unit pieces a bridge's walls run on ashore past the water beside them.
const HEAD_REACH = 0;

const parapetColor = (city: string): Rgb => {
  const pal = cityPalette(city);
  return city === "florence" ? FLORENCE_PARAPET : city === "paris" ? PARIS_PARAPET : pal.customWallRoof || city === "tokyo" ? pal.parapet : PARAPET;
};

/** The parapets of every bridge among the ways and, given the map, around the bridge areas among `areas`. */
export function drawParapets(sink: BackdropSink, ways: readonly MapWay[], city = "amsterdam", map?: CityMap, areas: readonly MapCover[] = []): void {
  const color = parapetColor(city);
  for (const way of ways) {
    if (!(way.flags & WAY_BRIDGE) || way.flags & WAY_TUNNEL || way.points.length < 2) continue;
    const half = deckWidth(way) / 2, pts = map ? subdivideLine(way.points, 1) : way.points;
    const start = pts[0]!, end = pts.at(-1)!, nSeg = Math.max(1, pts.length - 1), terrain = !!map?.hasTerrain;
    const base = (i: number): number => BRIDGE_Y + (terrain && map ? 0.1 + bridgeOffset(start, end, i / nSeg, map.groundOffset, 0.55) : 0);
    const mid = (line: readonly Point2[], i: number): Point2 => [(line[i]![0] + line[i + 1]![0]) / 2, (line[i]![1] + line[i + 1]![1]) / 2];
    // A bridge over water keeps each wall only where the water lies past it, so its heads end where they come ashore and
    // none stands on land beside its deck; one over land (a flyover) keeps them whole.
    const sides = [1, -1].map((side) => {
      const offset = side * (half - PARAPET_THICK / 2), [outside] = ribbonEdges(pts, 0, offset + side * RIM_PROBE);
      return { side, offset, wet: map ? outside.slice(1).map((_, i) => onWater(map, ...mid(outside, i))) : [] };
    });
    const dry = !map || !(sides.some(({ wet }) => wet.includes(true)) || pts.slice(1).some((_, i) => onWater(map, ...mid(pts, i))));
    for (const { side, offset, wet } of sides) {
      const beyond = PARAPET_CLEAR.map((clear) => ribbonEdges(pts, 0, offset + side * clear)[0]);
      const nearWet = (i: number): boolean => wet.slice(Math.max(0, i - HEAD_REACH), i + HEAD_REACH + 1).includes(true);
      const keep = (i: number): boolean => !map || ((dry || nearWet(i)) && !beyond.some((line) => onBridgeDeck(map, ...mid(line, i))));
      wall(sink, pts, offset, color, base, keep, map);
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
    leftInside += ringsHold(area.rings, m[0] + n[0] * 0.2, m[1] + n[1] * 0.2) ? 1 : -1;
  }
  const out = leftInside >= 0 ? -1 : 1;
  const keep = (i: number): boolean => {
    const m = middle(i), n = leftOf(i), at = (d: number): Point2 => [m[0] + n[0] * out * d, m[1] + n[1] * out * d];
    return (onWater(map, ...at(RIM_PROBE)) || onWater(map, ...at(RIM_REACH))) && !PARAPET_CLEAR.some((clear) => onBridgeDeck(map, ...at(clear)));
  };
  const base = (i: number): number => BRIDGE_Y + (map.hasTerrain ? 0.1 + map.groundOffset(pts[i]![0], pts[i]![1]) : 0);
  wall(sink, pts, -out * PARAPET_THICK / 2, color, base, keep, map);
}

function interior(map: CityMap, a: Point2, b: Point2): boolean {
  const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, dx = b[0] - a[0], dz = b[1] - a[1];
  const scale = .3 / (Math.hypot(dx, dz) || 1);
  return onBridgeDeck(map, x + dz * scale, z - dx * scale) && onBridgeDeck(map, x - dz * scale, z + dx * scale);
}

// A low wall along a line, shifted `offset` to its left: two faces and a cap on each piece `keep` keeps.
function wall(sink: BackdropSink, pts: readonly Point2[], offset: number, color: Rgb, base: (i: number) => number, keep: (i: number) => boolean, map?: CityMap): void {
  const [left, right] = ribbonEdges(pts, PARAPET_THICK / 2, offset);
  for (let i = 0; i + 1 < left.length; i++) {
    if (!keep(i)) continue;
    // At a mitred corner the actual wall faces can turn back inside an adjacent deck even
    // when the centreline probe cleared it. Check the finished footprint before placing ironwork.
    if (map && (interior(map, left[i]!, left[i + 1]!) || interior(map, right[i]!, right[i + 1]!))) continue;
    const ya = base(i), yb = base(i + 1);
    const centre = (at: number): Point2 => [(left[at]![0] + right[at]![0]) / 2, (left[at]![1] + right[at]![1]) / 2];
    if (railSpan(sink, "railing", centre(i), centre(i + 1), ya, yb, PARAPET_HEIGHT)) continue;
    for (const [a, b] of [[left[i]!, left[i + 1]!], [right[i]!, right[i + 1]!]] as const) {
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
      sink.quad([a[0], ya, a[1]], [b[0], yb, b[1]], [b[0], yb + PARAPET_HEIGHT, b[1]], [a[0], ya + PARAPET_HEIGHT, a[1]], color,
        wallLight(Math.abs(dz) / length, Math.abs(dx) / length));
    }
    const a = left[i]!, b = left[i + 1]!, c = right[i + 1]!, d = right[i]!;
    sink.quad([a[0], ya + PARAPET_HEIGHT, a[1]], [b[0], yb + PARAPET_HEIGHT, b[1]], [c[0], yb + PARAPET_HEIGHT, c[1]], [d[0], ya + PARAPET_HEIGHT, d[1]], color);
  }
}
