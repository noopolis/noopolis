// The rails of an Amsterdam detail tile. Tram track: grooved rail pairs laid flush in a concrete strip in the street,
// under a contact wire held by span wires from poles every 12 units. Railway: a raised ballast bed (a steel deck on
// bridges), concrete sleepers every 60 cm, two rails at standard gauge, and catenary masts every 25 units with
// cantilever arms holding the contact and messenger wires. Platforms stand raised with a white edge line.
import { AMSTERDAM_UNIT, WAY_BRIDGE, WAY_SIDING } from "../layout/amsterdam-map-format.ts";
import { BRIDGE_Y, GROUND_Y, RAILWAY_PLATFORM_Y, TRACK_Y, WAY_Y } from "../layout/amsterdam-map-levels.ts";
import type { MapCover } from "../layout/amsterdam-map-data.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { ribbonEdges } from "./amsterdam-backdrop-lines.ts";
import { hashOf, rgb, triangulate, type BackdropSink, type Point3, type Rgb } from "./amsterdam-backdrop-sink.ts";
import { SIDEWALK_Y } from "./amsterdam-detail-streets.ts";
import { beam, block, edgeFace, jitter, lerp2, pieces, spots, stripPiece } from "./amsterdam-detail-parts.ts";
import type { DetailIndex, Line, TileItems } from "./amsterdam-detail-index.ts";

// Half the standard gauge (1.435 m) between rail centres, in units.
export const HALF_GAUGE = 1.435 / 2 / AMSTERDAM_UNIT;
const metres = (m: number): number => m / AMSTERDAM_UNIT;

const TRAM_BED = rgb("#635f5b"), TRAM_STEEL = rgb("#b2b4b3"), GROOVE = rgb("#262423");
const POLE = rgb("#33403a"), WIRE = rgb("#262626");
const BALLAST = rgb("#776f66"), SLEEPER = rgb("#9a958c"), TIMBER = rgb("#5b4738"), RAIL_TOP = rgb("#c3c7c9"), RAIL_SIDE = rgb("#5e4c41");
const DECK = rgb("#45413e"), MAST = rgb("#767a78"), MAST_FOOT = rgb("#8a857d");
const PLATFORM = rgb("#a19c94"), PLATFORM_SIDE = rgb("#6d6861"), EDGE_WHITE = rgb("#ecebe4"), TACTILE = rgb("#c9b56a");

// Tram heights: the rails a little over the carriageway, the wire 5.5 m up.
const TRAM_Y = WAY_Y + 0.0085, TRAM_WIRE = metres(5.6), TRAM_POLE = metres(7.4);
// Railway heights from the rail heads down: sleeper tops and the ballast shoulder.
const SLEEPER_TOP = TRACK_Y - metres(0.17), BALLAST_TOP = SLEEPER_TOP - metres(0.03);
const CONTACT = TRACK_Y + metres(5.5), MESSENGER = TRACK_Y + metres(6.6), MAST_TOP = TRACK_Y + metres(7.4);

// The point and unit direction at a fraction of segment i, and the left normal.
function frame(line: Line, i: number, t: number): [Point2, Point2, Point2] {
  const a = line.points[i]!, b = line.points[i + 1]!, length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const along: Point2 = [(b[0] - a[0]) / length, (b[1] - a[1]) / length];
  return [lerp2(a, b, t), along, [-along[1], along[0]]];
}

// A wire hung along a line's segments at a height.
function wire(sink: BackdropSink, line: Line, segments: readonly number[], offset: number, y: number, size = 0.02): void {
  const [edge] = ribbonEdges(line.points, 0, offset);
  for (const i of segments) {
    const a = edge[i], b = edge[i + 1];
    if (a && b) beam(sink, [a[0], y, a[1]], [b[0], y, b[1]], size, WIRE);
  }
}

// Which sides of a track at a point are free of other tracks of `kind` within `reach`: left, right.
function freeSides(index: DetailIndex, self: number, at: Point2, normal: Point2, reach: number, kind: string): [boolean, boolean] {
  const busy = (side: number): boolean => !!index.nearest(at[0] + normal[0] * side * reach * 0.8, at[1] + normal[1] * side * reach * 0.8,
    reach * 0.6, (items) => items.rails, index.railLines, (line) => line !== self && index.rails[line]!.kind === kind);
  return [!busy(1), !busy(-1)];
}

