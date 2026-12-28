// The rails of a real-city detail tile. Tram track (its grooved rails lie flush in the ground's concrete strip):
// a contact wire held by span wires from poles every 12 units. Railway: a raised ballast bed (a steel deck on
// bridges, or an elevated viaduct deck from city-transit-elevation.ts), concrete sleepers every 60 cm, two rails
// at standard gauge, and catenary masts every 25 units with cantilever arms holding the contact and messenger
// wires. Platforms stand raised with a white edge line, matching ground or elevated track height.
import { signedArea } from "../layout/city-map-clip.ts";
import { CITY_UNIT, WAY_BRIDGE, WAY_SIDING, WAY_TUNNEL } from "../layout/city-map-format.ts";
import { BRIDGE_Y, GROUND_Y, RAILWAY_PLATFORM_Y, TRACK_Y, WAY_Y } from "../layout/city-map-levels.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { TileSpan } from "../../../shared/three/index.ts";
import { drawHbfMarked, hbfReplacesPlatform, hbfTrackParts } from "./berlin-hbf-platforms.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { hashOf, rgb, triangulate, wallLight, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { SIDEWALK_Y } from "./city-detail-streets.ts";
import { beam, block, edgeFace, jitter, lerp2, pieces, spots, stripPiece } from "./city-detail-parts.ts";
import type { DetailIndex, Line, TileItems } from "./city-detail-index.ts";
import { inRegionalHall, islandRail, regionalSpan } from "./berlin-station-track.ts";
import { isFriedrichstrasse, islandTrack } from "./berlin-friedrichstrasse.ts";
import { cityPalette } from "./city-palettes.ts";
import { drawBerlinPlatformDetail } from "./city-platform-detail.ts";
import { clearPlatformHoleFoot } from "./city-platform-openings.ts";
import { birHakeimRailLine, drawStationPlacePlatform } from "./station-place-glb.ts";

// Half the standard gauge (1.435 m) between rail centres, in units.
export const HALF_GAUGE = 1.435 / 2 / CITY_UNIT;
const metres = (m: number): number => m / CITY_UNIT;

// The railway's colours as photographed at Amsterdam Centraal: brown-grey ballast and rusted rail sides under bright
// heads, grey steel masts, and light concrete platforms with a pale edge wall, so the trains' paint reads against them.
const POLE = rgb("#33403a"), WIRE = rgb("#262626");
const BALLAST = rgb("#6f6254"), SLEEPER = rgb("#8f8a83"), TIMBER = rgb("#5b4738"), RAIL_TOP = rgb("#c3c7c9"), RAIL_SIDE = rgb("#5a3424");
const DECK = rgb("#45413e"), MAST = rgb("#4f5559"), MAST_FOOT = rgb("#8a857d");
const EDGE_WHITE = rgb("#ecebe4");
const PORTAL_STONE = rgb("#7c7770"), PORTAL_MOUTH = rgb("#16181c");

// Tram heights: the rails a little over the carriageway, the wire 5.5 m up.
const TRAM_Y = WAY_Y + 0.0085, TRAM_POLE = metres(7.4);
export const TRAM_WIRE = metres(5.6); // over the rails, in world units
// Railway offsets relative to rail head height.
const SLEEPER_DROP = metres(0.17), BALLAST_DROP = metres(0.20);
const CONTACT_RISE = metres(5.5), MESSENGER_RISE = metres(6.6), MAST_RISE = metres(7.4);
const SLEEPER_TOP = TRACK_Y - SLEEPER_DROP, BALLAST_TOP = TRACK_Y - BALLAST_DROP;
const CONTACT = TRACK_Y + CONTACT_RISE, MESSENGER = TRACK_Y + MESSENGER_RISE;

// The point and unit direction at a fraction of segment i, and the left normal.
function frame(line: Line, i: number, t: number): [Point2, Point2, Point2] {
  const a = line.points[i]!, b = line.points[i + 1]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const along: Point2 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  return [lerp2(a, b, t), along, [-along[1], along[0]]];
}

