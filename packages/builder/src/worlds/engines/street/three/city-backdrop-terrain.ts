// 3D terrain mesh, subdivided cover polygons, arched bridge heights and hillside retaining substructures
// for real-city maps that carry DEM elevation data (map.hasTerrain === true). Flat cities never invoke these.
import { CITY_UNIT, WAY_BRIDGE } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import type { CityMap, MapBox, MapWay } from "../layout/city-map-data.ts";
import { bridgeOffset, subdivideTriangle } from "../layout/city-map-terrain.ts";
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { surfaceOf } from "../../../shared/three/ground-shader.ts";
import { FacadeStyle, packFacade } from "../../../shared/three/facade-shader.ts";
import { rgb, triangulate, wallLight, type BackdropSink, type FacadeSink, type GroundSink, type Rgb } from "./city-backdrop-sink.ts";
import type { Look } from "./city-ground-layers.ts";

const PLINTH_STONE: Rgb = rgb("#9d917e");
const LAND_STEP = 12;
const COVER_STEP = 8;

/** Small monotonic vertical lift per ground layer on 3D terrain so depth testing resolves overlaps cleanly without z-fighting. */
export const terrainLayerLift = (layer: number): number => 0.02 + layer * 0.009;

/** Ground elevation offset for a point along a way: smooth arched deck for bridges, DEM terrain height elsewhere. */
export function wayOffsetAt(way: MapWay, x: number, z: number, tAlongWay: number, map: CityMap): number {
  if (!map.hasTerrain) return 0;
  if ((way.flags & WAY_BRIDGE) && way.points.length >= 2) {
    return bridgeOffset(way.points[0]!, way.points.at(-1)!, tAlongWay, map.groundOffset, 0.55);
  }
  return map.groundOffset(x, z);
}

/** Subdivided terrain land mesh inside `box` (clamped to map.bounds), lifted to GROUND_Y + groundOffset(x, z). */
export function drawTerrainLand(sink: GroundSink, layer: number, map: CityMap, box: MapBox, look: Look, step = LAND_STEP): void {
  const [bl, br, bn, bf] = map.bounds;
  const l = Math.max(bl, box[0]), r = Math.min(br, box[1]);
  const n = Math.max(bn, box[2]), f = Math.min(bf, box[3]);
  if (r <= l || f <= n) return;
  const cols = Math.max(1, Math.ceil((r - l) / step));
  const rows = Math.max(1, Math.ceil((f - n) / step));
  const dx = (r - l) / cols, dz = (f - n) / rows;
  const surface = surfaceOf(look.surface);
  for (let row = 0; row < rows; row++) {
    const z0 = n + row * dz, z1 = n + (row + 1) * dz;
    for (let col = 0; col < cols; col++) {
      const x0 = l + col * dx, x1 = l + (col + 1) * dx;
      const y00 = GROUND_Y + map.groundOffset(x0, z0);
      const y10 = GROUND_Y + map.groundOffset(x1, z0);
      const y11 = GROUND_Y + map.groundOffset(x1, z1);
      const y01 = GROUND_Y + map.groundOffset(x0, z1);
      sink.quad(layer, [x0, y00, z0], [x1, y10, z0], [x1, y11, z1], [x0, y01, z1], look.color, surface);
    }
  }
}

/** Coarse subdivided fallback terrain mesh into a BackdropSink (used for the initial land surface & weather height). */
export function drawTerrainFallbackLand(sink: BackdropSink, map: CityMap, color: Rgb, step = 20): void {
  const [l, r, n, f] = map.bounds;
  const cols = Math.max(1, Math.ceil((r - l) / step));
  const rows = Math.max(1, Math.ceil((f - n) / step));
  const dx = (r - l) / cols, dz = (f - n) / rows;
  for (let row = 0; row < rows; row++) {
    const z0 = n + row * dz, z1 = n + (row + 1) * dz;
    for (let col = 0; col < cols; col++) {
      const x0 = l + col * dx, x1 = l + (col + 1) * dx;
      sink.quad(
        [x0, GROUND_Y + map.groundOffset(x0, z0), z0],
        [x1, GROUND_Y + map.groundOffset(x1, z0), z0],
        [x1, GROUND_Y + map.groundOffset(x1, z1), z1],
        [x0, GROUND_Y + map.groundOffset(x0, z1), z1],
        color,
      );
    }
  }
}

/** Draws a polygon with holes subdivided onto the 3D terrain surface so large squares and gardens hug hills cleanly. */
export function drawTerrainPolygon(
  sink: GroundSink,
  layer: number,
  rings: readonly (readonly Point2[])[],
  baseY: number,
  color: Rgb,
  surface: number,
  map: CityMap,
): void {
  const lift = terrainLayerLift(layer);
  const tris: [Point2, Point2, Point2][] = [];
  for (const [a, b, c] of triangulate(rings)) subdivideTriangle(a, b, c, COVER_STEP, tris);
  for (const [a, b, c] of tris) {
    sink.triangle(
      layer,
      [a[0], baseY + lift + map.groundOffset(a[0], a[1]), a[1]],
      [b[0], baseY + lift + map.groundOffset(b[0], b[1]), b[1]],
      [c[0], baseY + lift + map.groundOffset(c[0], c[1]), c[1]],
      color,
      surface,
    );
  }
}

/** Draws blank masonry retaining substructure walls down from a hillside building's floor to the sloping ground below. */
export function drawBuildingPlinth(
  facades: FacadeSink,
  rings: readonly (readonly Point2[])[],
  floor: number,
  seed: number,
  map: CityMap,
  color: Rgb = PLINTH_STONE,
): void {
  if (!map.hasTerrain) return;
  const bury = 0.5 / CITY_UNIT;
  const outer = rings[0];
  if (!outer || outer.length < 3) return;
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i]!, b = outer[(i + 1) % outer.length]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 1e-6) continue;
    const ga = GROUND_Y + map.groundOffset(a[0], a[1]) - bury;
    const gb = GROUND_Y + map.groundOffset(b[0], b[1]) - bury;
    if (ga >= floor - 0.02 && gb >= floor - 0.02) continue;
    const loA = Math.min(ga, floor), loB = Math.min(gb, floor);
    const shade = 0.88 * wallLight(dz / len, -dx / len);
    const code = packFacade({ seed, style: FacadeStyle.blank, red: false, bay: 1, shade });
    const v = (p: Point2, y: number): void => facades.vertex(p[0], y, p[1], color, shade, 0, 0, floor - loA, code);
    v(a, loA); v(b, loB); v(b, floor);
    v(a, loA); v(b, floor); v(a, floor);
  }
}
