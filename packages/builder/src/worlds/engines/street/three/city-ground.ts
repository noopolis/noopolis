// The ground of one 192-unit Amsterdam backdrop tile in its layers (city-ground-layers.ts): the land, the canals
// with the shadow of their quay walls and the stone coping along them, land cover, the ways and their junctions,
// tram track and railway ballast, and a pit of bare earth round each street tree standing in the paving.
import { finishSteps, type WorkSteps } from "../../../core/index.ts";
import { CITY_UNIT, WAY_BRIDGE, WAY_TUNNEL } from "../layout/city-map-format.ts";
import { BRIDGE_Y, GROUND_Y, TRACK_Y, WATER_Y, WAY_Y, coverY } from "../layout/city-map-levels.ts";
import type { CityMap, MapRail, MapRings } from "../layout/city-map-data.ts";
import { boxesOverlap, pointInBox } from "../layout/city-map-clip.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import { waterLevel } from "../layout/city-canal-level.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { Surface, surfaceOf } from "../../../shared/three/index.ts";
import { exposedBank } from "./city-quay-walls.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { GroundSink } from "./city-backdrop-sink.ts";
import type { DetailIndex } from "./city-detail-index.ts";
import {
  groundPalette, LAYERS, Layer, type GroundPalette, type Look,
} from "./city-ground-layers.ts";
import { drawTerrainLandInSteps, drawTerrainPolygon, terrainLayerLift } from "./city-backdrop-terrain.ts";
import { drapeInSteps } from "./city-terrain-streets.ts";
import { drawSmoothJunctions } from "./city-ground-junctions.ts";
import { drawGroundWaysInSteps, type CoverAt, type Junction } from "./city-ground-ways.ts";
import { drawCoversOnLandInSteps } from "./city-ground-covers.ts";
import { cutWalksInSteps, type RoadCover } from "./city-ground-walk-cut.ts";
import { drawYardGroundInSteps } from "./city-yards-draw.ts";
import { drawnRailPoints } from "../layout/city-rail-drawn.ts";
import { realDoral } from "./doral-look.ts";

const metres = (m: number): number => m / CITY_UNIT;
const QUAY_SHADOW_WIDTH = 0.4, COPING_WIDTH = 0.26, PIT_HALF = 0.32;
// Tram rails lie flush in the street, the railway's ballast on the ground under its raised bed.
const TRAM_Y = WAY_Y + 0.0085, HALF_GAUGE = 1.435 / 2 / CITY_UNIT;
const PARK = new Set(["grass", "garden", "trees", "flowerbed", "pitch", "playground"]);

/** What a ground tile draws, by index into the map. */
export interface GroundParts {
  outline: boolean;
  terrainBox?: readonly [number, number, number, number];
  water: readonly number[];
  cover: readonly number[];
  yardPatches?: readonly number[];
  ways: readonly number[];
  rails: readonly number[];
  junctions: readonly Junction[];
  trees: readonly number[];
  // Every carriageway's ground, for cities whose raised walks are cut at it.
  roads?: RoadCover;
  // Whether every tile a cover touches draws its own part of it, on its own land.
  coversOnLand?: boolean;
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
  closed = false, elev?: (x: number, z: number) => number, keep?: (a: Point2, b: Point2) => boolean): void {
  const [left, right] = ribbonEdges(line, half, offset, closed), points = closed ? [...line, line[0]!] : line;
  const h = (p: Point2): number => y + (elev ? elev(p[0], p[1]) : 0);
  for (let i = 0; i + 1 < left.length; i++) {
    const a = points[i] ?? left[i]!, b = points[i + 1] ?? left[i + 1]!, angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (keep && !keep(a, b)) continue;
    const l0 = left[i]!, l1 = left[i + 1]!, r1 = right[i + 1]!, r0 = right[i]!;
    sink.quad(layer, [l0[0], h(l0), l0[1]], [l1[0], h(l1), l1[1]], [r1[0], h(r1), r1[1]], [r0[0], h(r0), r0[1]], look.color, surfaceOf(look.surface, angle));
  }
}

