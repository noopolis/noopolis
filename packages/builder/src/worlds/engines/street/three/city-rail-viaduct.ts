// General elevated railway viaducts and elevated station platforms drawn into ground tiles (from zoom 0)
// so elevated corridors (e.g. Berlin's Stadtbahn brick viaduct, Tokyo's JR viaducts) always show solid
// structure beneath every train at every zoom level, with zero bytes added to the compiled Simfile.
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y, PLATFORM_OVER_TRACK, TRACK_Y, VIADUCT_DECK_DROP, VIADUCT_DECK_THICK, WATER_Y } from "../layout/city-map-levels.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import { cityRailElevation } from "../layout/city-transit-elevation.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import type { TileSpan } from "../../../shared/three/index.ts";
import { builtPlatform } from "./berlin-friedrichstrasse.ts";
import type { StationModel } from "./berlin-station-model.ts";
import { drawUnlessModel, hallParts, inBase, STATION_MODELS } from "./berlin-station-models.ts";
import { drawHbfMarked, hbfReplacesPlatform, hbfReplacesTrack, markHbfReplaced } from "./berlin-hbf-platforms.ts";
import { berlinViaduct, drawBerlinBridgeSupports, drawBerlinTrackSides } from "./berlin-viaduct.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { rgb, triangulate, wallLight, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import type { DetailIndex } from "./city-detail-index.ts";
import { cityPalette } from "./city-palettes.ts";
import { drawBerlinPlatformOpenings } from "./city-platform-openings.ts";
import { birHakeimRailLine, isParisBirHakeimPlatform } from "./station-place-paris.ts";

const metres = (m: number): number => m / CITY_UNIT;

// Deck half-width (3.3 m each side = 6.6 m total) so parallel tracks merge cleanly into one continuous deck
// and dual-lane offset trains always rest solidly on the viaduct slab with a walkway shoulder.
export const RAIL_VIADUCT_DECK_HALF = metres(3.3);
const DECK_HALF = RAIL_VIADUCT_DECK_HALF;
// Negative cap extends ribbon ends outward in ribbonEdges so consecutive OSM rail ways seal cleanly around bends.
const DECK_CAP = -0.35;
// Overview ballast deck top sits VIADUCT_DECK_DROP below rail heads (detail ballast sits just above at -0.083).
const DECK_DROP = VIADUCT_DECK_DROP;
const PARAPET_TOP = 0.30;
const COPING_H = 0.09;
const SUBDIV_STEP = 12;
const ARCH_BAY = 6.5;

const DECK_BALLAST = rgb("#5d534a");
const DECK_SOFFIT = rgb("#34383e");
const BRICK_WALL = rgb("#8a5440");
const BRICK_PIER = rgb("#734434");
const ARCH_RECESS = rgb("#48362e");
const COPING_STONE = rgb("#c4bcb0");
const PARAPET = rgb("#645e58");
const STEEL_GIRDER = rgb("#414a52");
const STEEL_FLANGE = rgb("#2d3339");
const PIER_STONE = rgb("#8c867c");

interface WaterEntry {
  box: readonly [number, number, number, number];
  rings: readonly (readonly Point2[])[];
}

const waterCache = new WeakMap<CityMap, WaterEntry[]>();

function waterEntries(map: CityMap): readonly WaterEntry[] {
  let list = waterCache.get(map);
  if (!list) {
    list = [];
    for (const rings of map.water) {
      const outer = rings[0];
      if (!outer || outer.length < 3) continue;
      let l = Infinity, r = -Infinity, n = Infinity, f = -Infinity;
      for (const [x, z] of outer) {
        if (x < l) l = x;
        if (x > r) r = x;
        if (z < n) n = z;
        if (z > f) f = z;
      }
      list.push({ box: [l, r, n, f], rings });
    }
    waterCache.set(map, list);
  }
  return list;
}

function railWaterOverlap(entries: readonly WaterEntry[], pts: readonly Point2[]): WaterEntry[] {
  let rl = Infinity, rr = -Infinity, rn = Infinity, rf = -Infinity;
  for (const [x, z] of pts) {
    if (x < rl) rl = x;
    if (x > rr) rr = x;
    if (z < rn) rn = z;
    if (z > rf) rf = z;
  }
  const hit: WaterEntry[] = [];
  for (const w of entries) {
    const [l, r, n, f] = w.box;
    if (rr >= l && rl <= r && rf >= n && rn <= f) hit.push(w);
  }
  return hit;
}