// A wire hung along a line's segments at a constant height.
function wire(sink: BackdropSink, line: Line, segments: readonly number[], offset: number, y: number, size = 0.02): void {
  const [edge] = ribbonEdges(line.points, 0, offset);
  for (const i of segments) {
    const a = edge[i], b = edge[i + 1];
    if (a && b) beam(sink, [a[0], y, a[1]], [b[0], y, b[1]], size, WIRE);
  }
}

// Sloped ribbon strip between two heights ya (at t=0) and yb (at t=1).
function slopedStrip(
  sink: BackdropSink, left: readonly Point2[], right: readonly Point2[], i: number,
  t0: number, t1: number, ya: number, yb: number, color: Rgb,
): void {
  const l0 = left[i], l1 = left[i + 1], r0 = right[i], r1 = right[i + 1];
  if (!l0 || !l1 || !r0 || !r1) return;
  const a = lerp2(l0, l1, t0), b = lerp2(l0, l1, t1), c = lerp2(r0, r1, t1), d = lerp2(r0, r1, t0);
  const y0 = ya + (yb - ya) * t0, y1 = ya + (yb - ya) * t1;
  sink.quad([a[0], y0, a[1]], [b[0], y1, b[1]], [c[0], y1, c[1]], [d[0], y0, d[1]], color);
}

// Sloped edge face along segment i from (y0a..y1a) at start to (y0b..y1b) at end.
function slopedEdge(
  sink: BackdropSink, edge: readonly Point2[], i: number,
  y0a: number, y1a: number, y0b: number, y1b: number, color: Rgb,
): void {
  const a = edge[i], b = edge[i + 1];
  if (!a || !b) return;
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz) || 1;
  sink.quad([a[0], y0a, a[1]], [b[0], y0b, b[1]], [b[0], y1b, b[1]], [a[0], y1a, a[1]], color,
    wallLight(Math.abs(dz) / length, Math.abs(dx) / length));
}

// Which sides of a track at a point are free of other tracks of `kind` within `reach`: left, right.
function freeSides(index: DetailIndex, self: number, at: Point2, normal: Point2, reach: number, kind: string): [boolean, boolean] {
  const busy = (side: number): boolean => !!index.nearest(at[0] + normal[0] * side * reach * 0.8, at[1] + normal[1] * side * reach * 0.8,
    reach * 0.6, (items) => items.rails, index.railLines, (line) => line !== self && index.rails[line]!.kind === kind);
  return [!busy(1), !busy(-1)];
}

function tram(sink: BackdropSink, index: DetailIndex, n: number, segments: readonly number[]): void {
  const rail = index.rails[n]!, line = index.railLines[n]!, base = rail.flags & WAY_BRIDGE ? BRIDGE_Y - WAY_Y : 0;
  // The rails lie in the ground (city-ground.ts); the detail hangs the wire over them.
  const y = TRAM_Y + base;
  const wireY = y + TRAM_WIRE;
  wire(sink, line, segments, 0, wireY);
  for (const i of segments)
    for (const [t] of spots(line.at, i, 12, 6)) {
      const [at, , normal] = frame(line, i, t), [left, right] = freeSides(index, n, at, normal, 1.6, "tram");
      const side = right ? -1 : left ? 1 : 0;
      if (!side) continue;
      const pole: Point2 = [at[0] + normal[0] * side * 1.75, at[1] + normal[1] * side * 1.75];
      if (!index.inBuilding(pole[0], pole[1])) {
        block(sink, pole[0], y, pole[1], 0.11, 0.16, 0.11, POLE);
        beam(sink, [pole[0], y, pole[1]], [pole[0], y + TRAM_POLE, pole[1]], 0.075, POLE);
      }
      // The span wire runs on over a neighbouring track on the far side.
      const far = left && right ? 0.25 : 1.6;
      const end: Point2 = [at[0] - normal[0] * side * far, at[1] - normal[1] * side * far];
      beam(sink, [pole[0], wireY + 0.32, pole[1]], [end[0], wireY + 0.24, end[1]], 0.018, WIRE);
      beam(sink, [at[0], wireY + 0.27, at[1]], [at[0], wireY, at[1]], 0.016, WIRE);
    }
}