// The water, the shadow of the quay wall on its side of every bank and the coping stones on the bank side.
function canals(sink: GroundSink, water: readonly MapRings[], palette: GroundPalette, map: CityMap): void {
  const elev = map.hasTerrain ? (x: number, z: number): number => map.groundOffset(x, z) + terrainLayerLift(Layer.quay) : undefined;
  const level = map.hasTerrain ? WATER_Y : waterLevel(map.city);
  // A clipped river polygon closes beyond the city. That cut across the
  // channel is neither a quay nor a bank casting a shadow on the water.
  const bank = map.horizon?.river ? (a: Point2, b: Point2) => pointInBox(a, map.bounds) && pointInBox(b, map.bounds) : undefined;
  for (const rings of water) {
    sink.polygon(Layer.water, rings, level, palette.water.color, surfaceOf(palette.water.surface));
    rings.forEach((ring, i) => {
      if (ring.length < 3) return;
      // The left of a ring with positive area is its inside; water is inside the outline and outside its islands.
      const inward = (signedArea(ring) > 0) === (i === 0) ? 1 : -1;
      band(sink, Layer.water, ring, QUAY_SHADOW_WIDTH / 2, inward * QUAY_SHADOW_WIDTH / 2, level, palette.quayShadow, true, undefined, bank);
      if (!realDoral(map.city)) band(sink, Layer.quay, ring, COPING_WIDTH / 2, -inward * COPING_WIDTH / 2, GROUND_Y + 0.006, palette.coping, true, elev,
        level < WATER_Y ? (a, b) => exposedBank(map, a, b, inward) : bank);
    });
  }
}

// Tram track: a concrete strip with two grooved rails; the railway: its ballast footprint (ground rails only).
function rails(sink: GroundSink, map: CityMap, railIndices: readonly number[], palette: GroundPalette): void {
  const elev = cityRailElevation(map);
  for (const idx of railIndices) {
    const rail: MapRail = map.rails[idx]!;
    if ((rail.flags & WAY_TUNNEL) || rail.points.length < 2) continue;
    if (rail.kind !== "tram") {
      if (elev.isElevatedRail(idx)) {
        if (!elev.isRampRail(idx)) continue;
        // On a ramping rail, draw ground ballast only along sub-segments already down at ground height.
        const pts = rail.points;
        let run: Point2[] = [];
        const flush = (): void => {
          if (run.length >= 2) band(sink, Layer.track, run, metres(2.8), 0, GROUND_Y + 0.006, palette.ballast);
          run = [];
        };
        for (let k = 0; k + 1 < pts.length; k++) {
          const a = pts[k]!, b = pts[k + 1]!;
          const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
          const cuts = Math.max(1, Math.ceil(segLen / 12));
          for (let c = 0; c < cuts; c++) {
            const p0: Point2 = c === 0 ? a : [a[0] + (b[0] - a[0]) * (c / cuts), a[1] + (b[1] - a[1]) * (c / cuts)];
            const p1: Point2 = c + 1 === cuts ? b : [a[0] + (b[0] - a[0]) * ((c + 1) / cuts), a[1] + (b[1] - a[1]) * ((c + 1) / cuts)];
            const mx = (p0[0] + p1[0]) / 2, mz = (p0[1] + p1[1]) / 2;
            if (elev.railYAt(idx, mx, mz) <= TRACK_Y + 0.02) {
              if (!run.length) run.push(p0);
              run.push(p1);
            } else {
              flush();
            }
          }
        }
        flush();
        continue;
      }
      band(sink, Layer.track, rail.points, metres(2.8), 0, GROUND_Y + 0.006, palette.ballast);
      continue;
    }
    const y = TRAM_Y + (rail.flags & WAY_BRIDGE ? BRIDGE_Y - WAY_Y : 0), line = drawnRailPoints(map.rails, rail);
    band(sink, Layer.track, line, metres(1.4), 0, y, palette.tramBed);
    for (const side of [1, -1]) {
      band(sink, Layer.paint, line, metres(0.035), side * HALF_GAUGE, y, palette.steel);
      band(sink, Layer.paint, line, metres(0.022), side * (HALF_GAUGE - metres(0.055)), y, palette.groove);
    }
  }
}

// A square of bare earth round each street tree, unless it stands in a park or garden or in a building's court.
function pits(sink: GroundSink, map: CityMap, which: readonly number[], coverAt: CoverAt, detail: DetailIndex,
  palette: GroundPalette): void {
  const lift = map.hasTerrain ? terrainLayerLift(Layer.pit) : 0;
  for (const index of which) {
    const [x, z] = map.trees[index]!, cover = coverAt(x, z);
    if (cover && PARK.has(cover.kind)) continue;
    if (detail.inBuilding(x, z)) continue;
    const road = detail.nearestRoad(x, z, 4);
    const angle = road ? Math.atan2(road.along[1], road.along[0]) : 0, c = Math.cos(angle) * PIT_HALF, s = Math.sin(angle) * PIT_HALF;
    const y = GROUND_Y + 0.03 + lift + map.groundOffset(x, z);
    if (palette.sidewalk.surface === Surface.vereda) {
      const rim = 1.16, east = c * rim, south = s * rim;
      sink.quad(Layer.pit, [x - east + south, y - .005, z - south - east], [x + east + south, y - .005, z + south - east],
        [x + east - south, y - .005, z + south + east], [x - east - south, y - .005, z - south + east],
        palette.kerb.color, surfaceOf(Surface.kerb, angle));
    }
    sink.quad(Layer.pit, [x - c + s, y, z - s - c], [x + c + s, y, z + s - c], [x + c - s, y, z + s + c], [x - c - s, y, z - s + c],
      palette.pit.color, surfaceOf(palette.pit.surface, angle));
  }
}

