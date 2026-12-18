// Compluviate inward-sloping atrium and peristyle roofs (layout layer: zero three.js, zero city names).
// Every atrium and peristyle opening gets four strictly coplanar inward-sloping terracotta roof trapezoids
// draining to the compluvium lip, paired with sloped underside timber ceilings and rafters.
import { earClip, type CitySolids, type Point2 } from "../../../shared/layout/index.ts";
import type { MapBox as Rect } from "./city-map-buildings.ts";
import { boxOf, nearestOnRing, pointInRing, projectOnSegment } from "./city-map-plane.ts";
import { rectangle } from "./ancient-house-plan.ts";
import type { Point3 } from "./street-path-types.ts";

export interface RoofCourt {
  id: string;
  opening: Rect;
  kind: "atrium" | "peristyle" | "garden";
  outerRing: readonly Point2[];
}

const TILE = "#b55d3b", TILE_DARK = "#994b2f", RIDGE = "#c7744d", WOOD = "#73432d", RAFTER = "#5d3522", SOFFIT = "#e5c290";
const pt = ([x, z]: Point2, y: number): Point3 => [x, y, z];

const signedArea2 = (ring: readonly Point2[]): number =>
  ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]!; return sum + p[0] * q[1] - q[0] * p[1]; }, 0);
const cross2 = (a: Point2, b: Point2, c: Point2): number =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
const segCross = (a: Point2, b: Point2, c: Point2, d: Point2): boolean =>
  cross2(a, b, c) * cross2(a, b, d) < -1e-12 && cross2(c, d, a) * cross2(c, d, b) < -1e-12;
const inSector = (prev: Point2, v: Point2, next: Point2, t: Point2): boolean =>
  cross2(prev, v, next) >= 0
    ? cross2(prev, v, t) > 1e-10 && cross2(v, next, t) > 1e-10
    : !(cross2(prev, v, t) <= -1e-10 && cross2(v, next, t) <= -1e-10);

/** Bridges multiple court holes into the plot polygon using only interior-visible bridges. */
export function bridgeRoofHoles(outer: readonly Point2[], rawHoles: readonly (readonly Point2[])[]): Point2[] {
  let merged: Point2[] = signedArea2(outer) >= 0 ? [...outer] : [...outer].reverse();
  const holes = rawHoles.filter((h) => h.length >= 3)
    .map((h) => (signedArea2(h) <= 0 ? [...h] : [...h].reverse()))
    .sort((a, b) => Math.max(...b.map((p) => p[0])) - Math.max(...a.map((p) => p[0])));
  for (const hole of holes) {
    const start = hole.reduce((best, p, i) => (p[0] > hole[best]![0] ? i : best), 0);
    const m = hole[start]!, hPrev = hole[(start + hole.length - 1) % hole.length]!, hNext = hole[(start + 1) % hole.length]!;
    const allEdges: [Point2, Point2][] = [merged, ...holes].flatMap((ring) =>
      ring.map((p, i): [Point2, Point2] => [p, ring[(i + 1) % ring.length]!]));
    const order = merged.map((_, i) => i)
      .sort((i, j) => Math.hypot(merged[i]![0] - m[0], merged[i]![1] - m[1]) - Math.hypot(merged[j]![0] - m[0], merged[j]![1] - m[1]));
    const valid = (i: number): boolean => {
      const v = merged[i]!, prev = merged[(i + merged.length - 1) % merged.length]!, next = merged[(i + 1) % merged.length]!;
      if (!inSector(prev, v, next, m) || !inSector(hPrev, m, hNext, v)) return false;
      if (allEdges.some(([c, d]) => segCross(m, v, c, d))) return false;
      const mid: Point2 = [(m[0] + v[0]) / 2, (m[1] + v[1]) / 2];
      return pointInRing(mid, outer) && holes.every((other) => !pointInRing(mid, other));
    };
    const at = order.find(valid) ?? order.find((i) => allEdges.every(([c, d]) => !segCross(m, merged[i]!, c, d)));
    if (at === undefined) continue;
    const around = [...hole.slice(start), ...hole.slice(0, start), m];
    merged = [...merged.slice(0, at + 1), ...around, merged[at]!, ...merged.slice(at + 1)];
  }
  return merged;
}

function quadOriented(m: CitySolids, pts: Point3[], color: string, up: boolean, shade = 1): void {
  const [a, b, c] = [pts[0]!, pts[1]!, pts[2]!];
  const ux = b[0] - a[0], uz = b[2] - a[2], vx = c[0] - a[0], vz = c[2] - a[2];
  const ny = uz * vx - ux * vz;
  m.face((up ? ny >= 0 : ny <= 0) ? pts : [...pts].reverse(), color, shade);
}