function subdivideRampSegments(
  line: Line,
  segments: readonly number[],
  yAt: (arc: number, p: Point2) => number,
): { line: Line; segments: number[]; ys: number[] } {
  const segSet = new Set(segments);
  const points: Point2[] = [line.points[0]!], at: number[] = [line.at[0]!];
  const ys: number[] = [yAt(line.at[0]!, line.points[0]!)], outSegments: number[] = [];
  for (let i = 0; i + 1 < line.points.length; i++) {
    const a = line.points[i]!, b = line.points[i + 1]!, arcA = line.at[i]!, arcB = line.at[i + 1]!;
    if (!segSet.has(i)) { points.push(b); at.push(arcB); ys.push(yAt(arcB, b)); continue; }
    const ya = ys[ys.length - 1]!, yb = yAt(arcB, b);
    const ym = yAt((arcA + arcB) / 2, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]);
    const curved = Math.abs(ya - yb) > 0.02 || Math.abs(ym - (ya + yb) / 2) > 0.02;
    const cuts = curved ? Math.max(1, Math.ceil((arcB - arcA) / 8)) : 1;
    for (let c = 1; c <= cuts; c++) {
      const t = c / cuts;
      const p: Point2 = c === cuts ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      const arc = arcA + (arcB - arcA) * t;
      outSegments.push(points.length - 1);
      points.push(p);
      at.push(arc);
      ys.push(c === cuts ? yb : yAt(arc, p));
    }
  }
  return { line: { points, at }, segments: outSegments, ys };
}