function inWater(entries: readonly WaterEntry[], x: number, z: number): boolean {
  for (const w of entries) {
    const [l, r, n, f] = w.box;
    if (x < l || x > r || z < n || z > f) continue;
    if (!pointInRing([x, z], w.rings[0]!)) continue;
    if (w.rings.slice(1).some((hole) => pointInRing([x, z], hole))) continue;
    return true;
  }
  return false;
}

// Subdivide long rail segments so ramps (e.g. Hauptbahnhof or bridge approaches) follow smooth curves.
function subdivideWithArc(points: readonly Point2[]): { pts: Point2[]; arcs: number[] } {
  const pts: Point2[] = [], arcs: number[] = [];
  let acc = 0;
  for (const p of points) {
    const last = pts.at(-1);
    if (last && last[0] === p[0] && last[1] === p[1]) continue;
    if (last) {
      const len = Math.hypot(p[0] - last[0], p[1] - last[1]);
      const cuts = Math.max(1, Math.ceil(len / SUBDIV_STEP));
      for (let k = 1; k <= cuts; k++) {
        pts.push(k === cuts ? p : [last[0] + (p[0] - last[0]) * (k / cuts), last[1] + (p[1] - last[1]) * (k / cuts)]);
        arcs.push(acc + (len * k) / cuts);
      }
      acc += len;
    } else {
      pts.push(p);
      arcs.push(0);
    }
  }
  return { pts, arcs };
}

function quad(sink: BackdropSink, a: Point3, b: Point3, c: Point3, d: Point3, color: Rgb, light: number): void {
  sink.quad(a, b, c, d, color, light);
}

function drawPier(sink: BackdropSink, x: number, z: number, ux: number, uz: number, nx: number, nz: number, y0: number, y1: number): void {
  const hu = 0.42, hv = 0.36;
  const pt = (du: number, dv: number, y: number): Point3 => [x + ux * du + nx * dv, y, z + uz * du + nz * dv];
  const corners: readonly [number, number][] = [[-hu, -hv], [hu, -hv], [hu, hv], [-hu, hv]];
  for (let i = 0; i < 4; i++) {
    const [a0, b0] = corners[i]!, [a1, b1] = corners[(i + 1) % 4]!;
    const dx = (a1 - a0) * ux + (b1 - b0) * nx, dz = (a1 - a0) * uz + (b1 - b0) * nz;
    const l = Math.hypot(dx, dz) || 1;
    quad(sink, pt(a0, b0, y0), pt(a1, b1, y0), pt(a1, b1, y1), pt(a0, b0, y1), PIER_STONE, wallLight(dz / l, -dx / l));
  }
}

