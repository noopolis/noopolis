// Draws a city's baked real-data yards (city-map-yards.ts):
// - Ground patches (lawns, planted beds, wood decks, brick terraces, stone patios, gravel paths, mulch) into Layer.cover
// - 3D backyard structures (sheds, garden houses, rear extensions, brick walls, wood/metal fences, hedges, low evergreen shrubs) into house tiles.
import { orientedBox, type Point2 } from "../../../shared/layout/index.ts";
import { Surface, surfaceOf, type SurfaceId } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { detailedYards, yardsOf } from "../layout/city-yards-detailed.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import type { YardDivider, YardPatch, YardRgb, YardShed, YardShrub, YardSurface } from "../layout/city-map-yards.ts";
import { ribbonEdges } from "./city-backdrop-lines.ts";
import { hashOf, rgb, wallLight, type BackdropSink, type GroundSink } from "./city-backdrop-sink.ts";
import { drawTerrainPolygon } from "./city-backdrop-terrain.ts";
import { beam, edgeFace, stripPiece } from "./city-detail-parts.ts";
import { Layer } from "./city-ground-layers.ts";
import { drawDetailedDivider, drawGardenHouse, isExtension } from "./city-yards-detailed-draw.ts";

const YARD_SURFACE_ID: Readonly<Record<YardSurface, SurfaceId>> = {
  lawn: Surface.grass,
  bed: Surface.bed,
  deck: Surface.planks,
  brick: Surface.clinker,
  stone: Surface.tiles,
  gravel: Surface.gravel,
  woods: Surface.woods,
};

// In the Detailed look a surface leans to the colour it has in the sun on the air pictures: the baked one keeps the
// shadow of the houses, which falls on it once more.
const SUNLIT: Readonly<Partial<Record<YardSurface, YardRgb>>> = { stone: rgb("#8d897f"), gravel: rgb("#7d7262") };
const GREEN = 0.8;
const sunlit = ({ surface, color }: YardPatch): YardRgb => {
  const to = SUNLIT[surface];
  if (to) return [color[0] * 0.35 + to[0] * 0.65, color[1] * 0.35 + to[1] * 0.65, color[2] * 0.35 + to[2] * 0.65];
  return surface === "lawn" || surface === "bed" || surface === "woods" ? scaleRgb(color, GREEN) : color;
};

const COPING_COLOR = rgb("#9e968b");
const GLASS_FRAME = rgb("#2c3236");
const GLASS_PANE = rgb("#3f505a");
const IRON_DARK = rgb("#2c302e");

const scaleRgb = ([r, g, b]: YardRgb, k: number): YardRgb => [
  Math.max(0, Math.min(1, r * k)),
  Math.max(0, Math.min(1, g * k)),
  Math.max(0, Math.min(1, b * k)),
];

const tintRgb = ([r, g, b]: YardRgb, seed: number, spread = 0.06): YardRgb => {
  const k = 1 + ((hashOf(seed) % 1000) / 500 - 1) * spread;
  return scaleRgb([r, g, b], k);
};

/** Draws a ground tile's yard base patches first, then sub-patches, inside Layer.cover before map.cover. */
export function* drawYardGroundInSteps(sink: GroundSink, map: CityMap, patchIndices: readonly number[]): Generator<void> {
  const yards = yardsOf(map);
  if (!yards || !patchIndices.length) return;
  const bases: YardPatch[] = [];
  const subs: YardPatch[] = [], detailed = detailedYards(map);
  for (const idx of patchIndices) {
    const p = yards.patches[idx];
    if (!p) continue;
    if (p.role === 2) subs.push(p);
    else bases.push(p);
  }
  let drawn = 0;
  const emit = (patch: YardPatch, lift: number): void => {
    const surface = surfaceOf(YARD_SURFACE_ID[patch.surface], patch.angle);
    const y = GROUND_Y + lift, color = detailed ? sunlit(patch) : patch.color;
    if (map.hasTerrain) drawTerrainPolygon(sink, Layer.cover, patch.rings, y, color, surface, map);
    else sink.polygon(Layer.cover, patch.rings, y, color, surface);
  };
  for (const p of bases) {
    emit(p, 0.002);
    if (++drawn % 60 === 0) yield;
  }
  for (const p of subs) {
    emit(p, 0.0035);
    if (++drawn % 60 === 0) yield;
  }
}