function elevatedRailway(sink: BackdropSink, index: DetailIndex, n: number, segments: readonly number[]): void {
  const elev = cityRailElevation(index.map), mapRi = index.railMapIndices[n]!;
  const rail = index.rails[n]!, rawLine = index.railLines[n]!, isRamp = elev.isRampRail(mapRi);
  const yAt = (arc: number, p: Point2): number => elev.railYAtArc(mapRi, arc, p[0], p[1]);
  const hall = birHakeimRailLine(index.map, rawLine, segments), sub = isRamp
    ? subdivideRampSegments(rawLine, segments, yAt)
    : hall ? { ...hall, ys: hall.line.points.map((p, i) => yAt(hall.line.at[i]!, p)) }
    : { line: rawLine, segments, ys: rawLine.points.map((p, i) => yAt(rawLine.at[i]!, p)) };
  const { line, ys } = sub, kept = sub.segments.filter((i) => {
    const a = line.points[i]!, b = line.points[i + 1]!;
    return !elev.inLandmarkDeck((a[0] + b[0]) / 2, (a[1] + b[1]) / 2);
  });
  if (!kept.length) return;
  const top = ribbonEdges(line.points, metres(1.7)), foot = isRamp ? ribbonEdges(line.points, metres(2.8)) : undefined;
  for (const i of kept) {
    const ya = ys[i]!, yb = ys[i + 1]!;
    for (const [t0, t1, k] of pieces(line.at, i, 2)) {
      slopedStrip(sink, top[0], top[1], i, t0, t1, ya - BALLAST_DROP, yb - BALLAST_DROP, jitter(BALLAST, hashOf(n * 31 + k), 0.05));
    }
    if (foot && ya <= TRACK_Y + 0.02 && yb <= TRACK_Y + 0.02) {
      for (const side of [0, 1] as const) {
        const a = top[side][i]!, b = top[side][i + 1]!, c = foot[side][i + 1]!, d = foot[side][i]!;
        sink.quad([a[0], BALLAST_TOP, a[1]], [b[0], BALLAST_TOP, b[1]], [c[0], GROUND_Y + 0.004, c[1]], [d[0], GROUND_Y + 0.004, d[1]],
          BALLAST, side ? 0.8 : 0.9);
      }
    }
  }
  const sleeper = rail.flags & WAY_SIDING ? TIMBER : SLEEPER, across = metres(1.3), thick = metres(0.13);
  for (const i of kept) {
    const ya = ys[i]!, yb = ys[i + 1]!;
    for (const [t, k] of spots(line.at, i, metres(0.6))) {
      const [at, along, normal] = frame(line, i, t), color = jitter(sleeper, hashOf(n * 131 + k), 0.04);
      const sy = ya + (yb - ya) * t - SLEEPER_DROP;
      const corner = (u: number, v: number): Point3 => [at[0] + along[0] * u + normal[0] * v, sy, at[1] + along[1] * u + normal[1] * v];
      sink.quad(corner(-thick, -across), corner(thick, -across), corner(thick, across), corner(-thick, across), color);
    }
  }
  for (const side of [1, -1]) {
    const head = ribbonEdges(line.points, metres(0.036), side * HALF_GAUGE);
    for (const i of kept) {
      const ya = ys[i]!, yb = ys[i + 1]!;
      slopedStrip(sink, head[0], head[1], i, 0, 1, ya, yb, RAIL_TOP);
      for (const edge of head) slopedEdge(sink, edge, i, ya - SLEEPER_DROP, ya, yb - SLEEPER_DROP, yb, RAIL_SIDE);
    }
  }
  if (rail.kind === "rail") {
    const berlin = index.map.city === "berlin";
    if (berlin && islandTrack(rail)) return islandRail(sink, line, kept, HALF_GAUGE);
    for (const i of kept) {
      const a = line.points[i]!, b = line.points[i + 1]!, ya = ys[i]!, yb = ys[i + 1]!;
      if (berlin && regionalSpan(sink, a, b, ya + CONTACT_RISE, ya + MESSENGER_RISE)) continue;
      beam(sink, [a[0], ya + CONTACT_RISE, a[1]], [b[0], yb + CONTACT_RISE, b[1]], 0.03, WIRE);
      beam(sink, [a[0], ya + MESSENGER_RISE, a[1]], [b[0], yb + MESSENGER_RISE, b[1]], 0.022, WIRE);
    }
    for (const i of kept) {
      const ya = ys[i]!, yb = ys[i + 1]!;
      for (const [t] of spots(line.at, i, 25, 12.5)) {
        if (berlin && inRegionalHall(lerp2(line.points[i]!, line.points[i + 1]!, t))) continue;
        catenaryAt(sink, index, n, line, i, t, ya + (yb - ya) * t, true);
      }
    }
  }
}

