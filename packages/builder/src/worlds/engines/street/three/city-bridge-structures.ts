// Bridge hardware belongs to the ground tile of its span. A closed leaf is flush with the road.
// The balance beams on a Dutch drawbridge pivot above the road, clear of the moving deck.
import type { Point2 } from "../../../shared/layout/index.ts";
import { waterLevel } from "../layout/city-canal-level.ts";
import type { CityMap, MapWay } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { BRIDGE_Y } from "../layout/city-map-levels.ts";
import { deckWidth } from "../layout/city-map-way-width.ts";
import { rgb, wallLight, type BackdropSink, type Point3 } from "./city-backdrop-sink.ts";
import { beam, block } from "./city-detail-parts.ts";

const BRICK = rgb("#854e3d"), STONE = rgb("#afa799"), STEEL = rgb("#36504b"), WHITE = rgb("#ede7d4"), IRON = rgb("#253033");
const metre = 1 / CITY_UNIT;

function pier(sink: BackdropSink, ring: Point2[], water: number): void {
  const top = BRIDGE_Y - .04, band = top - .24 * metre;
  sink.polygon([ring], top, STONE);
  for (const [i, a] of ring.entries()) {
    const b = ring[(i + 1) % ring.length]!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (!length) continue;
    const light = wallLight(dz / length, -dx / length);
    for (const [base, y, color] of [[water - .05, band, BRICK], [band, top, STONE]] as const) {
      sink.quad([a[0], base, a[1]], [b[0], base, b[1]], [b[0], y, b[1]], [a[0], y, a[1]], color, light);
    }
  }
}

// Small warm lamps along a bridge outline. The negative blue channel marks night emission.
function lamps(sink: BackdropSink, a: Point3, b: Point3): void {
  const count = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / (.55 * metre));
  const size = .095 * metre;
  for (let i = 0; i < count; i++) {
    const t = (i + .5) / count;
    block(sink, a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t,
      size, size, size, [1, .84, -1.54]);
  }
}

function hardware(sink: BackdropSink, way: MapWay): void {
  const span = way.bridge, kind = span?.movable;
  if (!kind && !span?.festoon && span?.structure !== "truss") return;
  const a = way.points[0]!, b = way.points.at(-1)!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  if (length < .5) return;
  const half = deckWidth(way) / 2, yaw = Math.atan2(dz, dx);
  const at = (s: number, across: number, y: number): Point3 => [
    a[0] + (s * dx - across * dz) / length, BRIDGE_Y + y, a[1] + (s * dz + across * dx) / length,
  ];
  if (span?.festoon) for (const edge of [-half, half]) lamps(sink, at(0, edge, .35), at(length, edge, .35));
  if (!kind) {
    if (span?.structure !== "truss") return;
    // A low through truss in the railing plane.
    const n = Math.ceil(length / (.9 * metre));
    for (const side of [-half, half]) {
      beam(sink, at(0, side, .39), at(length, side, .39), .055, STEEL);
      for (let i = 0; i < n; i++) beam(sink, at(i * length / n, side, i % 2 ? .39 : 0),
        at((i + 1) * length / n, side, i % 2 ? 0 : .39), .035, STEEL);
    }
    return;
  }
  // Expansion joints at the two ends of a lifting or rotating span. The trunnion of a bascule is below road level.
  for (const end of [0, length]) beam(sink, at(end, -half, .009), at(end, half, .009), .016, IRON);
  if (!span.overhead) return;
  const double = span.overhead === "double", leaf = length / (double ? 2 : 1);
  const height = Math.min(7.5 * metre, Math.max(5 * metre, leaf * .98)), reach = leaf * .86;
  const paint = kind === "drawbridge" ? STEEL : WHITE;
  if (double) beam(sink, at(leaf, -half, .009), at(leaf, half, .009), .02, IRON);
  for (const dir of double ? [1, -1] : [1]) {
    const hinge = dir === 1 ? 0 : length, tip = hinge + dir * reach, tail = hinge - dir * reach * .64;
    const width = half - .035, top = height + .16;
    for (const edge of [-width, width]) {
      if (span.festoon) {
        lamps(sink, at(tail, edge, top + .065), at(tip, edge, top + .065));
        const outside = edge + Math.sign(edge) * .075;
        lamps(sink, at(hinge, outside, 0), at(hinge, outside, height));
      }
      const foot = at(hinge, edge, 0), head = at(hinge, edge, height);
      beam(sink, foot, head, .32 * metre, paint);
      beam(sink, at(hinge - dir * .74, edge, 0), at(hinge, edge, height * .8), .19 * metre, paint);
      beam(sink, at(tail, edge, top), at(tip, edge, top), .29 * metre, paint);
      beam(sink, at(tip, edge, top), at(tip, edge, .06), .065 * metre, IRON);
      beam(sink, at(hinge, edge, height - .08), at(hinge, edge, top + .07), .18, STEEL);
    }
    beam(sink, at(hinge, -width, height), at(hinge, width, height), .32 * metre, paint);
    for (const side of [-1, 1]) beam(sink, at(hinge, width * side, height - .43),
      at(hinge, (width - .45) * side, height), .18 * metre, paint);
    const [x, y, z] = at(tail, 0, top - .12);
    block(sink, x, y, z, .43, .23, 2 * width + .12, paint, yaw);
  }
}

export function drawBridgeStructures(sink: BackdropSink, map: CityMap, ways: readonly number[]): void {
  for (const index of ways) {
    const way = map.ways[index]!;
    if (way.piers) for (const ring of way.piers) pier(sink, ring, waterLevel(map.city));
    if (way.bridge) hardware(sink, way);
  }
}
