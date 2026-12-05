// The ground of one 192-unit Amsterdam backdrop tile in its layers (amsterdam-ground-layers.ts): the land, the canals
// with the shadow of their quay walls and the stone coping along them, land cover, the ways and their junctions,
// tram track and railway ballast, and a pit of bare earth round each street tree standing in the paving.
import { AMSTERDAM_UNIT, WAY_BRIDGE, WAY_TUNNEL } from "../layout/amsterdam-map-format.ts";
import { BRIDGE_Y, GROUND_Y, WATER_Y, WAY_Y, coverY } from "../layout/amsterdam-map-levels.ts";
import type { AmsterdamMap, MapRail, MapRings } from "../layout/amsterdam-map-data.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { surfaceOf } from "../../../shared/three/ground-shader.ts";
import { ribbonEdges } from "./amsterdam-backdrop-lines.ts";
import { GroundSink } from "./amsterdam-backdrop-sink.ts";
import type { DetailIndex } from "./amsterdam-detail-index.ts";
import {
  BALLAST, COPING, COVER, GROOVE, LAND, LAYERS, Layer, PIT, QUAY_SHADOW, STEEL, TRAM_BED, WATER, type Look,
} from "./amsterdam-ground-layers.ts";
import { drawGroundWays, drawJunctions, type CoverAt, type Junction } from "./amsterdam-ground-ways.ts";

const metres = (m: number): number => m / AMSTERDAM_UNIT;
const QUAY_SHADOW_WIDTH = 0.4, COPING_WIDTH = 0.26, PIT_HALF = 0.32;
// Tram rails lie flush in the street, the railway's ballast on the ground under its raised bed.
const TRAM_Y = WAY_Y + 0.0085, HALF_GAUGE = 1.435 / 2 / AMSTERDAM_UNIT;
const PARK = new Set(["grass", "garden", "trees", "flowerbed", "pitch", "playground"]);

/** What a ground tile draws, by index into the map. */
export interface GroundParts {
  outline: boolean;
  water: readonly number[];
  cover: readonly number[];
  ways: readonly number[];
  rails: readonly number[];
  junctions: readonly Junction[];
  trees: readonly number[];
}

const signedArea = (ring: readonly Point2[]): number => {
  let area = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    area += p[0] * q[1] - q[0] * p[1];
  }
  return area / 2;
};

// A band along a line (closed or not) at an offset, each piece laid along its segment.
function band(sink: GroundSink, layer: number, line: readonly Point2[], half: number, offset: number, y: number, look: Look,
  closed = false): void {
  const [left, right] = ribbonEdges(line, half, offset, closed), points = closed ? [...line, line[0]!] : line;
  for (let i = 0; i + 1 < left.length; i++) {
    const a = points[i] ?? left[i]!, b = points[i + 1] ?? left[i + 1]!, angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const l0 = left[i]!, l1 = left[i + 1]!, r1 = right[i + 1]!, r0 = right[i]!;
    sink.quad(layer, [l0[0], y, l0[1]], [l1[0], y, l1[1]], [r1[0], y, r1[1]], [r0[0], y, r0[1]], look.color, surfaceOf(look.surface, angle));
  }
}

// The water, the shadow of the quay wall on its side of every bank and the coping stones on the bank side.
function canals(sink: GroundSink, water: readonly MapRings[]): void {
  for (const rings of water) {
    sink.polygon(Layer.water, rings, WATER_Y, WATER.color, surfaceOf(WATER.surface));
    rings.forEach((ring, i) => {
      if (ring.length < 3) return;
      // The left of a ring with positive area is its inside; water is inside the outline and outside its islands.
      const inward = (signedArea(ring) > 0) === (i === 0) ? 1 : -1;
      band(sink, Layer.water, ring, QUAY_SHADOW_WIDTH / 2, inward * QUAY_SHADOW_WIDTH / 2, WATER_Y, QUAY_SHADOW, true);
      band(sink, Layer.quay, ring, COPING_WIDTH / 2, -inward * COPING_WIDTH / 2, GROUND_Y + 0.006, COPING, true);
    });
  }
}

// Tram track: a concrete strip with two grooved rails; the railway: its ballast footprint.
function rails(sink: GroundSink, list: readonly MapRail[]): void {
  for (const rail of list) {
    if (rail.kind === "metro" || rail.flags & WAY_TUNNEL || rail.points.length < 2) continue;
    if (rail.kind !== "tram") {
      band(sink, Layer.track, rail.points, metres(2.8), 0, GROUND_Y + 0.006, BALLAST);
      continue;
    }
    const y = TRAM_Y + (rail.flags & WAY_BRIDGE ? BRIDGE_Y - WAY_Y : 0);
    band(sink, Layer.track, rail.points, metres(1.4), 0, y, TRAM_BED);
    for (const side of [1, -1]) {
      band(sink, Layer.paint, rail.points, metres(0.035), side * HALF_GAUGE, y, STEEL);
      band(sink, Layer.paint, rail.points, metres(0.022), side * (HALF_GAUGE - metres(0.055)), y, GROOVE);
    }
  }
}

// A square of bare earth round each street tree, unless it stands in a park or garden or in a building's court.
function pits(sink: GroundSink, trees: readonly Point2[], which: readonly number[], coverAt: CoverAt, detail: DetailIndex): void {
  for (const index of which) {
    const [x, z] = trees[index]!, cover = coverAt(x, z);
    if (cover && PARK.has(cover.kind)) continue;
    if (detail.inBuilding(x, z)) continue;
    const road = detail.nearest(x, z, 4, (items) => items.ways, detail.wayLines);
    const angle = road ? Math.atan2(road.along[1], road.along[0]) : 0, c = Math.cos(angle) * PIT_HALF, s = Math.sin(angle) * PIT_HALF;
    const y = GROUND_Y + 0.03;
    sink.quad(Layer.pit, [x - c + s, y, z - s - c], [x + c + s, y, z + s - c], [x + c - s, y, z + s + c], [x - c - s, y, z - s + c],
      PIT.color, surfaceOf(PIT.surface, angle));
  }
}

/** The ground of one tile. */
export function drawGround(map: AmsterdamMap, detail: DetailIndex, parts: GroundParts, coverAt: CoverAt): { ground: Float32Array; layers: number[] } {
  const sink = new GroundSink(LAYERS);
  if (parts.outline) sink.polygon(Layer.land, [map.outline], GROUND_Y, LAND.color, surfaceOf(LAND.surface));
  canals(sink, parts.water.map((i) => map.water[i]!));
  for (const i of parts.cover) {
    const cover = map.cover[i]!, look = COVER[cover.kind];
    sink.polygon(Layer.cover, cover.rings, coverY(cover.kind), look.color, surfaceOf(look.surface, Math.PI / 4));
  }
  drawGroundWays(sink, detail, parts.ways.map((i) => map.ways[i]!), coverAt);
  drawJunctions(sink, detail, parts.junctions);
  rails(sink, parts.rails.map((i) => map.rails[i]!));
  pits(sink, map.trees, parts.trees, coverAt, detail);
  return sink.result();
}