function railway(sink: BackdropSink, index: DetailIndex, n: number, segments: readonly number[]): void {
  const elev = cityRailElevation(index.map), mapRi = index.railMapIndices[n]!;
  if (elev.isElevatedRail(mapRi)) {
    const line = index.railLines[n]!;
    const allGround = elev.isRampRail(mapRi) && segments.every((i) => {
      const a = line.points[i]!, b = line.points[i + 1]!, arcA = line.at[i]!, arcB = line.at[i + 1]!;
      return elev.railYAtArc(mapRi, arcA, a[0], a[1]) <= TRACK_Y + 0.01 && elev.railYAtArc(mapRi, arcB, b[0], b[1]) <= TRACK_Y + 0.01
        && elev.railYAtArc(mapRi, (arcA + arcB) / 2, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2) <= TRACK_Y + 0.01;
    });
    if (!allGround) { elevatedRailway(sink, index, n, segments); return; }
  }
  const rail = index.rails[n]!, line = index.railLines[n]!, bridge = !!(rail.flags & WAY_BRIDGE);
  const top = ribbonEdges(line.points, metres(1.7)), foot = ribbonEdges(line.points, metres(2.8));
  for (const i of segments) {
    for (const [t0, t1, k] of pieces(line.at, i, 2)) stripPiece(sink, top[0], top[1], i, t0, t1, BALLAST_TOP, jitter(BALLAST, hashOf(n * 31 + k), 0.05));
    if (bridge) for (const edge of top) edgeFace(sink, edge, i, GROUND_Y + 0.006, BALLAST_TOP, DECK);
    else
      for (const side of [0, 1] as const) {
        const a = top[side][i]!, b = top[side][i + 1]!, c = foot[side][i + 1]!, d = foot[side][i]!;
        sink.quad([a[0], BALLAST_TOP, a[1]], [b[0], BALLAST_TOP, b[1]], [c[0], GROUND_Y + 0.004, c[1]], [d[0], GROUND_Y + 0.004, d[1]],
          BALLAST, side ? 0.8 : 0.9);
      }
  }
  // Sleepers: concrete on the main line, timber on sidings.
  const sleeper = rail.flags & WAY_SIDING ? TIMBER : SLEEPER, across = metres(1.3), thick = metres(0.13);
  for (const i of segments)
    for (const [t, k] of spots(line.at, i, metres(0.6))) {
      const [at, along, normal] = frame(line, i, t), color = jitter(sleeper, hashOf(n * 131 + k), 0.04);
      const corner = (u: number, v: number): Point3 => [at[0] + along[0] * u + normal[0] * v, SLEEPER_TOP, at[1] + along[1] * u + normal[1] * v];
      sink.quad(corner(-thick, -across), corner(thick, -across), corner(thick, across), corner(-thick, across), color);
    }
  for (const side of [1, -1]) {
    const head = ribbonEdges(line.points, metres(0.036), side * HALF_GAUGE);
    for (const i of segments) {
      stripPiece(sink, head[0], head[1], i, 0, 1, TRACK_Y, RAIL_TOP);
      for (const edge of head) edgeFace(sink, edge, i, SLEEPER_TOP, TRACK_Y, RAIL_SIDE);
    }
  }
  if (rail.kind === "rail") {
    wire(sink, line, segments, 0, CONTACT, 0.03);
    wire(sink, line, segments, 0, MESSENGER, 0.022);
    for (const i of segments)
      for (const [t] of spots(line.at, i, 25, 12.5)) catenaryAt(sink, index, n, line, i, t, TRACK_Y, false);
  }
}

// A mast on concrete footing, its H-section turned along the track.
function mast(sink: BackdropSink, [x, z]: Point2, yaw: number, trackY: number, elevated: boolean): void {
  const footY = elevated ? trackY - BALLAST_DROP : GROUND_Y;
  const ballastTop = trackY - BALLAST_DROP;
  const mastTop = trackY + MAST_RISE;
  block(sink, x, footY, z, 0.12, ballastTop - footY + 0.05, 0.16, MAST_FOOT, yaw);
  block(sink, x, ballastTop + 0.05, z, 0.07, mastTop - ballastTop, 0.1, MAST, yaw);
}

// The catenary at a spot: a cantilever mast beside a lone track, or across a yard a portal from its right-hand
// track over every track to its left, with droppers to each contact wire.
function catenaryAt(sink: BackdropSink, index: DetailIndex, n: number, line: Line, i: number, t: number, trackY: number, elevated: boolean): void {
  const [at, along, normal] = frame(line, i, t), [left, right] = freeSides(index, n, at, normal, 2.2, "rail");
  if (!right && left) return;
  const contact = trackY + CONTACT_RISE, messenger = trackY + MESSENGER_RISE, mastTop = trackY + MAST_RISE;
  const yaw = Math.atan2(along[1], along[0]), offset = (d: number): Point2 => [at[0] + normal[0] * d, at[1] + normal[1] * d];
  const near = mastOffset(right ? -1 : 1), foot = elevated ? clearPlatformHoleFoot(index.map, offset(near), along) : offset(near);
  mast(sink, foot, yaw, trackY, elevated);
  if (!right) return;
  if (left) {
    const over = (y: number): Point3 => [at[0], y, at[1]], from = (y: number): Point3 => [foot[0], y, foot[1]];
    beam(sink, from(contact + 0.12), over(contact + 0.06), 0.035, MAST);
    beam(sink, from(mastTop - 0.08), over(messenger), 0.035, MAST);
    beam(sink, from(contact + 0.12), over(messenger), 0.025, MAST);
    beam(sink, over(messenger), over(contact), 0.018, WIRE);
    return;
  }
  // Walk across the yard to its last track.
  let last = 0;
  for (let k = 1; k <= YARD_TRACKS; k++) {
    const [x, z] = offset(k * YARD_STEP);
    if (index.nearest(x, z, 1.1, (items) => items.rails, index.railLines, (other) => index.rails[other]!.kind === "rail")) last = k;
    else if (k > last + 1) break;
  }
  const far = elevated ? clearPlatformHoleFoot(index.map, offset(last * YARD_STEP + mastOffset(1)), along) : offset(last * YARD_STEP + mastOffset(1));
  mast(sink, far, yaw, trackY, elevated);
  const top = mastTop - 0.1;
  beam(sink, [foot[0], top, foot[1]], [far[0], top, far[1]], 0.07, MAST);
  for (let k = 0; k <= last; k++) {
    const [x, z] = offset(k * YARD_STEP);
    beam(sink, [x, top, z], [x, contact, z], 0.018, WIRE);
  }
}