/** Synchronous helper for tests and callers outside streamed tile steps. */
export function drawYardGround(sink: GroundSink, map: CityMap, patchIndices: readonly number[]): void {
  const steps = drawYardGroundInSteps(sink, map, patchIndices);
  while (!steps.next().done) { /* finish */ }
}

function drawWallQuad(sink: BackdropSink, a: Point2, b: Point2, y0: number, y1: number, color: YardRgb): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
  if (len < 1e-4) return;
  const light = wallLight(-dz / len, dx / len);
  sink.quad([a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]], color, light);
}

function drawShed(sink: BackdropSink, shed: YardShed, groundLift: number, seed: number): void {
  const ring = shed.ring;
  if (ring.length < 3) return;
  const y0 = GROUND_Y + groundLift;
  const wallTop = y0 + (shed.roof === "pitched" ? shed.height * 0.74 : shed.height);
  const wallColor = tintRgb(shed.wallColor, seed, 0.05);
  const roofColor = tintRgb(shed.roofColor, seed + 17, 0.04);

  for (let i = 0; i < ring.length; i++) {
    const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
    drawWallQuad(sink, a, b, y0, wallTop, wallColor);
  }

  if (shed.roof === "glass") {
    const ridgeY = y0 + shed.height + 0.12;
    const [cx, cz] = shed.centre;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      sink.triangle([a[0], wallTop, a[1]], [b[0], wallTop, b[1]], [cx, ridgeY, cz], GLASS_PANE, 0.96);
      beam(sink, [a[0], wallTop, a[1]], [cx, ridgeY, cz], 0.018, GLASS_FRAME);
      beam(sink, [a[0], wallTop, a[1]], [b[0], wallTop, b[1]], 0.022, GLASS_FRAME);
    }
    return;
  }

  if (shed.roof === "pitched") {
    const obb = orientedBox(ring);
    const axis = obb.u, side = obb.v;
    const u0 = obb.lo[0], u1 = obb.hi[0], vMid = (obb.lo[1] + obb.hi[1]) * 0.5;
    const v0 = obb.lo[1], v1 = obb.hi[1];
    const pt = (u: number, v: number): Point2 => [axis[0] * u + side[0] * v, axis[1] * u + side[1] * v];
    const r0 = pt(u0, vMid), r1 = pt(u1, vMid);
    const c00 = pt(u0, v0), c10 = pt(u1, v0), c11 = pt(u1, v1), c01 = pt(u0, v1);
    const ridgeY = y0 + shed.height;
    const lightA = 0.88 + 0.08 * side[1], lightB = 0.88 - 0.08 * side[1];
    sink.quad([c00[0], wallTop, c00[1]], [c10[0], wallTop, c10[1]], [r1[0], ridgeY, r1[1]], [r0[0], ridgeY, r0[1]], roofColor, lightA);
    sink.quad([c11[0], wallTop, c11[1]], [c01[0], wallTop, c01[1]], [r0[0], ridgeY, r0[1]], [r1[0], ridgeY, r1[1]], roofColor, lightB);
    sink.triangle([c00[0], wallTop, c00[1]], [r0[0], ridgeY, r0[1]], [c01[0], wallTop, c01[1]], wallColor, wallLight(-axis[0], -axis[1]));
    sink.triangle([c10[0], wallTop, c10[1]], [c11[0], wallTop, c11[1]], [r1[0], ridgeY, r1[1]], wallColor, wallLight(axis[0], axis[1]));
    return;
  }

  sink.polygon([ring], wallTop, roofColor, 0.94);
}

