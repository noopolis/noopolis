// The far level of a real-city backdrop: every settled building as one plain block with a flat roof at its top (its
// real roof where the city's 3D building model gives one), keeping its courtyard holes. Each ring is simplified inward
// only (convex corners within STRAY of the chord between their neighbours are cut off), so no simplified block ever
// reaches outside its settled footprint into a neighbour.
// Walls still go through the facade shader, which draws a far wall as its windows' average colour, so the whole city
// keeps its look and its lights after dusk when the nearer levels take over.
import type { CityMap, MapBuilding } from "../layout/city-map-data.ts";
import { shaderHeight } from "../layout/surveyed-fronts.ts";
import { simplerRoof } from "../layout/city-map-roof-model.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { TileSpan } from "../../../shared/three/index.ts";
import { facadeWall } from "./city-backdrop-facades.ts";
import { hashOf, triangulate, wallLight, type BackdropSink, type FacadeSink } from "./city-backdrop-sink.ts";
import { drawBuildingPlinth } from "./city-backdrop-terrain.ts";
import { shellOf, type OutlineOf } from "./city-backdrop-buildings.ts";
import { drawRealRoofInSteps, realRoofBreaks, realRoofRun } from "./city-backdrop-real-roofs.ts";
import { plainCovers } from "./city-roof-covers.ts";

// How far an inward-cut corner may stray from the chord between its neighbours, in units (~1 px at HOUSES_FROM),
// and the most of an outer ring's area inward cuts may trim away.
const STRAY = 0.7, MAX_SHRINK = 0.2;
// From afar a real roof is its largest part over the whole footprint when that part covers this share of it, else
// only its parts over the least share given.
const FAR_MAIN = 0.5, FAR_PIECE = 0.2;

const area = (ring: readonly Point2[]): number => {
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i]!, q = ring[(i + 1) % ring.length]!;
    sum += p[0] * q[1] - q[0] * p[1];
  }
  return sum / 2;
};
const turn = (a: Point2, b: Point2, p: Point2): number => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const inTri = (p: Point2, a: Point2, b: Point2, c: Point2): boolean => {
  if (p[0] < Math.min(a[0], b[0], c[0]) - 1e-9 || p[0] > Math.max(a[0], b[0], c[0]) + 1e-9) return false;
  if (p[1] < Math.min(a[1], b[1], c[1]) - 1e-9 || p[1] > Math.max(a[1], b[1], c[1]) + 1e-9) return false;
  const s = turn(a, b, c) >= 0 ? 1 : -1;
  return s * turn(a, b, p) >= -1e-9 && s * turn(b, c, p) >= -1e-9 && s * turn(c, a, p) >= -1e-9;
};
const segCross = (a: Point2, b: Point2, c: Point2, d: Point2): boolean => {
  const d1 = turn(a, b, c), d2 = turn(a, b, d), d3 = turn(c, d, a), d4 = turn(c, d, b);
  return ((d1 > 1e-6 && d2 < -1e-6) || (d1 < -1e-6 && d2 > 1e-6)) && ((d3 > 1e-6 && d4 < -1e-6) || (d3 < -1e-6 && d4 > 1e-6));
};
const dedupe = (ring: readonly Point2[]): Point2[] =>
  ring.filter((p, i) => {
    const prev = ring[(i + ring.length - 1) % ring.length]!;
    return p[0] !== prev[0] || p[1] !== prev[1];
  });
const hasPinch = (ring: readonly Point2[]): boolean => {
  const n = ring.length;
  if (n <= 32) {
    for (let i = 0; i < n; i++) {
      const [x, z] = ring[i]!;
      for (let j = i + 1; j < n; j++) {
        const q = ring[j]!;
        if (q[0] === x && q[1] === z) return true;
      }
    }
    return false;
  }
  const seen = new Set<string>();
  for (const [x, z] of ring) {
    const key = x + "," + z;
    if (seen.has(key)) return true;
    seen.add(key);
  }
  return false;
};

// Cuts corners inward from the solid (to the left of directed edges for both CCW outer rings and CW courtyard holes),
// never expanding outward across a concave notch or into another building.
function shrinkRing(ring: readonly Point2[], otherRings: readonly (readonly Point2[])[], minLen: number, maxCut: number): Point2[] {
  const out = dedupe(ring);
  if (out.length <= minLen || hasPinch(out)) return [...ring];
  let lost = 0;
  for (let changed = true; changed && out.length > minLen;) {
    changed = false;
    for (let i = 0; i < out.length && out.length > minLen; i++) {
      const a = out[(i + out.length - 1) % out.length]!, p = out[i]!, c = out[(i + 1) % out.length]!;
      const dx = c[0] - a[0], dz = c[1] - a[1], length = Math.hypot(dx, dz);
      const off = length < 1e-6 ? Math.hypot(p[0] - a[0], p[1] - a[1]) : Math.abs((p[0] - a[0]) * dz - (p[1] - a[1]) * dx) / length;
      if (off >= STRAY) continue;
      const cr = turn(a, p, c);
      if (cr < -1e-9) continue;
      const cut = cr / 2;
      if (maxCut > 0 && lost + cut > maxCut) continue;
      if (off > 1e-4 && cr > 1e-6 && cutsAcross(a, p, c, out, otherRings)) continue;
      out.splice(i--, 1);
      lost += cut;
      changed = true;
    }
  }
  return out;
}