function drawMasonrySide(
  sink: BackdropSink,
  a: Point2,
  b: Point2,
  nx: number,
  nz: number,
  topA: number,
  topB: number,
  botA: number,
  botB: number,
): void {
  const light = wallLight(nx, nz);
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 0.15) return;
  // Taper coping and parapet cleanly to zero as a ramp descends to ground track height.
  const fadeA = Math.max(0, Math.min(1, (topA - (TRACK_Y - DECK_DROP)) / 0.45));
  const fadeB = Math.max(0, Math.min(1, (topB - (TRACK_Y - DECK_DROP)) / 0.45));
  const copA = topA + COPING_H * fadeA, copB = topB + COPING_H * fadeB;
  const parA = topA + PARAPET_TOP * fadeA, parB = topB + PARAPET_TOP * fadeB;

  // Spandrel masonry wall from deck soffit to deck top, plus granite coping band and low parapet.
  quad(sink, [a[0], botA, a[1]], [b[0], botB, b[1]], [b[0], topB, b[1]], [a[0], topA, a[1]], BRICK_WALL, light);
  if (fadeA > 0.02 || fadeB > 0.02) {
    quad(sink, [a[0], topA, a[1]], [b[0], topB, b[1]], [b[0], copB, b[1]], [a[0], copA, a[1]], COPING_STONE, light);
    quad(sink, [a[0], copA, a[1]], [b[0], copB, b[1]], [b[0], parB, b[1]], [a[0], parA, a[1]], PARAPET, light);
    // Parapet top cap facing sky.
    const inX = -nx * 0.16, inZ = -nz * 0.16;
    quad(sink, [a[0], parA, a[1]], [b[0], parB, b[1]], [b[0] + inX, parB, b[1] + inZ], [a[0] + inX, parA, a[1] + inZ], COPING_STONE, 1);
  }

  // Lower masonry arcade with recessed arch bays between solid brick piers down to GROUND_Y
  // (low ramp abutments below arch clearance use a solid masonry retaining wall).
  if (Math.min(botA, botB) <= GROUND_Y + 0.4) {
    if (Math.max(botA, botB) > GROUND_Y + 0.01) {
      quad(sink, [a[0], GROUND_Y, a[1]], [b[0], GROUND_Y, b[1]], [b[0], botB, b[1]], [a[0], botA, a[1]], BRICK_WALL, light);
    }
    return;
  }
  const bays = Math.max(1, Math.round(len / ARCH_BAY));
  const insetX = -nx * 0.18, insetZ = -nz * 0.18;
  for (let k = 0; k < bays; k++) {
    const t0 = k / bays, t1 = (k + 1) / bays;
    const p0x = a[0] + dx * t0, p0z = a[1] + dz * t0;
    const p1x = a[0] + dx * t1, p1z = a[1] + dz * t1;
    const b0 = botA + (botB - botA) * t0, b1 = botA + (botB - botA) * t1;
    if (len / bays < 2.2) {
      quad(sink, [p0x, GROUND_Y, p0z], [p1x, GROUND_Y, p1z], [p1x, b1, p1z], [p0x, b0, p0z], BRICK_WALL, light);
      continue;
    }
    const q0 = t0 + (t1 - t0) * 0.18, q1 = t0 + (t1 - t0) * 0.82;
    const a0x = a[0] + dx * q0, a0z = a[1] + dz * q0;
    const a1x = a[0] + dx * q1, a1z = a[1] + dz * q1;
    const ab0 = botA + (botB - botA) * q0, ab1 = botA + (botB - botA) * q1;
    // Left and right brick piers.
    quad(sink, [p0x, GROUND_Y, p0z], [a0x, GROUND_Y, a0z], [a0x, ab0, a0z], [p0x, b0, p0z], BRICK_PIER, light);
    quad(sink, [a1x, GROUND_Y, a1z], [p1x, GROUND_Y, p1z], [p1x, b1, p1z], [a1x, ab1, a1z], BRICK_PIER, light);
    // Dark recessed arch bay backing set slightly inward.
    quad(
      sink,
      [a0x + insetX, GROUND_Y, a0z + insetZ],
      [a1x + insetX, GROUND_Y, a1z + insetZ],
      [a1x + insetX, ab1 - 0.12, a1z + insetZ],
      [a0x + insetX, ab0 - 0.12, a0z + insetZ],
      ARCH_RECESS, light * 0.85,
    );
    // Upper brick arch lintel above the opening.
    quad(sink, [a0x, ab0 - 0.18, a0z], [a1x, ab1 - 0.18, a1z], [a1x, ab1, a1z], [a0x, ab0, a0z], BRICK_WALL, light);
  }
}

function drawBridgeGirderSide(
  sink: BackdropSink,
  a: Point2,
  b: Point2,
  nx: number,
  nz: number,
  topA: number,
  topB: number,
  botA: number,
  botB: number,
  withPier: boolean,
  pierBaseY: number,
  segIndex: number,
): void {
  const light = wallLight(nx, nz);
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 0.15) return;
  const parA = topA + PARAPET_TOP + 0.08, parB = topB + PARAPET_TOP + 0.08;
  // Riveted dark-steel plate-girder web spanning cleanly over the street or river.
  quad(sink, [a[0], botA - 0.08, a[1]], [b[0], botB - 0.08, b[1]], [b[0], parB, b[1]], [a[0], parA, a[1]], STEEL_GIRDER, light);
  const inX = -nx * 0.18, inZ = -nz * 0.18;
  quad(sink, [a[0], parA, a[1]], [b[0], parB, b[1]], [b[0] + inX, parB, b[1] + inZ], [a[0] + inX, parA, a[1] + inZ], STEEL_FLANGE, 1);
  // Support pier on every second bridge segment so river bridges and steel metro viaducts stand on real piers.
  if (withPier && segIndex % 2 === 0) {
    const ux = dx / len, uz = dz / len;
    const mx = (a[0] + b[0]) / 2 + inX * 2, mz = (a[1] + b[1]) / 2 + inZ * 2;
    drawPier(sink, mx, mz, ux, uz, nx, nz, pierBaseY, (botA + botB) / 2);
  }
}