function drawDivider(sink: BackdropSink, div: YardDivider, groundLift: number, seed: number): void {
  const pts = div.points;
  if (pts.length < 2) return;
  const y0 = GROUND_Y + groundLift;
  const top = y0 + div.height;

  if (div.kind === "brick-wall") {
    const [left, right] = ribbonEdges(pts, 0.045);
    const wallColor = tintRgb(div.color, seed, 0.06);
    for (let i = 0; i + 1 < pts.length; i++) {
      stripPiece(sink, left, right, i, 0, 1, top, COPING_COLOR);
      edgeFace(sink, left, i, y0, top, wallColor);
      edgeFace(sink, right, i, y0, top, wallColor);
    }
    return;
  }

  if (div.kind === "wood-fence") {
    const [left, right] = ribbonEdges(pts, 0.018);
    const wood = tintRgb(div.color, seed, 0.07);
    const railColor = scaleRgb(wood, 0.78);
    for (let i = 0; i + 1 < pts.length; i++) {
      stripPiece(sink, left, right, i, 0, 1, top, railColor);
      edgeFace(sink, left, i, y0, top, wood);
      edgeFace(sink, right, i, y0, top, wood);
    }
    return;
  }

  if (div.kind === "metal-fence") {
    for (let i = 0; i + 1 < pts.length; i++) {
      const a = pts[i]!, b = pts[i + 1]!;
      beam(sink, [a[0], top - 0.02, a[1]], [b[0], top - 0.02, b[1]], 0.018, IRON_DARK);
      beam(sink, [a[0], y0 + div.height * 0.45, a[1]], [b[0], y0 + div.height * 0.45, b[1]], 0.015, IRON_DARK);
      const seg = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const posts = Math.max(1, Math.round(seg / 1.4));
      for (let k = 0; k <= posts; k++) {
        const t = k / posts;
        const px = a[0] + (b[0] - a[0]) * t, pz = a[1] + (b[1] - a[1]) * t;
        beam(sink, [px, y0, pz], [px, top, pz], 0.022, IRON_DARK);
      }
    }
    return;
  }

  // Clipped garden hedge with stepped foliage bevel.
  const baseHalf = 0.135;
  const crownHalf = 0.1;
  const shoulder = y0 + div.height * 0.72;
  const baseCol = scaleRgb(tintRgb(div.color, seed, 0.07), 0.84);
  const topCol = tintRgb(div.color, seed + 13, 0.07);
  const [l0, r0] = ribbonEdges(pts, baseHalf);
  const [l1, r1] = ribbonEdges(pts, crownHalf);
  for (let i = 0; i + 1 < pts.length; i++) {
    edgeFace(sink, l0, i, y0, shoulder, baseCol);
    edgeFace(sink, r0, i, y0, shoulder, baseCol);
    const la0 = l0[i]!, la1 = l0[i + 1]!, lb0 = l1[i]!, lb1 = l1[i + 1]!;
    const ra0 = r0[i]!, ra1 = r0[i + 1]!, rb0 = r1[i]!, rb1 = r1[i + 1]!;
    sink.quad([la0[0], shoulder, la0[1]], [la1[0], shoulder, la1[1]], [lb1[0], top, lb1[1]], [lb0[0], top, lb0[1]], topCol, 0.9);
    sink.quad([ra1[0], shoulder, ra1[1]], [ra0[0], shoulder, ra0[1]], [rb0[0], top, rb0[1]], [rb1[0], top, rb1[1]], topCol, 0.86);
    stripPiece(sink, l1, r1, i, 0, 1, top, topCol);
  }
}

