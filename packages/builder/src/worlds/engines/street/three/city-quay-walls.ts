// Where a city's canals lie below its streets (city-canal-level.ts), the brick quay walls down to the water and the
// brick arches the bridges stand on over it, drawn in a ground tile's six-float vertices so they show at every zoom and
// cast their shadows. A wall stands along each edge of the water with land behind it, weathered dark where the water
// laps it and capped by the stone the coping lies on; an arch has a face on either side of its deck, from its curved
// underside up to the deck, and the curved underside itself.
import type { Point2 } from "../../../shared/layout/index.ts";
import { archLift, bridgeArches, onWater, type BridgeArch } from "../layout/city-bridge-arches.ts";
import { waterLevel } from "../layout/city-canal-level.ts";
import type { CityMap, MapRings } from "../layout/city-map-data.ts";
import { BRIDGE_Y, GROUND_Y, WATER_Y } from "../layout/city-map-levels.ts";
import { rgb, wallLight, type BackdropSink, type Rgb } from "./city-backdrop-sink.ts";
import { onBridgeDeck } from "../layout/city-bridge-decks.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";

const STEEL = rgb("#475753");
const BRICK = rgb("#7a4334"), STAIN = rgb("#3a3a2e"), STONE = rgb("#a19c93"), ARCH = rgb("#6f3c2e"), SOFFIT = rgb("#4a2a22");
// The wall's top, at the coping (city-ground.ts), the stone band under it, how far under the water the wall reaches and
// the wall darkens from the stone down to the water's weathering.
const TOP = GROUND_Y + 0.006, STONE_BAND = 0.08, FOOT = 0.03;
// How far behind a wall the land is looked for: another water area there means no wall (two areas meeting mid-canal).
const PROBE = 0.3;

const signedArea = (ring: readonly Point2[]): number => {
  let area = 0;
  for (let i = 0; i < ring.length; i++) area += ring[i]![0] * ring[(i + 1) % ring.length]![1] - ring[(i + 1) % ring.length]![0] * ring[i]![1];
  return area / 2;
};

// A vertical face from a to b, its colour from `low` at the bottom to `high` at the top.
function face(sink: BackdropSink, a: Point2, b: Point2, bottom: number, top: number, low: Rgb, high: Rgb, light: number): void {
  sink.vertex(a[0], bottom, a[1], low, light);
  sink.vertex(b[0], bottom, b[1], low, light);
  sink.vertex(b[0], top, b[1], high, light);
  sink.vertex(a[0], bottom, a[1], low, light);
  sink.vertex(b[0], top, b[1], high, light);
  sink.vertex(a[0], top, a[1], high, light);
}

/** The coping stops at a crossing. Water polygons also meet mid-channel and trace the piers. */
export function exposedBank(map: CityMap, a: Point2, b: Point2, inward: number): boolean {
  const x = (a[0] + b[0]) / 2, z = (a[1] + b[1]) / 2, dx = b[0] - a[0], dz = b[1] - a[1];
  const scale = inward * PROBE / (Math.hypot(dx, dz) || 1);
  return !onBridgeDeck(map, x, z) && !onWater(map, x + dz * scale, z - dx * scale);
}

/** Each edge of the given water areas with land behind it (a quay), with the unit normal pointing out over the water,
 *  for a city whose water lies below its streets; none for any other. */
export function* quayEdges(map: CityMap, water: readonly MapRings[]): Generator<[a: Point2, b: Point2, nx: number, nz: number]> {
  if (map.hasTerrain || waterLevel(map.city) >= WATER_Y) return;
  for (const rings of water)
    for (const [r, ring] of rings.entries()) {
      if (ring.length < 3) continue;
      // Water lies to the left of an outline running anticlockwise and to the right of an island's.
      const inward = (signedArea(ring) > 0) === (r === 0) ? 1 : -1;
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!, b = ring[(i + 1) % ring.length]!, dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
        if (len < 1e-4) continue;
        const nx = -dz / len * inward, nz = dx / len * inward, mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
        if (!onWater(map, mx - nx * PROBE, mz - nz * PROBE)) yield [a, b, nx, nz];
      }
    }
}

/** The quay walls round the given water areas, for a city whose water lies below its streets. */
export function drawQuayWalls(sink: BackdropSink, map: CityMap, water: readonly MapRings[]): void {
  const bottom = waterLevel(map.city) - FOOT, band = TOP - STONE_BAND;
  for (const [a, b, nx, nz] of quayEdges(map, water)) {
    const light = wallLight(nx, nz);
    face(sink, a, b, bottom, band, STAIN, BRICK, light);
    face(sink, a, b, band, TOP, STONE, STONE, light);
  }
}

/** The arches under the given bridge ways, for a city whose water lies below its streets. */
export function drawBridgeArches(sink: BackdropSink, map: CityMap, ways: readonly number[]): void {
  const level = waterLevel(map.city);
  if (map.hasTerrain || level >= WATER_Y || !ways.length) return;
  const wanted = new Set(ways);
  for (const arch of bridgeArches(map, level)) if (wanted.has(arch.way)) drawArch(sink, arch);
}

function drawArch(sink: BackdropSink, arch: BridgeArch): void {
  const { points, along, half, water } = arch, total = along.at(-1)!, [left, right] = ribbonEdges(points, half, 0);
  const under = (i: number): number => water + archLift(arch, along[i]! / total);
  for (let i = 0; i + 1 < points.length; i++) {
    const dx = points[i + 1]![0] - points[i]![0], dz = points[i + 1]![1] - points[i]![1], len = Math.hypot(dx, dz) || 1;
    for (const [edge, side] of [[left, 1], [right, -1]] as const) {
      const a = edge[i]!, b = edge[i + 1]!, light = wallLight(-dz / len * side, dx / len * side);
      sink.quad([a[0], under(i), a[1]], [b[0], under(i + 1), b[1]], [b[0], BRIDGE_Y, b[1]], [a[0], BRIDGE_Y, a[1]], arch.flat ? STEEL : ARCH, light);
    }
    const l0 = left[i]!, l1 = left[i + 1]!, r0 = right[i]!, r1 = right[i + 1]!;
    sink.quad([l0[0], under(i), l0[1]], [l1[0], under(i + 1), l1[1]], [r1[0], under(i + 1), r1[1]], [r0[0], under(i), r0[1]], arch.flat ? STEEL : SOFFIT, 0.8);
  }
}