function drawElevatedPlatform(sink: BackdropSink, map: CityMap, cover: MapCover, platY: number): void {
  const ring = cover.rings[0];
  if (!ring || ring.length < 3) return;
  const d = cityPalette(map.city).detail;
  for (const [a, b, c] of triangulate(cover.rings)) {
    sink.triangle([a[0], platY, a[1]], [b[0], platY, b[1]], [c[0], platY, c[1]], d.platform);
  }
  const bottom = platY - PLATFORM_OVER_TRACK - VIADUCT_DECK_THICK;
  const closed = [...ring, ring[0]!];
  for (let i = 0; i + 1 < closed.length; i++) {
    const a = closed[i]!, b = closed[i + 1]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    quad(sink, [a[0], bottom, a[1]], [b[0], bottom, b[1]], [b[0], platY, b[1]], [a[0], platY, a[1]],
      d.platformSide, wallLight(Math.abs(dz) / len, Math.abs(dx) / len));
  }
  drawBerlinPlatformOpenings(sink, map, cover, platY);
}

/**
 * Draws elevated railway viaduct decks, masonry arches, steel cross-street/river bridges and elevated
 * station platforms owned by one ground tile. No-op for cities without elevated rail corridors.
 */
export function drawRailViaducts(
  sink: BackdropSink,
  map: CityMap,
  railIndices: readonly number[],
  coverIndices: readonly number[],
  detail: DetailIndex,
  spans?: Map<number, TileSpan>,
  detailed = true,
): void {
  const elev = cityRailElevation(map);
  if (!elev.hasElevated) return;

  const berlin = detailed ? berlinViaduct(map, DECK_HALF) : undefined;
  const berlinSides: ((replaced: boolean, own?: StationModel) => void)[] = [];
  // What a station model stands in for: the decks and walls between its own ground floor walls.
  const inside: { model: StationModel; deck: () => void }[] = [];
  const waters = waterEntries(map);
  for (const ri of railIndices) {
    if (!elev.isElevatedRail(ri)) continue;
    const rail = map.rails[ri];
    if (!rail || rail.points.length < 2) continue;
    const mapped = subdivideWithArc(rail.points);
    const hall = birHakeimRailLine(map, { points: mapped.pts, at: mapped.arcs }, [...mapped.pts.keys()]);
    const outside = hall && new Set(hall.segments), pts = hall?.line.points ?? mapped.pts, arcs = hall?.line.at ?? mapped.arcs;
    if (pts.length < 2) continue;
    const nearWater = railWaterOverlap(waters, pts);
    const [left, right] = ribbonEdges(pts, DECK_HALF, 0, false, DECK_CAP);
    const ownSides = berlin && rail.kind !== "metro";
    if (ownSides) {
      const tops = pts.map(([x, z], i) => elev.railYAtArc(ri, arcs[i]!, x, z) - DECK_DROP);
      berlinSides.push((replaced, own) => drawBerlinTrackSides(sink, map, berlin, pts, [left, right], tops,
        ([x, z], [ox, oz]) => !elev.hasOtherElevatedRail(x + ox * (2.5 - DECK_HALF), z + oz * (2.5 - DECK_HALF), 1.5, ri) &&
          !elev.hasOtherElevatedRail(x, z, metres(2.3), ri),
        ([x, z], top) => top > TRACK_Y + 0.02 - DECK_DROP && !elev.inLandmarkDeck(x, z) && hbfReplacesTrack(map, x, z) === replaced && inBase(map.city, [x, z]) === own));
    }
    let replacedFrom = -1;
    const endReplaced = (): void => { if (replacedFrom >= 0) markHbfReplaced(spans, sink, replacedFrom); replacedFrom = -1; };
    for (let i = 0; i + 1 < pts.length; i++) {
      endReplaced();
      if (outside && !outside.has(i)) continue;
      const a = pts[i]!, b = pts[i + 1]!;
      const mx = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2;
      if (elev.inLandmarkDeck(mx, mz)) continue;
      if (hbfReplacesTrack(map, mx, mz)) replacedFrom = sink.floats;
      const ya = elev.railYAtArc(ri, arcs[i]!, a[0], a[1]);
      const yb = elev.railYAtArc(ri, arcs[i + 1]!, b[0], b[1]);
      if (ya <= TRACK_Y + 0.02 && yb <= TRACK_Y + 0.02) continue;
      const topA = ya - DECK_DROP, topB = yb - DECK_DROP;
      const botA = Math.max(GROUND_Y, ya - VIADUCT_DECK_THICK);
      const botB = Math.max(GROUND_Y, yb - VIADUCT_DECK_THICK);
      const l0 = left[i]!, l1 = left[i + 1]!, r1 = right[i + 1]!, r0 = right[i]!;

      // Trackbed deck top and underside soffit (omit soffit once a ramp touches ground).
      const deck = (): void => {
        quad(sink, [l0[0], topA, l0[1]], [l1[0], topB, l1[1]], [r1[0], topB, r1[1]], [r0[0], topA, r0[1]], DECK_BALLAST, 0.96);
        if (botA > GROUND_Y + 0.02 || botB > GROUND_Y + 0.02) {
          quad(sink, [r0[0], botA, r0[1]], [r1[0], botB, r1[1]], [l1[0], botB, l1[1]], [l0[0], botA, l0[1]], DECK_SOFFIT, 0.62);
        }
      };
      const model = inBase(map.city, a);
      if (model && inBase(map.city, b) === model) {
        inside.push({ model, deck });
        continue;
      }
      deck();

      if (ownSides) continue;
      // Outer-edge masonry arch wall or steel bridge girder (skip interior walls between parallel tracks).
      const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      const nx = -dz / len, nz = dx / len;
      let checkedBridge = false, overWater = false, crossesRoad = false;
      const hasBridgeClearance = Math.min(botA, botB) > GROUND_Y + 0.4;

      const steelViaduct = rail.kind === "metro";
      for (const side of [1, -1] as const) {
        if (hall?.inner(mx, mz, nx * side, nz * side)) continue;
        const probeX = mx + nx * side * 2.5, probeZ = mz + nz * side * 2.5;
        if (elev.hasOtherElevatedRail(probeX, probeZ, 1.5, ri)) continue;
        if (hasBridgeClearance && !checkedBridge) {
          checkedBridge = true;
          overWater = nearWater.length > 0 && inWater(nearWater, mx, mz);
          crossesRoad = !overWater && !!detail.nearestRoad(mx, mz, 2.4);
        }
        const edgeA = side > 0 ? l0 : r0;
        const edgeB = side > 0 ? l1 : r1;
        const outNx = nx * side, outNz = nz * side;
        if (hasBridgeClearance && (steelViaduct || overWater || crossesRoad)) {
          drawBridgeGirderSide(sink, edgeA, edgeB, outNx, outNz, topA, topB, botA, botB, overWater || steelViaduct, overWater ? WATER_Y : GROUND_Y, i);
        } else {
          drawMasonrySide(sink, edgeA, edgeB, outNx, outNz, topA, topB, botA, botB);
        }
      }
    }
    endReplaced();
  }
  // What the station model stands in for comes last and in one piece, so it hides as one.
  if (berlin) for (const replaced of [false, true]) drawHbfMarked(spans, sink, replaced, () => {
    drawBerlinBridgeSupports(sink, map, berlin, new Set(railIndices), ([x, z]) => hbfReplacesTrack(map, x, z) === replaced);
    for (const side of berlinSides) side(replaced);
  });
  if (berlin) for (const model of STATION_MODELS) drawUnlessModel(spans, sink, model, () => {
    for (const own of inside) if (own.model === model) own.deck();
    for (const side of berlinSides) side(false, model);
  });

  for (const ci of coverIndices) {
    const cover = map.cover[ci];
    if (!cover || cover.kind !== "platform") continue;
    const platY = elev.platformYAt(cover);
    if (platY === undefined) continue;
    const cx = (cover.box[0] + cover.box[1]) / 2, cz = (cover.box[2] + cover.box[3]) / 2;
    if (elev.inLandmarkDeck(cx, cz)) continue;
    if (isParisBirHakeimPlatform(map, cover)) continue;
    const from = sink.floats;
    for (const part of hallParts(map.city, builtPlatform(cover))) drawUnlessModel(spans, sink, part.inside, () => drawElevatedPlatform(sink, map, part.cover, platY));
    if (hbfReplacesPlatform(map, cover)) markHbfReplaced(spans, sink, from);
  }
}