function cutsAcross(a: Point2, p: Point2, c: Point2, current: readonly Point2[], otherRings: readonly (readonly Point2[])[]): boolean {
  for (const r of [current, ...otherRings]) {
    for (let j = 0; j < r.length; j++) {
      const q = r[j]!, s = r[(j + 1) % r.length]!;
      if (q !== a && q !== p && q !== c && inTri(q, a, p, c)) return true;
      if (q !== a && q !== c && s !== a && s !== c && segCross(a, c, q, s)) return true;
    }
  }
  return false;
}

/** The rings a building is drawn as from afar: its outer ring and courtyard holes, simplified inward only. */
export function blockRings(building: MapBuilding): Point2[][] {
  const outer = building.rings[0] ?? [];
  if (outer.length < 3) return [];
  const outerArea = area(outer);
  if (outerArea <= 0.01) return building.rings.map((ring) => [...ring]);
  return building.rings.map((ring, i) =>
    shrinkRing(ring, building.rings.filter((_, j) => j !== i), i === 0 ? 4 : 3, i === 0 ? outerArea * MAX_SHRINK : 0));
}

/** The simplified outer ring a building is drawn as from afar, counter-clockwise. */
export const blockRing = (building: MapBuilding): Point2[] => blockRings(building)[0] ?? [];

/** Draws each building as its block (`ringsOf`); `spans` records each one's vertices by its index. */
export function* drawBlocksInSteps(sink: BackdropSink, facades: FacadeSink, buildings: readonly MapBuilding[], spans: Map<number, TileSpan>,
  ringsOf: (building: MapBuilding) => readonly (readonly Point2[])[] = blockRings, city = "amsterdam", outlineOf?: OutlineOf, map?: CityMap, fast = false): Generator<void> {
  const elev = map ? cityRailElevation(map) : undefined;
  for (const [i, building] of buildings.entries()) {
    if (i && i % 8 === 0) yield;
    const rings = ringsOf(building), outer = rings[0] ?? [];
    if (outer.length < 3) continue;
    // Fast stand-ins skip decoding surveyed roof geometry so coarse buildings appear on the first frame, then refine once coverage settles.
    const withoutModel = (b: MapBuilding): MapBuilding => { const copy = { ...b }; delete copy.roofModel; return copy; };
    const source = fast && building.roofModel ? withoutModel(building) : building;
    const shell = shellOf(source, outlineOf?.(building) ?? source, city, elev?.buildingCap(building.index)), { floor, top, seed } = shell, size = Math.abs(area(outer));
    const model = !fast && shell.model ? simplerRoof(shell.model, building.rings, FAR_MAIN, FAR_PIECE) : undefined;
    const flats = sink.floats / 6, walls = facades.floats / 10, light = 0.96 + (hashOf(building.index + 1) % 9) / 100;
    for (const ring of rings) {
      for (let i = 0; i < ring.length; i++) {
        const a = ring[i]!, b = ring[(i + 1) % ring.length]!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
        if (length < 1e-6) continue;
        const shade = light * wallLight(dz / length, -dx / length), { bay, code } = facadeWall(shell.style, seed, length, size, shade, false, shell.grid?.bay);
        const vertex = (p: Point2, y: number, roof: number): void =>
          facades.vertex(p[0], y, p[1], shell.wall, shade, Math.hypot(p[0] - a[0], p[1] - a[1]) / bay, shaderHeight(shell.grid, y - floor), shaderHeight(shell.grid, roof - floor), code, shell.wallFinish);
        // Up to the real roof's line where the building has one, else to its top.
        const points = model ? realRoofBreaks(model, a, b) : [a, b];
        for (let k = 0; k + 1 < points.length; k++) {
          const p = points[k]!, r = points[k + 1]!, [hp, hr] = model ? realRoofRun(model, p, r) : [top, top];
          vertex(p, floor, hp);
          vertex(r, floor, hr);
          vertex(r, hr, hr);
          vertex(p, floor, hp);
          vertex(r, hr, hr);
          vertex(p, hp, hp);
        }
      }
    }
    if (map?.hasTerrain) drawBuildingPlinth(facades, rings, floor, seed, map);
    if (model) yield* drawRealRoofInSteps(sink, model, rings, shell.wall, shell.covers ?? plainCovers(shell.roof));
    else for (const [a, b, c] of triangulate(rings)) sink.triangle([a[0], top, a[1]], [b[0], top, b[1]], [c[0], top, c[1]], shell.roof);
    spans.set(building.index, [flats, sink.floats / 6, walls, facades.floats / 10]);
  }
}