function tram(sink: BackdropSink, index: DetailIndex, n: number, segments: readonly number[]): void {
  const rail = index.rails[n]!, line = index.railLines[n]!, base = rail.flags & WAY_BRIDGE ? BRIDGE_Y - WAY_Y : 0;
  const y = TRAM_Y + base, bed = ribbonEdges(line.points, metres(1.4));
  for (const i of segments) stripPiece(sink, bed[0], bed[1], i, 0, 1, y - 0.001, TRAM_BED);
  for (const side of [1, -1]) {
    const head = ribbonEdges(line.points, metres(0.035), side * HALF_GAUGE), groove = ribbonEdges(line.points, metres(0.022), side * (HALF_GAUGE - metres(0.055)));
    for (const i of segments) {
      stripPiece(sink, head[0], head[1], i, 0, 1, y + 0.0004, TRAM_STEEL);
      stripPiece(sink, groove[0], groove[1], i, 0, 1, y + 0.0004, GROOVE);
    }
  }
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

function railway(sink: BackdropSink, index: DetailIndex, n: number, segments: readonly number[]): void {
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
  wire(sink, line, segments, 0, CONTACT, 0.03);
  wire(sink, line, segments, 0, MESSENGER, 0.022);
  for (const i of segments)
    for (const [t] of spots(line.at, i, 25, 12.5)) catenary(sink, index, n, line, i, t);
}

// A mast on concrete footing, its H-section turned along the track.
function mast(sink: BackdropSink, [x, z]: Point2, yaw: number): void {
  block(sink, x, GROUND_Y, z, 0.12, BALLAST_TOP - GROUND_Y + 0.05, 0.16, MAST_FOOT, yaw);
  block(sink, x, BALLAST_TOP + 0.05, z, 0.07, MAST_TOP - BALLAST_TOP, 0.1, MAST, yaw);
}

// The catenary at a spot: a cantilever mast beside a lone track, or across a yard a portal from its right-hand
// track over every track to its left, with droppers to each contact wire.
function catenary(sink: BackdropSink, index: DetailIndex, n: number, line: Line, i: number, t: number): void {
  const [at, along, normal] = frame(line, i, t), [left, right] = freeSides(index, n, at, normal, 2.2, "rail");
  if (!right && left) return;
  const yaw = Math.atan2(along[1], along[0]), offset = (d: number): Point2 => [at[0] + normal[0] * d, at[1] + normal[1] * d];
  const near = mastOffset(right ? -1 : 1), foot = offset(near);
  mast(sink, foot, yaw);
  if (!right) return;
  if (left) {
    const over = (y: number): Point3 => [at[0], y, at[1]], from = (y: number): Point3 => [foot[0], y, foot[1]];
    beam(sink, from(CONTACT + 0.12), over(CONTACT + 0.06), 0.035, MAST);
    beam(sink, from(MAST_TOP - 0.08), over(MESSENGER), 0.035, MAST);
    beam(sink, from(CONTACT + 0.12), over(MESSENGER), 0.025, MAST);
    beam(sink, over(MESSENGER), over(CONTACT), 0.018, WIRE);
    return;
  }
  // Walk across the yard to its last track.
  let last = 0;
  for (let k = 1; k <= YARD_TRACKS; k++) {
    const [x, z] = offset(k * YARD_STEP);
    if (index.nearest(x, z, 1.1, (items) => items.rails, index.railLines, (other) => index.rails[other]!.kind === "rail")) last = k;
    else if (k > last + 1) break;
  }
  const far = offset(last * YARD_STEP + mastOffset(1));
  mast(sink, far, yaw);
  const top = MAST_TOP - 0.1;
  beam(sink, [foot[0], top, foot[1]], [far[0], top, far[1]], 0.07, MAST);
  for (let k = 0; k <= last; k++) {
    const [x, z] = offset(k * YARD_STEP);
    beam(sink, [x, top, z], [x, CONTACT, z], 0.018, WIRE);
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

const signedArea = (ring: readonly Point2[]): number => {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    area += p[0] * q[1] - q[0] * p[1];
  }
  return area / 2;
};

function platform(sink: BackdropSink, index: DetailIndex, cover: MapCover): void {
  const ring = cover.rings[0];
  if (!ring || ring.length < 3) return;
  const railway = railwayPlatform(index, cover), y = railway ? RAILWAY_PLATFORM_Y : SIDEWALK_Y + 0.0015;
  for (const [a, b, c] of triangulate(cover.rings)) sink.triangle([a[0], y, a[1]], [b[0], y, b[1]], [c[0], y, c[1]], PLATFORM);
  const closed = [...ring, ring[0]!];
  for (let i = 0; i + 1 < closed.length; i++) edgeFace(sink, closed, i, GROUND_Y, y, PLATFORM_SIDE);
  const inward = signedArea(ring) > 0 ? 1 : -1, stripes: [Rgb, number, number][] = [[EDGE_WHITE, 0.06, 0.04]];
  // The tactile line only on platforms wide enough for one: twice the area over the perimeter is about the width.
  let perimeter = 0;
  for (let i = 0; i + 1 < closed.length; i++) perimeter += Math.hypot(closed[i + 1]![0] - closed[i]![0], closed[i + 1]![1] - closed[i]![1]);
  if (railway && (2 * Math.abs(signedArea(ring))) / perimeter > 1.5) stripes.push([TACTILE, 0.34, 0.06]);
  for (const [color, offset, width] of stripes) {
    const [left, right] = ribbonEdges(ring, width / 2, inward * offset, true);
    for (let i = 0; i + 1 < left.length; i++) stripPiece(sink, left, right, i, 0, 1, y + 0.0008, color);
  }
}

/** The tram and railway tracks and platforms of one tile. */
export function drawDetailRails(sink: BackdropSink, index: DetailIndex, items: TileItems): void {
  for (const cover of items.platforms) platform(sink, index, cover);
  for (const { line, segments } of items.rails)
    if (index.rails[line]!.kind === "tram") tram(sink, index, line, segments);
    else railway(sink, index, line, segments);
}