function rectsDisjoint(a: Rect, b: Rect, pad: number): boolean {
  return a[1] + pad <= b[0] || b[1] + pad <= a[0] || a[3] + pad <= b[2] || b[3] + pad <= a[2];
}

function rectInsidePlot(rect: Rect, plot: readonly Point2[], margin: number): boolean {
  const [l, r, n, f] = rect;
  if (r - l < 0.05 || f - n < 0.05) return false;
  const ring = rectangle(rect);
  for (const p of ring) {
    if (!pointInRing(p, plot) || nearestOnRing(p, plot).distance < margin) return false;
  }
  // Exact containment for arbitrary concave plots: no plot vertex inside the padded rect, no crossing edges.
  for (let i = 0; i < plot.length; i++) {
    const a = plot[i]!, b = plot[(i + 1) % plot.length]!;
    if (a[0] >= l - margin && a[0] <= r + margin && a[1] >= n - margin && a[1] <= f + margin) return false;
    for (let j = 0; j < 4; j++) {
      const c = ring[j]!, d = ring[(j + 1) % 4]!;
      if (segCross(a, b, c, d)) return false;
      if (projectOnSegment(a, c, d).distance < margin || projectOnSegment(c, a, b).distance < margin) return false;
    }
  }
  return true;
}

function skirtFor(court: RoofCourt, plot: readonly Point2[], taken: readonly Rect[]): Rect {
  const [cl, cr, cn, cf] = court.opening;
  if (court.kind === "garden") return [cl, cr, cn, cf];
  const [rl, rr, rn, rf] = boxOf(court.outerRing);
  const maxSpan = court.kind === "peristyle" ? 4.4 : 3.2;
  const targets: Rect = [
    Math.min(cl - 0.12, Math.max(rl + 0.06, cl - maxSpan)),
    Math.max(cr + 0.12, Math.min(rr - 0.06, cr + maxSpan)),
    Math.min(cn - 0.12, Math.max(rn + 0.06, cn - maxSpan)),
    Math.max(cf + 0.12, Math.min(rf - 0.06, cf + maxSpan)),
  ];
  const s: [number, number, number, number] = [cl, cr, cn, cf];
  const fits = (cand: Rect): boolean =>
    rectInsidePlot(cand, plot, 0.1) && taken.every((other) => rectsDisjoint(cand, other, 0.14));

  // Expand each of the four sides independently by binary search so the compluvium slope fills the hall cleanly.
  const sides = [0, 1, 2, 3] as const;
  for (const side of sides) {
    let lo = 0, hi = 1;
    const base = s[side], target = targets[side];
    for (let iter = 0; iter < 8; iter++) {
      const mid = (lo + hi) * 0.5;
      const cand: Rect = [s[0], s[1], s[2], s[3]];
      cand[side] = base + (target - base) * mid;
      if (fits(cand)) lo = mid;
      else hi = mid;
    }
    s[side] = base + (target - base) * lo;
  }
  return s;
}

function emitBand(m: CitySolids, outer: Rect, inner: Rect, yOut: number, yIn: number, topColor: string, botColor: string, yThickOut: number, yThickIn: number): void {
  const [ol, or, on, of] = outer, [il, ir, in_, if_] = inner;
  const sides: { top: Point3[]; bot: Point3[]; shade: number }[] = [
    { top: [[ol, yOut, on], [or, yOut, on], [ir, yIn, in_], [il, yIn, in_]], bot: [[ol, yOut - yThickOut, on], [or, yOut - yThickOut, on], [ir, yIn - yThickIn, in_], [il, yIn - yThickIn, in_]], shade: 0.96 },
    { top: [[or, yOut, on], [or, yOut, of], [ir, yIn, if_], [ir, yIn, in_]], bot: [[or, yOut - yThickOut, on], [or, yOut - yThickOut, of], [ir, yIn - yThickIn, if_], [ir, yIn - yThickIn, in_]], shade: 0.91 },
    { top: [[or, yOut, of], [ol, yOut, of], [il, yIn, if_], [ir, yIn, if_]], bot: [[or, yOut - yThickOut, of], [ol, yOut - yThickOut, of], [il, yIn - yThickIn, if_], [ir, yIn - yThickIn, if_]], shade: 0.87 },
    { top: [[ol, yOut, of], [ol, yOut, on], [il, yIn, in_], [il, yIn, if_]], bot: [[ol, yOut - yThickOut, of], [ol, yOut - yThickOut, on], [il, yIn - yThickIn, in_], [il, yIn - yThickIn, if_]], shade: 0.93 },
  ];
  for (const s of sides) {
    const area2D = Math.abs(signedArea2(s.top.map((p): Point2 => [p[0], p[2]])));
    if (area2D < 1e-4) continue;
    quadOriented(m, s.top, topColor, true, s.shade);
    quadOriented(m, s.bot, botColor, false, 0.82);
  }
}

