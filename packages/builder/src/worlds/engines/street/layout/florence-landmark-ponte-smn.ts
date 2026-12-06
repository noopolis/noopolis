// River crossing and rail gateway of Florence: Ponte Vecchio with its three segmental stone arches,
// timber-propped goldsmith sporti, open Cellini terrace, and continuous Vasari Corridor; and Giovanni
// Michelucci's 1934 Rationalist Firenze Santa Maria Novella station with its Cascata di Vetro,
// cantilevered platform canopies, warm cove lighting, and green metallic buffer stops.
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { keyhole, orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import {
  band, cap, edgesOf, onEdge, opening, ridgeRoof, walls,
} from "./amsterdam-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { RAILWAY_PLATFORM_Y, TRACK_Y, WATER_Y } from "./city-map-levels.ts";
import { PONTE_VECCHIO_LOOK, SMN_STATION_LOOK } from "./skin-florence-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const metres = (m: number): number => m / CITY_UNIT;

export const PONTE_VECCHIO_TOP = 16 / CITY_UNIT;
export const SMN_STATION_TOP = 17 / CITY_UNIT;

const piecesOf = (map: CityMap, b: MapBuilding): MapBuilding[] =>
  b.parts?.length ? b.parts.map((i) => map.buildings[i]!).filter(Boolean) : [b];

// Segmental stone arch span between s0 and s1 across [t0, t1], leaving an open vault down to WATER_Y.
function bridgeArch(
  m: CitySolids,
  u: Point2,
  v: Point2,
  s0: number,
  s1: number,
  t0: number,
  t1: number,
  spring: number,
  crown: number,
  deckY: number,
): void {
  const L = PONTE_VECCHIO_LOOK, steps = 8, span = s1 - s0;
  const pt = (s: number, t: number, y: number): Point3 => [u[0] * s + v[0] * t, y, u[1] * s + v[1] * t];
  const archY = (f: number): number => spring + (crown - spring) * (1 - (2 * f - 1) ** 2);
  for (let i = 0; i < steps; i++) {
    const f0 = i / steps, f1 = (i + 1) / steps, sa = s0 + span * f0, sb = s0 + span * f1;
    const ya = archY(f0), yb = archY(f1);
    m.face([pt(sa, t0, ya), pt(sb, t0, yb), pt(sb, t0, deckY), pt(sa, t0, deckY)], L.stone, .88);
    m.face([pt(sb, t1, yb), pt(sa, t1, ya), pt(sa, t1, deckY), pt(sb, t1, deckY)], L.stone, .78);
    m.face([pt(sa, t0, ya), pt(sb, t0, yb), pt(sb, t1, yb), pt(sa, t1, ya)], L.stoneDark, .62);
  }
}

// Triangular cutwater pier rising out of the Arno up to deckY.
function cutwaterPier(
  m: CitySolids,
  u: Point2,
  v: Point2,
  sMid: number,
  halfS: number,
  t0: number,
  t1: number,
  nose: number,
  deckY: number,
): void {
  const L = PONTE_VECCHIO_LOOK, yaw = Math.atan2(u[1], u[0]), midT = (t0 + t1) / 2;
  const pt = (s: number, t: number, y: number): Point3 => [u[0] * s + v[0] * t, y, u[1] * s + v[1] * t];
  m.box(u[0] * sMid + v[0] * midT, WATER_Y, u[1] * sMid + v[1] * midT, halfS * 2, deckY - WATER_Y, t1 - t0, L.stoneDark, yaw);
  for (const [tip, base] of [[t0 - nose, t0], [t1 + nose, t1]] as const) {
    m.face([pt(sMid - halfS, base, WATER_Y), pt(sMid, tip, WATER_Y), pt(sMid, tip, deckY), pt(sMid - halfS, base, deckY)], L.stone, .82);
    m.face([pt(sMid, tip, WATER_Y), pt(sMid + halfS, base, WATER_Y), pt(sMid + halfS, base, deckY), pt(sMid, tip, deckY)], L.stoneDark, .72);
    m.face([pt(sMid - halfS, base, deckY), pt(sMid + halfS, base, deckY), pt(sMid, tip, deckY)], L.stone, .94);
  }
}

/** Draws Ponte Vecchio: 3 Arno stone arches, 4 timber-propped goldsmith quadrants, Cellini terrace, and Vasari Corridor. */
export function drawPonteVecchio(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = PONTE_VECCHIO_LOOK, outer = b.rings[0] ?? [], { u, v, lo, hi } = orientedBox(outer);
  const span = hi[0] - lo[0], midT = (lo[1] + hi[1]) / 2, deckY = WATER_Y + metres(3.8);
  const eastIsLo = v[0] < 0, eastT = eastIsLo ? lo[1] : hi[1], eastSign = eastIsLo ? -1 : 1;
  const t0 = midT - (hi[1] - lo[1]) * .34, t1 = midT + (hi[1] - lo[1]) * .34;
  const s1 = lo[0] + span * .32, s2 = lo[0] + span * .68, pierHalf = 1.25;
  const pt = (s: number, t: number, y: number): Point3 => [u[0] * s + v[0] * t, y, u[1] * s + v[1] * t];
  const yaw = Math.atan2(u[1], u[0]);

  // Abutment piers, two river cutwater piers, three open segmental stone arches, and central roadway deck.
  for (const [a0, a1] of [[lo[0], lo[0] + 2.2], [hi[0] - 2.2, hi[0]]] as const) {
    m.box(u[0] * (a0 + a1) / 2 + v[0] * midT, WATER_Y, u[1] * (a0 + a1) / 2 + v[1] * midT, a1 - a0, deckY - WATER_Y, t1 - t0, L.stoneDark, yaw);
  }
  for (const sp of [s1, s2]) cutwaterPier(m, u, v, sp, pierHalf, t0, t1, 1.35, deckY);
  for (const [a0, a1] of [[lo[0] + 2.2, s1 - pierHalf], [s1 + pierHalf, s2 - pierHalf], [s2 + pierHalf, hi[0] - 2.2]] as const) {
    bridgeArch(m, u, v, a0, a1, t0, t1, WATER_Y + metres(.6), deckY - metres(.45), deckY);
  }
  m.box(u[0] * (lo[0] + hi[0]) / 2 + v[0] * midT, deckY - .22, u[1] * (lo[0] + hi[0]) / 2 + v[1] * midT, span, .24, t1 - t0, L.slabs[0]!, yaw);

  // Overhanging 2-storey goldsmith shops (sporti) on the four quadrant parts.
  const shopParts = piecesOf(map, b).filter((p) => p !== b && p.base < .5);
  const shopTones = [L.plaster, L.marble, L.pinkMarble, "#d8a45c"] as const;
  const shopEave = deckY + metres(6.8), shopRise = metres(1.6);
  shopParts.forEach((part, idx) => {
    const ring = part.rings[0] ?? [], wallCol = shopTones[idx % shopTones.length]!;
    walls(m, ring, deckY, shopEave, wallCol);
    cap(m, ring, deckY, L.timber, .7);
    for (const e of edgesOf(ring, .4)) {
      if (e.length < 1.8) continue;
      const bays = Math.max(1, Math.round(e.length / metres(3.2)));
      for (let i = 0; i < bays; i++) {
        const at = (i + .5) * e.length / bays;
        const [kx, kz] = onEdge(e, at, -.15);
        m.box(kx, deckY - metres(.95), kz, .18, metres(.95), .45, L.timber, Math.atan2(e.u[1], e.u[0]));
        opening(m, e, { at, y: deckY + .15, width: Math.min(metres(1.5), e.length / bays * .56), height: metres(2.5), head: "round",
          glass: illuminated(L.lamp, (i + idx) % 2 === 0), frame: L.door });
        opening(m, e, { at, y: deckY + metres(3.4), width: Math.min(metres(1.1), e.length / bays * .4), height: metres(1.9), head: "square",
          glass: illuminated(L.glass, (i + idx) % 3 === 0), frame: L.shutter, mullions: 1 });
      }
    }
    ridgeRoof(m, ring, shopEave, shopRise, L.roof, wallCol);
  });

  // Central west Cellini viewing terrace: stone parapet and Cellini bust pedestal.
  const westEdgeT = midT - eastSign * ((t1 - t0) / 2 - .12), midS = (lo[0] + hi[0]) / 2;
  m.box(u[0] * midS + v[0] * westEdgeT, deckY, u[1] * midS + v[1] * westEdgeT, s2 - s1 - pierHalf * 2, metres(1.05), .24, L.stone, yaw);
  m.box(u[0] * midS + v[0] * (westEdgeT + eastSign * .85), deckY, u[1] * midS + v[1] * (westEdgeT + eastSign * .85), .55, metres(1.5), .55, L.marble);
  m.box(u[0] * midS + v[0] * (westEdgeT + eastSign * .85), deckY + metres(1.5), u[1] * midS + v[1] * (westEdgeT + eastSign * .85), .32, .35, .32, L.gold);

  // Continuous elevated Vasari Corridor along the east flank on 3 central round arches.
  const corrT = eastT - eastSign * 1.4, corrHalf = 1.2, corrFloor = metres(8.8), corrEave = metres(14.3), corrPeak = metres(15.6);
  const gapS0 = s1 - .2, gapS1 = s2 + .2, gapSpan = gapS1 - gapS0;
  for (let k = 0; k <= 3; k++) {
    const ps = gapS0 + gapSpan * k / 3;
    m.box(u[0] * ps + v[0] * corrT, deckY, u[1] * ps + v[1] * corrT, .48, corrFloor - deckY, corrHalf * 1.6, L.stone, yaw);
  }
  for (let k = 0; k < 3; k++) {
    bridgeArch(m, u, v, gapS0 + gapSpan * k / 3 + .24, gapS0 + gapSpan * (k + 1) / 3 - .24,
      corrT - corrHalf * .8, corrT + corrHalf * .8, corrFloor - metres(2.1), corrFloor - .18, corrFloor);
  }
  m.box(u[0] * midS + v[0] * corrT, corrFloor, u[1] * midS + v[1] * corrT, span, corrEave - corrFloor, corrHalf * 2, L.marble, yaw);
  // Vasari Corridor pitched terracotta roof and signature tiny square windows along east and west sides.
  const c0 = corrT - corrHalf - .12, c1 = corrT + corrHalf + .12;
  m.face([pt(lo[0], c0, corrEave), pt(hi[0], c0, corrEave), pt(hi[0], corrT, corrPeak), pt(lo[0], corrT, corrPeak)], L.roof, .9);
  m.face([pt(hi[0], c1, corrEave), pt(lo[0], c1, corrEave), pt(lo[0], corrT, corrPeak), pt(hi[0], corrT, corrPeak)], L.roof, .8);
  m.face([pt(lo[0], c0, corrEave), pt(lo[0], c1, corrEave), pt(lo[0], corrT, corrPeak)], L.marble, .78);
  m.face([pt(hi[0], c1, corrEave), pt(hi[0], c0, corrEave), pt(hi[0], corrT, corrPeak)], L.marble, .84);
  const winCount = Math.max(8, Math.round(span / metres(3.6)));
  for (let i = 0; i < winCount; i++) {
    const ws = lo[0] + (i + .5) * span / winCount;
    for (const side of [-1, 1]) {
      const wt = corrT + side * (corrHalf + .02);
      m.box(u[0] * ws + v[0] * wt, corrFloor + metres(2), u[1] * ws + v[1] * wt, .56, .56, .08,
        illuminated(L.lamp, i % 2 === 0), yaw);
    }
  }
  return PONTE_VECCHIO_TOP;
}

/** Draws Firenze SMN: Michelucci's Rationalist pietra forte headhouse, Cascata di Vetro, canopies, and buffer stops. */
export function drawSmnStation(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = SMN_STATION_LOOK, outer = b.rings[0] ?? [], { u, v, lo, hi } = orientedBox(outer);
  const headEave = metres(14.5), yaw = Math.atan2(u[1], u[0]);

  walls(m, outer, 0, headEave, L.stone);
  for (const hole of b.rings.slice(1)) {
    for (const e of edgesOf(hole, .4)) {
      m.face([[e.b[0], 0, e.b[1]], [e.a[0], 0, e.a[1]], [e.a[0], headEave, e.a[1]], [e.b[0], headEave, e.b[1]]], L.stoneDark, .78);
    }
  }
  cap(m, keyhole(b.rings), headEave, L.roof, .92);

  // Dress outer Rationalist facades; accentuate the SE Piazza della Stazione front and Cascata di Vetro.
  const seEdges = edgesOf(outer, .5).filter((e) => e.n[0] * u[0] + e.n[1] * u[1] > .7);
  const mainFront = [...seEdges].sort((a, c) => c.length - a.length)[0];
  for (const e of edgesOf(outer, .5)) {
    for (let y = metres(3.2); y < headEave - 1; y += metres(3.2)) band(m, e, y, .07, .04, L.stoneDark);
    band(m, e, headEave - .28, .3, .14, L.marble);
    const isSe = e.n[0] * u[0] + e.n[1] * u[1] > .7;
    if (!isSe || e.length < 3) continue;
    const bays = Math.max(2, Math.round(e.length / metres(4.5)));
    for (let i = 0; i < bays; i++) {
      const at = (i + .5) * e.length / bays, w = e.length / bays * .68;
      opening(m, e, { at, y: .1, width: w, height: metres(4.5), head: "square", glass: illuminated(L.glass, true), frame: L.trim });
      opening(m, e, { at, y: metres(9.6), width: w * .88, height: metres(3), head: "square", glass: illuminated(L.glass, true), frame: L.trim, mullions: 2 });
    }
  }
  if (mainFront) {
    const mid = mainFront.length / 2, [fx, fz] = onEdge(mainFront, mid, .08), fyaw = Math.atan2(mainFront.u[1], mainFront.u[0]);
    const wCascade = Math.min(mainFront.length * .38, metres(18));
    // Vertical/stepped glazed Cascata di Vetro and cantilevered Piazza della Stazione entrance marquee.
    m.box(fx, metres(5.2), fz, wCascade, headEave - metres(5.2), .22, illuminated(L.glass, true), fyaw);
    m.box(fx, metres(5.6), fz, wCascade * .88, headEave - metres(6.2), .26, illuminated(L.lamp, true), fyaw);
    for (let k = -2; k <= 2; k++) {
      const [mx, mz] = onEdge(mainFront, mid + k * wCascade / 5, .14);
      m.box(mx, metres(5.2), mz, .12, headEave - metres(5.2), .18, L.trim, fyaw);
    }
    const [cx, cz] = onEdge(mainFront, mid, .9);
    m.box(cx, metres(4.9), cz, wCascade + metres(6), .28, 1.85, L.stoneDark, fyaw);
    m.box(cx, metres(4.82), cz, wCascade + metres(5.2), .08, 1.5, illuminated(L.lamp, true), fyaw);
  }

  // Broad Galleria di Testa skylight monitor across the transversal concourse behind the headhouse.
  const galleriaS = hi[0] - metres(18), midT = (lo[1] + hi[1]) / 2, galleriaW = (hi[1] - lo[1]) * .58;
  m.box(u[0] * galleriaS + v[0] * midT, headEave, u[1] * galleriaS + v[1] * midT, metres(10), metres(1.4), galleriaW, L.marble, yaw);
  m.box(u[0] * galleriaS + v[0] * midT, headEave + metres(.2), u[1] * galleriaS + v[1] * midT, metres(7.5), metres(1.3), galleriaW * .94,
    illuminated(L.glass, true), yaw);

  // Sleek thin-profile Rationalist cantilevered platform canopies over mapped railway platforms.
  const canopyY = TRACK_Y + metres(7.4);
  for (const cover of map.cover) {
    if (cover.kind !== "platform") continue;
    const ring = cover.rings[0] ?? [], pob = orientedBox(ring);
    const run = pob.hi[0] - pob.lo[0], pWidth = pob.hi[1] - pob.lo[1];
    if (run < 5 || pWidth < .4) continue;
    const pMidT = (pob.lo[1] + pob.hi[1]) / 2, pMidS = (pob.lo[0] + pob.hi[0]) / 2;
    const pYaw = Math.atan2(pob.u[1], pob.u[0]), canopyW = Math.min(pWidth + metres(1.3), pWidth * 1.18);
    const cols = Math.max(2, Math.round(run / metres(12)));
    for (let i = 0; i < cols; i++) {
      const cs = pob.lo[0] + 1.5 + (run - 3) * i / Math.max(1, cols - 1);
      m.box(pob.u[0] * cs + pob.v[0] * pMidT, RAILWAY_PLATFORM_Y, pob.u[1] * cs + pob.v[1] * pMidT, .2, canopyY - RAILWAY_PLATFORM_Y, .2, L.trim, pYaw);
    }
    const cx = pob.u[0] * pMidS + pob.v[0] * pMidT, cz = pob.u[1] * pMidS + pob.v[1] * pMidT;
    m.box(cx, canopyY, cz, run - 1.2, metres(.3), .26, L.trim, pYaw);
    m.box(cx, canopyY + metres(.12), cz, run - .4, metres(.26), canopyW, L.plaster, pYaw);
    for (const side of [-1, 1]) {
      const et = pMidT + side * (canopyW * .42);
      m.box(pob.u[0] * pMidS + pob.v[0] * et, canopyY + metres(.07), pob.u[1] * pMidS + pob.v[1] * et, run - 1, .06, .08,
        illuminated(L.lamp, true), pYaw);
    }
  }

  // Iconic green metallic buffer stops (#456856) at every SE terminal dead-end track inside/near SMN.
  drawSmnBufferStops(m, map, b, u);
  return SMN_STATION_TOP;
}

function drawSmnBufferStops(m: CitySolids, map: CityMap, b: MapBuilding, u: Point2): void {
  const L = SMN_STATION_LOOK, rails = map.rails.filter((r) => r.kind === "rail" && r.points.length >= 2);
  const key = ([x, z]: Point2): string => Math.round(x * 5) + "," + Math.round(z * 5);
  const deg = new Map<string, number>();
  for (const r of rails) for (const p of [r.points[0]!, r.points[r.points.length - 1]!]) deg.set(key(p), (deg.get(key(p)) ?? 0) + 1);
  for (const r of rails) {
    for (const idx of [0, r.points.length - 1] as const) {
      const p = r.points[idx]!, other = idx === 0 ? r.points[1]! : r.points[r.points.length - 2]!;
      if (deg.get(key(p)) !== 1) continue;
      if (p[0] < b.box[0] - 15 || p[0] > b.box[1] + 15 || p[1] < b.box[2] - 20 || p[1] > b.box[3] + 5) continue;
      const dx = p[0] - other[0], dz = p[1] - other[1];
      if (dx * u[0] + dz * u[1] <= 0) continue;
      const ryaw = Math.atan2(dz, dx);
      m.box(p[0], TRACK_Y, p[1], .45, metres(1.05), .95, L.serpentine, ryaw);
      m.box(p[0] - Math.cos(ryaw) * .22, TRACK_Y + metres(.55), p[1] - Math.sin(ryaw) * .22, .12, .22, 1.02, L.paint[2]!, ryaw);
    }
  }
}