// Track spacing, and the most tracks a portal spans (its reach stays inside a tile's overhang).
const YARD_STEP = metres(4.5), YARD_TRACKS = 8;
const mastOffset = (side: number): number => side * metres(3.4);

// Whether a platform lies along the railway (and so stands at the railway's platform height).
function railwayPlatform(index: DetailIndex, cover: MapCover): boolean {
  const [l, r, n, f] = cover.box;
  for (const [x, z] of [[(l + r) / 2, (n + f) / 2], [l, n], [r, f], [l, f], [r, n]] as const)
    if (index.nearest(x, z, 4, (items) => items.rails, index.railLines, (line) => index.rails[line]!.kind === "rail")) return true;
  return false;
}

function platform(sink: BackdropSink, index: DetailIndex, cover: MapCover): void {
  const ring = cover.rings[0];
  if (!ring || ring.length < 3) return;
  const elev = cityRailElevation(index.map);
  const elevPlatY = elev.platformYAt(cover);
  if (elevPlatY !== undefined) {
    const cx = (cover.box[0] + cover.box[1]) / 2, cz = (cover.box[2] + cover.box[3]) / 2;
    if (elev.inLandmarkDeck(cx, cz)) return;
  }
  const d = cityPalette(index.map.city).detail;
  const railway = elevPlatY !== undefined || railwayPlatform(index, cover);
  const y = elevPlatY !== undefined ? elevPlatY + 0.001 : railway ? RAILWAY_PLATFORM_Y : SIDEWALK_Y + 0.0015;
  if (elevPlatY !== undefined && isFriedrichstrasse(index.map.city, cover)) return drawBerlinPlatformDetail(sink, index.map, cover, y);
  if (drawStationPlacePlatform(sink, index.map, cover, elevPlatY)) return;
  if (elevPlatY === undefined) {
    for (const [a, b, c] of triangulate(cover.rings)) sink.triangle([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], d.platform);
    const closed = [...ring, ring[0]!];
    for (let i = 0; i + 1 < closed.length; i++) edgeFace(sink, closed, i, GROUND_Y, y, d.platformSide);
  }
  const closed = [...ring, ring[0]!];
  const inward = signedArea(ring) > 0 ? 1 : -1, stripes: [Rgb, number, number][] = [[EDGE_WHITE, 0.06, 0.04]];
  // The tactile line only on platforms wide enough for one: twice the area over the perimeter is about the width.
  let perimeter = 0;
  for (let i = 0; i + 1 < closed.length; i++) perimeter += Math.hypot(closed[i + 1]![0] - closed[i]![0], closed[i + 1]![1] - closed[i]![1]);
  if (railway && (2 * Math.abs(signedArea(ring))) / perimeter > 1.5) stripes.push([d.tactile, 0.34, 0.06]);
  for (const [color, offset, width] of stripes) {
    const [left, right] = ribbonEdges(ring, width / 2, inward * offset, true);
    for (let i = 0; i + 1 < left.length; i++) stripPiece(sink, left, right, i, 0, 1, y + 0.0008, color);
  }
  if (elevPlatY !== undefined) drawBerlinPlatformDetail(sink, index.map, cover, y);
}

