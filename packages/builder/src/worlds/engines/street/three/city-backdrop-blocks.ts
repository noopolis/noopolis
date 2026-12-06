// The far level of the Amsterdam backdrop: every building as one plain block with a flat roof at its top, a mapped
// building with parts as its outline alone. A footprint that nearly fills its smallest enclosing rectangle becomes
// that rectangle; any other keeps its outer ring with the corners that change it by less than a few decimetres
// dropped. Walls still go through the facade shader, which draws a far wall as its windows' average colour, so the
// whole city keeps its look and its lights after dusk when the nearer levels take over.
import type { MapBuilding } from "../layout/city-map-data.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import type { TileSpan } from "../../../shared/three/map-tiles.ts";
import { facadeWall } from "./city-backdrop-facades.ts";
import { hashOf, triangulate, wallLight, type BackdropSink, type FacadeSink } from "./city-backdrop-sink.ts";
import { shellOf } from "./city-backdrop-buildings.ts";

// How full of its rectangle a footprint must be to be drawn as it, and how far a dropped corner may stray, in units.
const SQUARE = 0.8, STRAY = 0.15;

const area = (ring: readonly Point2[]): number => {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    sum += p[0] * q[1] - q[0] * p[1];
  }
  return sum / 2;
};

// The smallest rectangle around a ring with a side along one of its edges, counter-clockwise like the ring.
function rectangle(ring: readonly Point2[]): { corners: Point2[]; size: number } | null {
  let best: { corners: Point2[]; size: number } | null = null;
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i]!, b = ring[(i + 1) % n]!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    if (length < 1e-6) continue;
    const ux = dx / length, uz = dz / length;
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let j = 0; j < n; j++) {
      const p = ring[j]!, x = p[0], z = p[1];
      const u = x * ux + z * uz, v = -x * uz + z * ux;
      if (u < u0) u0 = u;
      if (u > u1) u1 = u;
      if (v < v0) v0 = v;
      if (v > v1) v1 = v;
    }
    const size = (u1 - u0) * (v1 - v0);
    if (best && size >= best.size) continue;
    const at = (u: number, v: number): Point2 => [u * ux - v * uz, u * uz + v * ux];
    best = { corners: [at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1)], size };
  }
  return best;
}

// A ring without the corners that lie within STRAY of the line between their neighbours.
function simplified(ring: readonly Point2[]): Point2[] {
  const out = [...ring];
  for (let changed = true; changed && out.length > 4;) {
    changed = false;
    for (let i = 0; i < out.length && out.length > 4; i++) {
      const a = out[(i + out.length - 1) % out.length]!, p = out[i]!, b = out[(i + 1) % out.length]!;
      const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      const off = length < 1e-6 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / length;
      if (off < STRAY) {
        out.splice(i--, 1);
        changed = true;
      }
    }
  }
  return out;
}

/** The block a building is drawn as from afar: its simplified outer ring, counter-clockwise. */
export function blockRing(building: MapBuilding): Point2[] {
  const outer = building.rings[0] ?? [];
  if (outer.length <= 4) return [...outer];
  const size = Math.abs(area(outer)), box = rectangle(outer);
  return box && size >= SQUARE * box.size ? box.corners : simplified(outer);
}

/** Draws each building as its block (`ringOf`); `spans` records each one's vertices by its index. */
export function drawBlocks(sink: BackdropSink, facades: FacadeSink, buildings: readonly MapBuilding[], spans: Map<number, TileSpan>,
  ringOf: (building: MapBuilding) => readonly Point2[] = blockRing, city = "amsterdam"): void {
  for (const building of buildings) {
    const ring = ringOf(building);
    if (ring.length < 3) continue;
    const shell = shellOf(building, building, city), { floor, top, seed } = shell, size = Math.abs(area(ring));
    const flats = sink.floats / 6, walls = facades.floats / 10, light = 0.96 + (hashOf(building.index + 1) % 9) / 100;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
      if (length < 1e-6) continue;
      const shade = light * wallLight(dz / length, -dx / length), { bay, code } = facadeWall(shell.style, seed, length, size, shade, false);
      const vertex = (p: Point2, y: number): void =>
        facades.vertex(p[0], y, p[1], shell.wall, shade, Math.hypot(p[0] - a[0], p[1] - a[1]) / bay, y - floor, top - floor, code);
      vertex(a, floor);
      vertex(b, floor);
      vertex(b, top);
      vertex(a, floor);
      vertex(b, top);
      vertex(a, top);
    }
    for (const [a, b, c] of triangulate([ring])) sink.triangle([a[0], top, a[1]], [b[0], top, b[1]], [c[0], top, c[1]], shell.roof);
    spans.set(building.index, [flats, sink.floats / 6, walls, facades.floats / 10]);
  }
}