function emitVerticalRim(m: CitySolids, rect: Rect, y0: number, y1: number, color: string, inward: boolean): void {
  if (y1 - y0 < 0.005) return;
  const pts = rectangle(rect);
  for (let i = 0; i < 4; i++) {
    const a = pts[i]!, b = pts[(i + 1) % 4]!;
    const face = inward
      ? [pt(b, y0), pt(a, y0), pt(a, y1), pt(b, y1)]
      : [pt(a, y0), pt(b, y0), pt(b, y1), pt(a, y1)];
    m.face(face, color, 0.86);
  }
}

function emitFlushFascia(m: CitySolids, skirt: Rect, ridge: Rect, h: number, yDeck: number, yRidge: number): void {
  if (yRidge - yDeck < 0.005) return;
  const [sl, sr, sn, sf] = skirt, [rl, rr, rn, rf] = ridge;
  const edges: [boolean, Point2, Point2][] = [
    [Math.abs(sn - rn) < 0.01, [sl, sn], [sr, sn]],
    [Math.abs(sr - rr) < 0.01, [sr, sn], [sr, sf]],
    [Math.abs(sf - rf) < 0.01, [sr, sf], [sl, sf]],
    [Math.abs(sl - rl) < 0.01, [sl, sf], [sl, sn]],
  ];
  for (const [flush, a, b] of edges) {
    if (!flush) continue;
    m.face([pt(a, yDeck), pt(b, yDeck), pt(b, yRidge), pt(a, yRidge)], TILE_DARK, 0.86);
    m.face([pt(b, h), pt(a, h), pt(a, yRidge - 0.22), pt(b, yRidge - 0.22)], SOFFIT, 0.84);
  }
}

function emitRafters(m: CitySolids, outer: Rect, inner: Rect, yOut: number, yIn: number): void {
  const [ol, or, on, of] = outer, [il, ir, in_, if_] = inner;
  const strip = (p0: Point3, p1: Point3, nx: number, nz: number, hw: number, depth: number): void => {
    const a: Point3 = [p0[0] - nx * hw, p0[1], p0[2] - nz * hw];
    const b: Point3 = [p0[0] + nx * hw, p0[1], p0[2] + nz * hw];
    const c: Point3 = [p1[0] + nx * hw, p1[1], p1[2] + nz * hw];
    const d: Point3 = [p1[0] - nx * hw, p1[1], p1[2] - nz * hw];
    quadOriented(m, [[a[0], a[1] - depth, a[2]], [b[0], b[1] - depth, b[2]], [c[0], c[1] - depth, c[2]], [d[0], d[1] - depth, d[2]]], RAFTER, false, 0.78);
    m.face([a, d, [d[0], d[1] - depth, d[2]], [a[0], a[1] - depth, a[2]]], RAFTER, 0.82);
    m.face([b, [b[0], b[1] - depth, b[2]], [c[0], c[1] - depth, c[2]], c], RAFTER, 0.82);
  };
  const countX = Math.max(3, Math.min(7, Math.round((ir - il) / 0.85)));
  for (let i = 1; i < countX; i++) {
    const t = i / countX;
    const xIn = il + (ir - il) * t, xOut = ol + (or - ol) * t;
    if (in_ - on > 0.25) strip([xOut, yOut, on], [xIn, yIn, in_], 1, 0, 0.045, 0.09);
    if (of - if_ > 0.25) strip([xOut, yOut, of], [xIn, yIn, if_], 1, 0, 0.045, 0.09);
  }
  const countZ = Math.max(3, Math.min(7, Math.round((if_ - in_) / 0.85)));
  for (let i = 1; i < countZ; i++) {
    const t = i / countZ;
    const zIn = in_ + (if_ - in_) * t, zOut = on + (of - on) * t;
    if (il - ol > 0.25) strip([ol, yOut, zOut], [il, yIn, zIn], 0, 1, 0.045, 0.09);
    if (or - ir > 0.25) strip([or, yOut, zOut], [ir, yIn, zIn], 0, 1, 0.045, 0.09);
  }
}