/** The ground of one tile. */
export function drawGround(map: CityMap, detail: DetailIndex, parts: GroundParts, coverAt: CoverAt): { ground: Float32Array; layers: number[] } {
  return finishSteps(drawGroundInSteps(map, detail, parts, coverAt));
}

/** The ground of one tile, built across yielded steps so terrain tiles stay inside a frame's time slice. */
export function* drawGroundInSteps(map: CityMap, detail: DetailIndex, parts: GroundParts, coverAt: CoverAt): WorkSteps<{ ground: Float32Array; layers: number[] }> {
  const sink = new GroundSink(LAYERS, 1 << 14, map.hasTerrain ? map.groundNormal : undefined);
  const palette = groundPalette(map.city), elev = cityRailElevation(map);
  if (parts.terrainBox) {
    let wayBoxes: [number, number, number, number][] | undefined;
    if (!parts.roads && parts.ways.length) {
      wayBoxes = [];
      for (const wi of parts.ways) {
        const w = map.ways[wi]!;
        if (w.flags & WAY_TUNNEL) continue;
        const pad = (w.width ?? 3) / 2 + 1.5;
        for (let k = 0; k + 1 < w.points.length; k++) {
          const a = w.points[k]!, b = w.points[k + 1]!;
          wayBoxes.push([Math.min(a[0], b[0]) - pad, Math.max(a[0], b[0]) + pad, Math.min(a[1], b[1]) - pad, Math.max(a[1], b[1]) + pad]);
        }
      }
    }
    const onStreet = (box: [number, number, number, number]): boolean =>
      !!parts.roads?.meets(box) || (!!wayBoxes && wayBoxes.some((wb) => boxesOverlap(wb, box)));
    const onSquare = parts.coversOnLand
      ? (box: [number, number, number, number]): boolean =>
        parts.cover.some((i) => (map.cover[i]!.kind === "square" || !!map.cover[i]!.name) && boxesOverlap(map.cover[i]!.box, box))
      : undefined;
    yield* drawTerrainLandInSteps(sink, Layer.land, map, parts.terrainBox, palette.land, undefined,
      (box) => onStreet(box) || (!!parts.coversOnLand && parts.cover.some((i) => boxesOverlap(map.cover[i]!.box, box))),
      (box) => onStreet(box) || !!onSquare?.(box));
  } else if (parts.outline) {
    if (map.hasTerrain) yield* drawTerrainLandInSteps(sink, Layer.land, map, map.bounds, palette.land);
    else sink.polygon(Layer.land, [map.outline], GROUND_Y, palette.land.color, surfaceOf(palette.land.surface));
  }
  yield;
  canals(sink, parts.water.map((i) => map.water[i]!), palette, map);
  if (parts.yardPatches?.length) yield* drawYardGroundInSteps(sink, map, parts.yardPatches);
  let covers = 0;
  const lying = parts.cover.map((i) => map.cover[i]!).filter((cover) => cover.kind !== "platform" || elev.platformYAt(cover) === undefined);
  if (parts.coversOnLand) yield* drawCoversOnLandInSteps(sink, lying, palette, map);
  else for (const cover of lying) {
    const look = palette.cover[cover.kind];
    if (map.hasTerrain) drawTerrainPolygon(sink, Layer.cover, cover.rings, coverY(cover.kind), look.color, surfaceOf(look.surface, Math.PI / 4), map);
    else sink.polygon(Layer.cover, cover.rings, coverY(cover.kind), look.color, surfaceOf(look.surface, Math.PI / 4));
    if (++covers % 10 === 0) yield;
  }
  yield;
  yield* drawGroundWaysInSteps(sink, detail, parts.ways.map((i) => map.ways[i]!), coverAt, palette, map);
  yield;
  yield* drawSmoothJunctions(sink, detail, parts.junctions, palette, map);
  yield;
  if (parts.roads) yield* cutWalksInSteps(sink, parts.roads);
  if (map.hasTerrain) yield* drapeInSteps(sink, [Layer.quay, Layer.path, Layer.sidewalk, Layer.kerb, Layer.minor, Layer.main], map);
  rails(sink, map, parts.rails, palette);
  if (!realDoral(map.city)) pits(sink, map, parts.trees, coverAt, detail, palette);
  return sink.result();
}