// Low organic evergreen cushion mound (wide, softly flattened top, never a tall pointy cone).
function drawShrubTuft(sink: BackdropSink, x: number, y0: number, z: number, r: number, h: number, color: YardRgb, seed: number): void {
  const sides = 6;
  const clampedH = Math.min(h, r * 0.95);
  const midY = y0 + clampedH * 0.62;
  const topY = y0 + clampedH;
  const dark = scaleRgb(color, 0.76);
  const lit = scaleRgb(color, 1.03);
  const ringMid: Point2[] = [];
  const ringTop: Point2[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 + (seed % 11) * 0.37;
    const jitter = 0.84 + ((hashOf(seed + i * 19) % 100) / 100) * 0.3;
    const rr = r * jitter;
    ringMid.push([x + Math.cos(a) * rr, z + Math.sin(a) * rr]);
    ringTop.push([x + Math.cos(a) * rr * 0.64, z + Math.sin(a) * rr * 0.64]);
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const m0 = ringMid[i]!, m1 = ringMid[j]!, t0 = ringTop[i]!, t1 = ringTop[j]!;
    const nx = m0[0] + m1[0] - 2 * x, nz = m0[1] + m1[1] - 2 * z, nLen = Math.hypot(nx, nz) || 1;
    const lSide = wallLight(nx / nLen, nz / nLen);
    sink.quad([m0[0], y0, m0[1]], [m1[0], y0, m1[1]], [m1[0], midY, m1[1]], [m0[0], midY, m0[1]], dark, lSide);
    sink.quad([m0[0], midY, m0[1]], [m1[0], midY, m1[1]], [t1[0], topY, t1[1]], [t0[0], topY, t0[1]], color, lSide * 1.03);
    sink.triangle([t0[0], topY, t0[1]], [t1[0], topY, t1[1]], [x, topY + clampedH * 0.04, z], lit, 0.94);
  }
}

function drawShrub(sink: BackdropSink, shrub: YardShrub, groundLift: number, seed: number): void {
  const [x, z] = shrub.at;
  const y0 = GROUND_Y + groundLift;
  const baseCol = tintRgb(shrub.color, seed, 0.08);
  drawShrubTuft(sink, x, y0, z, shrub.radius * 0.85, shrub.height * 0.88, baseCol, seed);
}

/** Draws sheds, garden houses, extensions, walls, fences, hedges and shrubs in paced steps so tile builds stay within frame budget. */
export function* drawYardStructuresInSteps(
  sink: BackdropSink,
  map: CityMap,
  shedIndices: readonly number[],
  dividerIndices: readonly number[],
  shrubIndices: readonly number[],
): Generator<void> {
  const yards = yardsOf(map);
  if (!yards) return;
  const detailed = detailedYards(map);
  let drawn = 0;
  for (const idx of shedIndices) {
    const s = yards.sheds[idx];
    if (!s) continue;
    const lift = map.hasTerrain ? map.groundOffset(s.centre[0], s.centre[1]) : 0;
    if (isExtension(map, s)) continue;
    if (detailed && s.roof !== "glass") drawGardenHouse(sink, map, s, GROUND_Y + lift, idx * 37 + 11);
    else drawShed(sink, s, lift, idx * 37 + 11);
    if (++drawn % 20 === 0) yield;
  }
  for (const idx of dividerIndices) {
    const d = yards.dividers[idx];
    if (!d) continue;
    const p = d.points[0]!;
    const lift = map.hasTerrain ? map.groundOffset(p[0], p[1]) : 0;
    if (!detailed || !drawDetailedDivider(sink, d, GROUND_Y + lift, idx * 53 + 7)) drawDivider(sink, d, lift, idx * 53 + 7);
    if (++drawn % 20 === 0) yield;
  }
  // In the Detailed look bushes and hedges stand among the trees (city-yard-plants.ts).
  if (!detailed) for (const idx of shrubIndices) {
    const sh = yards.shrubs[idx];
    if (!sh) continue;
    const lift = map.hasTerrain ? map.groundOffset(sh.at[0], sh.at[1]) : 0;
    drawShrub(sink, sh, lift, idx * 89 + 3);
    if (++drawn % 20 === 0) yield;
  }
}

/** Synchronous helper for tests and callers outside streamed tile steps. */
export function drawYardStructures(
  sink: BackdropSink,
  map: CityMap,
  shedIndices: readonly number[],
  dividerIndices: readonly number[],
  shrubIndices: readonly number[],
): void {
  const steps = drawYardStructuresInSteps(sink, map, shedIndices, dividerIndices, shrubIndices);
  while (!steps.next().done) { /* finish */ }
}