function emitHipTrim(m: CitySolids, outer: Rect, inner: Rect, yOut: number, yIn: number): void {
  const [ol, or, on, of] = outer, [il, ir, in_, if_] = inner;
  const corners: [Point2, Point2][] = [
    [[ol, on], [il, in_]], [[or, on], [ir, in_]],
    [[or, of], [ir, if_]], [[ol, of], [il, if_]],
  ];
  for (const [a, b] of corners) {
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz);
    if (len < 0.2) continue;
    const nx = -dz / len * 0.075, nz = dx / len * 0.075;
    quadOriented(m, [
      [a[0] - nx, yOut + 0.05, a[1] - nz], [a[0] + nx, yOut + 0.05, a[1] + nz],
      [b[0] + nx, yIn + 0.05, b[1] + nz], [b[0] - nx, yIn + 0.05, b[1] - nz],
    ], RIDGE, true, 0.98);
  }
  // Terracotta ridge beam along the four sides of the ridge rectangle O.
  const rw = or - ol, rd = of - on, cx = (ol + or) * 0.5, cz = (on + of) * 0.5;
  m.box(cx, yOut - 0.01, on, rw + 0.14, 0.09, 0.14, RIDGE);
  m.box(cx, yOut - 0.01, of, rw + 0.14, 0.09, 0.14, RIDGE);
  m.box(ol, yOut - 0.01, cz, 0.14, 0.09, rd, RIDGE);
  m.box(or, yOut - 0.01, cz, 0.14, 0.09, rd, RIDGE);
}

/** Emits the roof deck, inward-sloping compluviate atrium/peristyle roofs, and roof trim. */
export function drawHouseRoof(m: CitySolids, planId: string, plot: readonly Point2[], h: number, courts: readonly RoofCourt[]): void {
  const yDeck = h + 0.38;
  const placed: { court: RoofCourt; skirt: Rect; ridge: Rect; sloped: boolean; yLow: number; yRidge: number }[] = [];
  const taken: Rect[] = [];

  for (let idx = 0; idx < courts.length; idx++) {
    const court = courts[idx]!;
    const blockers = [...taken, ...courts.slice(idx + 1).map((c) => c.opening)];
    const skirt = skirtFor(court, plot, blockers);
    taken.push(skirt);
    const [cl, cr, cn, cf] = court.opening;
    const [sl, sr, sn, sf] = skirt;
    const runs = [cl - sl, sr - cr, cn - sn, sf - cf];
    const minRun = Math.min(...runs);
    const maxRun = Math.max(...runs);
    const sloped = court.kind !== "garden" && maxRun >= 0.32 && minRun >= 0.1;
    if (!sloped) {
      placed.push({ court, skirt: court.opening, ridge: court.opening, sloped: false, yLow: yDeck, yRidge: yDeck });
      continue;
    }
    const inwardShare = (run: number): number => run >= 0.72 ? run * 0.74 : run;
    const ridge: Rect = [
      cl - inwardShare(runs[0]!),
      cr + inwardShare(runs[1]!),
      cn - inwardShare(runs[2]!),
      cf + inwardShare(runs[3]!),
    ];
    const avgIn = ([cl - ridge[0], ridge[1] - cr, cn - ridge[2], ridge[3] - cf].reduce((a, b) => a + b, 0)) / 4;
    const yLow = h + 0.18;
    const pitch = court.kind === "peristyle" ? 0.28 : 0.34;
    const rise = Math.min(1.05, Math.max(0.48, avgIn * pitch));
    const yRidge = Math.max(yDeck + 0.24, yLow + rise);
    placed.push({ court, skirt, ridge, sloped: true, yLow, yRidge });
  }

  m.tag(planId + "/roof");
  const deckHoles = placed.map((p) => rectangle(p.skirt));
  const deck = deckHoles.length ? bridgeRoofHoles(plot, deckHoles) : plot;
  for (const tri of earClip(deck)) {
    const top = tri.map((p) => pt(p, yDeck));
    m.face(top, TILE);
    m.face(top.map(([x, , z]): Point3 => [x, h, z]).reverse(), WOOD, 0.81);
  }
  for (const p of placed) {
    if (!p.sloped) continue;
    // Outward counter-slope from ridge O down to flat deck S, plus inward compluviate slope from O down to C.
    emitBand(m, p.skirt, p.ridge, yDeck, p.yRidge, TILE_DARK, WOOD, 0.38, 0.22);
    emitBand(m, p.ridge, p.court.opening, p.yRidge, p.yLow, TILE, WOOD, 0.22, 0.18);
  }

  // Fascia rims, interior aprons, terracotta hip tiles and sloped underside rafters stay under /roof-trim.
  m.tag(planId + "/roof-trim");
  for (const p of placed) {
    if (!p.sloped) {
      emitVerticalRim(m, p.court.opening, h, yDeck, TILE_DARK, true);
      continue;
    }
    // Inner terracotta compluvium drip lip closing the thickness of the inward slope at opening C.
    emitVerticalRim(m, p.court.opening, p.yLow - 0.18, p.yLow + 0.04, TILE_DARK, true);
    // Close any vertical step where ridge meets skirt flush (no outward counter-slope on a tight lot edge).
    emitFlushFascia(m, p.skirt, p.ridge, h, yDeck, p.yRidge);
    emitHipTrim(m, p.ridge, p.court.opening, p.yRidge, p.yLow);
    emitRafters(m, p.ridge, p.court.opening, p.yRidge - 0.22, p.yLow - 0.18);
  }
}