export interface TunnelPortal { at: Point2; yaw: number; y: number }

const portalCache = new WeakMap<CityMap, readonly TunnelPortal[]>();

export function tunnelPortals(map: CityMap): readonly TunnelPortal[] {
  const cached = portalCache.get(map);
  if (cached) return cached;
  const tunEnds: { kind: string; at: Point2 }[] = [];
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (const r of map.rails) {
    if (!(r.flags & WAY_TUNNEL) || r.points.length < 2) continue;
    for (const at of [r.points[0]!, r.points[r.points.length - 1]!]) {
      tunEnds.push({ kind: r.kind, at });
      if (at[0] < minX) minX = at[0]; if (at[0] > maxX) maxX = at[0];
      if (at[1] < minZ) minZ = at[1]; if (at[1] > maxZ) maxZ = at[1];
    }
  }
  if (!tunEnds.length) { portalCache.set(map, []); return []; }
  const elev = cityRailElevation(map), portals: TunnelPortal[] = [];
  for (let ri = 0; ri < map.rails.length; ri++) {
    const r = map.rails[ri]!;
    if ((r.flags & (WAY_TUNNEL | WAY_BRIDGE)) || r.points.length < 2) continue;
    const ends: [Point2, Point2][] = [[r.points[0]!, r.points[1]!], [r.points[r.points.length - 1]!, r.points[r.points.length - 2]!]];
    for (const [end, prev] of ends) {
      if (end[0] < minX - 1.5 || end[0] > maxX + 1.5 || end[1] < minZ - 1.5 || end[1] > maxZ + 1.5) continue;
      if (!tunEnds.some((t) => t.kind === r.kind && Math.abs(t.at[0] - end[0]) < 1.5 && Math.abs(t.at[1] - end[1]) < 1.5
        && Math.hypot(t.at[0] - end[0], t.at[1] - end[1]) < 1.5)) continue;
      if (portals.some((p) => Math.hypot(p.at[0] - end[0], p.at[1] - end[1]) < 2.2)) continue;
      portals.push({ at: end, yaw: Math.atan2(end[1] - prev[1], end[0] - prev[0]), y: r.kind === "tram" ? WAY_Y : elev.railYAt(ri, end[0], end[1]) });
    }
  }
  portalCache.set(map, portals);
  return portals;
}

function drawTilePortals(sink: BackdropSink, index: DetailIndex, items: TileItems): void {
  const portals = tunnelPortals(index.map); if (!portals.length) return;
  const [l, r, n, f] = items.box;
  for (const p of portals) {
    const [x, z] = p.at; if (x < l || x > r || z < n || z > f) continue;
    // Masonry tunnel headwall framing a dark tunnel mouth aligned with the incoming track.
    const h = metres(5.6), w = metres(4.8);
    block(sink, x, p.y - BALLAST_DROP, z, 0.9, h, w, PORTAL_STONE, p.yaw);
    const ux = Math.cos(p.yaw), uz = Math.sin(p.yaw);
    block(sink, x - ux * 0.42, p.y - BALLAST_DROP, z - uz * 0.42, 0.14, h * 0.78, w * 0.72, PORTAL_MOUTH, p.yaw);
  }
}

/** The tram and railway tracks and platforms of one tile. */
export function drawDetailRails(sink: BackdropSink, index: DetailIndex, items: TileItems, spans?: Map<number, TileSpan>): void {
  for (const cover of items.platforms) drawHbfMarked(spans, sink, hbfReplacesPlatform(index.map, cover), () => platform(sink, index, cover));
  for (const { line, segments } of items.rails)
    if (index.rails[line]!.kind === "tram") tram(sink, index, line, segments);
    else for (const { replaced, part } of hbfTrackParts(index, line, segments)) drawHbfMarked(spans, sink, replaced, () => railway(sink, index, line, part));
  drawTilePortals(sink, index, items);
}
