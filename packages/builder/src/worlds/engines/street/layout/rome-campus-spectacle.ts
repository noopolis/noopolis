// Campus Martius AD 320 spectacle venues & porticoes: Stadium of Domitian (Piazza Navona), Odeum of Domitian,
// Theatre of Pompey & Temple of Venus Victrix, Porticus Pompei (Hecatostylum + 14 Nations), Curia Pompei,
// Theatre & Crypta of Balbus, and Diribitorium.
import { ancientPaint, illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { ancientColumnRow, ancientPedimentRoof, subRect } from "./ancient-building-kit.ts";
import { standingStatue } from "./ancient-statue-kit.ts";
import {
  band, edgesOf, landmarkBaseY, landmarkFrame, lathe, onEdge, opening, prism, retainingPlinth, walls,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES, ROME_TRAVERTINE_LOOK } from "./skin-rome-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const m2u = (metres: number): number => metres / M;

export const STADIUM_DOMITIANI_TOP = m2u(32);
export const ODEUM_DOMITIANI_TOP = m2u(26);
export const THEATRE_POMPEI_TOP = m2u(48);
export const PORTICUS_POMPEI_TOP = m2u(15);
export const THEATRE_BALBI_TOP = m2u(27);
export const CRYPTA_BALBI_TOP = m2u(15);

/** Stadium of Domitian (Piazza Navona): 272 x 105 m U-shaped athletic stadium with north semicircular sphendone,
 *  two-storey dressed Tivoli travertine Ionic/Corinthian arcade, 2-tier white marble cavea, terracotta summa
 *  porticus roof, and 240 x 65 m compacted golden sand footrace track with marble starting sills. */
export function drawStadiumDomitiani(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const trav = ancientPaint("limestone", L.wall);
  const marble = ancientPaint("whiteMarble", L.marble);
  const roof = ancientPaint("terracotta", L.roof);
  const h1 = y0 + m2u(12.2), h2 = y0 + m2u(24.0), topH = y0 + m2u(29.5);

  retainingPlinth(m, map, outer, y0, L.stone);
  walls(m, outer, y0, h2, trav);

  // Two-storey travertine Ionic/Corinthian exterior arcade with engaged piers, arches & continuous cornices.
  for (const e of edgesOf(outer)) {
    const yaw = Math.atan2(e.u[1], e.u[0]);
    band(m, e, h1 - m2u(1.0), m2u(1.1), 0.18, marble);
    band(m, e, h2 - m2u(1.2), m2u(1.25), 0.22, marble);
    const bays = Math.max(2, Math.round(e.length / m2u(7.8)));
    for (let i = 0; i < bays; i++) {
      const mid = ((i + 0.5) * e.length) / bays;
      const [px, pz] = onEdge(e, (i * e.length) / bays, 0.12);
      m.box(px, y0, pz, m2u(0.9), h2 - y0, m2u(0.55), L.trim, yaw);
      opening(m, e, { at: mid, y: y0 + m2u(0.3), width: (e.length / bays) * 0.58, height: m2u(8.6), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });
      opening(m, e, { at: mid, y: h1 + m2u(1.2), width: (e.length / bays) * 0.54, height: m2u(7.8), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });
    }
  }

  // Summa cavea terracotta-tiled perimeter colonnade crowning the top of the stands (uniform radial inset in metres).
  const insetRing = (insetM: number): Point2[] => {
    const du = Math.max(0.25, (f.halfU - m2u(insetM)) / f.halfU);
    const dv = Math.max(0.25, (f.halfV - m2u(insetM)) / f.halfV);
    return outer.map(([x, z]) => {
      const dx = x - f.cx, dz = z - f.cz;
      const u = (dx * f.u[0] + dz * f.u[1]) * du;
      const v = (dx * f.v[0] + dz * f.v[1]) * dv;
      return f.at(u, v);
    });
  };
  const rimInner = insetRing(5.5), midRing = insetRing(13.0), arenaRing = insetRing(20.0);
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length;
    const o0 = outer[i]!, o1 = outer[j]!, r0 = rimInner[i]!, r1 = rimInner[j]!;
    const m0 = midRing[i]!, m1 = midRing[j]!, a0 = arenaRing[i]!, a1 = arenaRing[j]!;
    // Sloped terracotta porticus roof over upper rim.
    m.face([[o0[0], h2, o0[1]], [o1[0], h2, o1[1]], [r1[0], topH, r1[1]], [r0[0], topH, r0[1]]], roof, 0.94);
    // Upper and lower banked white marble cavea tiers stepping down to the sand track!
    m.face([[r0[0], h2 - m2u(0.5), r0[1]], [r1[0], h2 - m2u(0.5), r1[1]], [m1[0], y0 + m2u(12.2), m1[1]], [m0[0], y0 + m2u(12.2), m0[1]]], marble, 0.9);
    m.face([[m0[0], y0 + m2u(12.2), m0[1]], [m1[0], y0 + m2u(12.2), m1[1]], [a1[0], y0 + m2u(3.2), a1[1]], [a0[0], y0 + m2u(3.2), a0[1]]], L.trim, 0.86);
    m.face([[a0[0], y0 + m2u(0.2), a0[1]], [a1[0], y0 + m2u(0.2), a1[1]], [a1[0], y0 + m2u(3.2), a1[1]], [a0[0], y0 + m2u(3.2), a0[1]]], marble, 0.82);
  }
  // Golden sand footrace track (1 Roman stade), travertine starting sills & torch braziers at ends.
  prism(m, arenaRing, y0, y0 + m2u(0.25), L.stone, L.sand);
  for (const uOff of [-f.halfU * 0.62, f.halfU * 0.62]) {
    const [sx, sz] = f.at(uOff, 0);
    m.box(sx, y0 + m2u(0.25), sz, m2u(1.2), m2u(0.25), f.halfV * 0.85, marble, f.yaw);
    for (const side of [-1, 1] as const) {
      const [lx, lz] = f.at(uOff, side * f.halfV * 0.45);
      m.box(lx, y0 + m2u(0.25), lz, m2u(0.6), m2u(1.8), m2u(0.6), S.bronze, f.yaw);
      m.box(lx, y0 + m2u(2.05), lz, m2u(0.45), m2u(0.45), m2u(0.45), illuminated("#ffba54"), f.yaw);
    }
  }
  return topH + m2u(0.8);
}

/** Odeum of Domitian (96 m semicircular roofed acoustic concert hall with cipollino marble stage columns). */
export function drawOdeumDomitiani(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const trav = ancientPaint("limestone", L.wall);
  const marble = ancientPaint("whiteMarble", L.marble);
  const roof = ancientPaint("terracotta", L.roof);
  const cipollino = ancientPaint("colouredMarble", "#8fa88a");
  const eave = y0 + m2u(18.5), peak = y0 + m2u(25.2);

  retainingPlinth(m, map, outer, y0, L.stone);
  walls(m, outer, y0, eave, trav);
  for (const e of edgesOf(outer)) {
    band(m, e, y0 + m2u(9.0), m2u(0.9), 0.16, marble);
    band(m, e, eave - m2u(1.1), m2u(1.1), 0.2, marble);
    const bays = Math.max(1, Math.round(e.length / m2u(7.5)));
    for (let i = 0; i < bays; i++) {
      const mid = ((i + 0.5) * e.length) / bays;
      opening(m, e, { at: mid, y: y0 + m2u(0.3), width: (e.length / bays) * 0.55, height: m2u(6.8), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });
      opening(m, e, { at: mid, y: y0 + m2u(10.0), width: (e.length / bays) * 0.5, height: m2u(5.8), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });
    }
  }
  // Conical wide-span timber truss roof covered in terracotta tegulae over the semicircular auditorium!
  const apex: Point3 = [f.cx, peak, f.cz];
  for (let i = 0; i < outer.length; i++) {
    const a = outer[i]!, c = outer[(i + 1) % outer.length]!;
    m.face([[a[0], eave, a[1]], [c[0], eave, c[1]], apex], roof, 0.88 + 0.1 * ((i % 2) ? 0.5 : 1));
  }
  // Monolithic cipollino marble columns framing the front stage facade.
  ancientColumnRow(m, f.at(-f.halfU * 0.72, f.halfV * 0.96), f.at(f.halfU * 0.72, f.halfV * 0.96),
    8, y0 + m2u(1.0), m2u(8.6), m2u(0.45), "corinthian", cipollino, marble, f.yaw);
  return peak + m2u(0.5);
}

/** Helper for semicircular Roman theatres (Theatre of Pompey & Theatre of Balbus): 3-tier exterior arcades,
 *  banked white marble cavea, polychrome scaenae frons, optional crowning Temple of Venus Victrix & Pompey statue. */
function drawRomanTheatre(
  m: CitySolids, map: CityMap, b: MapBuilding,
  opts: { tiers: 2 | 3; topM: number; stageStone: string; templeOfVenus?: boolean },
): number {
  const L = ROME_TRAVERTINE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], y0 = landmarkBaseY(map, b);
  const trav = ancientPaint("limestone", L.wall);
  const marble = ancientPaint("whiteMarble", L.marble);
  const stageCol = ancientPaint("colouredMarble", opts.stageStone);
  const gilt = ancientPaint("bronze", S.giltBronze);
  const roof = ancientPaint("terracotta", L.roof);
  const h = m2u(opts.topM), tierH = h / opts.tiers;

  // Identify straight scaena edge (longest edge of the D-shaped theatre polygon) so cavea & stage orient automatically!
  const edges = edgesOf(outer);
  const scaenaEdge = edges.reduce((best, e) => (e.length > best.length ? e : best), edges[0]!);
  const stageYaw = Math.atan2(scaenaEdge.u[1], scaenaEdge.u[0]);
  const sMid: Point2 = [(scaenaEdge.a[0] + scaenaEdge.b[0]) * 0.5, (scaenaEdge.a[1] + scaenaEdge.b[1]) * 0.5];
  // Outward normal of scaena points away from cavea; inward (-n) points toward the curved cavea apex!
  const inX = -scaenaEdge.n[0], inZ = -scaenaEdge.n[1];
  const radius = Math.max(m2u(28), scaenaEdge.length * 0.48);

  retainingPlinth(m, map, outer, y0, L.stone);
  walls(m, outer, y0, y0 + h, trav);
  for (const e of edges) {
    for (let t = 1; t <= opts.tiers; t++) band(m, e, y0 + t * tierH - m2u(0.95), m2u(0.95), 0.18, marble);
    const bays = Math.max(1, Math.round(e.length / m2u(6.8)));
    for (let i = 0; i < bays; i++) {
      const mid = ((i + 0.5) * e.length) / bays;
      for (let t = 0; t < opts.tiers; t++) {
        opening(m, e, {
          at: mid, y: y0 + t * tierH + m2u(0.8), width: (e.length / bays) * 0.54, height: tierH * 0.66,
          head: "round", glass: L.dark, frame: L.trim, arcSteps: 4,
        });
      }
    }
  }

  // Hollowed-out stepped semicircular cavea bowl (6 concentric marble seating tiers with shaded travertine risers &
  // terracotta summa cavea colonnade rim) dropping cleanly down into a polychrome marble semicircular orchestra!
  const orchCx = sMid[0] + inX * radius * 0.26, orchCz = sMid[1] + inZ * radius * 0.26;
  const orchR = radius * 0.34;
  const giallo = ancientPaint("colouredMarble", S.gialloAntico);
  const porphyry = ancientPaint("colouredMarble", S.porphyry);
  m.oval(orchCx, y0 + m2u(0.28), orchCz, orchR, orchR, giallo, 18);
  m.oval(orchCx, y0 + m2u(0.32), orchCz, orchR * 0.56, orchR * 0.56, porphyry, 14);
  const shrink = (k: number): Point2[] => outer.map(([x, z]) => [orchCx + (x - orchCx) * k, orchCz + (z - orchCz) * k]);
  const tierFracs = [1.0, 0.9, 0.8, 0.69, 0.58, 0.47, 0.36] as const;
  const tierYs = [h, h * 0.86, h * 0.7, h * 0.54, h * 0.38, h * 0.22, m2u(2.2)] as const;
  const rings = tierFracs.map(shrink);
  for (let i = 0; i < outer.length; i++) {
    const j = (i + 1) % outer.length;
    // Skip straight scaena back edge so seating bowl opens cleanly toward the stage!
    const segLen = Math.hypot(outer[j]![0] - outer[i]![0], outer[j]![1] - outer[i]![1]);
    if (segLen > radius * 0.85) continue;
    // Outer terracotta-roofed summa cavea porticus collar crowning the cavea rim!
    const o0 = rings[0]![i]!, o1 = rings[0]![j]!, r0 = rings[1]![i]!, r1 = rings[1]![j]!;
    m.face([[o0[0], y0 + h, o0[1]], [o1[0], y0 + h, o1[1]], [r1[0], y0 + h + m2u(2.0), r1[1]], [r0[0], y0 + h + m2u(2.0), r0[1]]], roof, 0.94);
    // Concentric stepped seating terraces (vertical shaded riser + horizontal marble/travertine seat tread).
    for (let t = 1; t < rings.length - 1; t++) {
      const a0 = rings[t]![i]!, a1 = rings[t]![j]!, b0 = rings[t + 1]![i]!, b1 = rings[t + 1]![j]!;
      const yHi = y0 + tierYs[t]!, yLo = y0 + tierYs[t + 1]!;
      // Dark vertical riser drop giving clear stepped amphitheatre relief from block & orbit altitude.
      m.face([[a0[0], yHi, a0[1]], [a1[0], yHi, a1[1]], [a1[0], yLo, a1[1]], [a0[0], yLo, a0[1]]], t === 3 ? porphyry : trav, 0.62);
      // Horizontal bench tread stepping inward.
      m.face([[a0[0], yLo, a0[1]], [a1[0], yLo, a1[1]], [b1[0], yLo, b1[1]], [b0[0], yLo, b0[1]]], t % 2 === 0 ? L.trim : marble, 0.9);
    }
    // Inner marble orchestra podium parapet wall around the floor.
    const l0 = rings.at(-1)![i]!, l1 = rings.at(-1)![j]!;
    m.face([[l0[0], y0 + m2u(2.2), l0[1]], [l1[0], y0 + m2u(2.2), l1[1]], [l1[0], y0 + m2u(0.25), l1[1]], [l0[0], y0 + m2u(0.25), l0[1]]], marble, 0.72);
  }

  // Monumental polychrome marble scaenae frons (wooden pulpitum stage, dark recessed apses, two tiers of coloured columns).
  const scX = sMid[0] + inX * m2u(4.2), scZ = sMid[1] + inZ * m2u(4.2);
  m.box(scX, y0, scZ, scaenaEdge.length * 0.92, h * 0.92, m2u(6.5), marble, stageYaw);
  m.box(scX, y0 + h * 0.92, scZ, scaenaEdge.length * 0.94, m2u(1.4), m2u(7.5), roof, stageYaw);
  const deckX = sMid[0] + inX * m2u(11.0), deckZ = sMid[1] + inZ * m2u(11.0);
  m.box(deckX, y0, deckZ, scaenaEdge.length * 0.78, m2u(1.9), m2u(7.5), ancientPaint("timber", L.timber), stageYaw);
  for (const frac of [-0.28, 0, 0.28]) {
    const nx = scX + scaenaEdge.u[0] * scaenaEdge.length * frac + inX * m2u(3.3);
    const nz = scZ + scaenaEdge.u[1] * scaenaEdge.length * frac + inZ * m2u(3.3);
    m.box(nx, y0 + m2u(1.9), nz, m2u(5.2), h * 0.56, m2u(1.1), L.dark, stageYaw);
  }
  const pA: Point2 = [sMid[0] + inX * m2u(8.0) - scaenaEdge.u[0] * radius * 0.72, sMid[1] + inZ * m2u(8.0) - scaenaEdge.u[1] * radius * 0.72];
  const pB: Point2 = [sMid[0] + inX * m2u(8.0) + scaenaEdge.u[0] * radius * 0.72, sMid[1] + inZ * m2u(8.0) + scaenaEdge.u[1] * radius * 0.72];
  ancientColumnRow(m, pA, pB, opts.templeOfVenus ? 10 : 6, y0 + m2u(2.0), h * 0.42, m2u(0.44), "corinthian", stageCol, marble, stageYaw);
  ancientColumnRow(m, pA, pB, opts.templeOfVenus ? 10 : 6, y0 + m2u(2.4) + h * 0.42, h * 0.36, m2u(0.36), "corinthian", marble, gilt, stageYaw);

  let peak = y0 + h + m2u(1.6);
  if (opts.templeOfVenus) {
    // Axial marble Temple of Venus Victrix crowning the top of the Theatre of Pompey cavea!
    const apexX = sMid[0] + inX * radius * 1.02, apexZ = sMid[1] + inZ * radius * 1.02;
    const tW = m2u(18), tD = m2u(24), tBase = y0 + h - m2u(0.8), tColH = m2u(8.2);
    const tRing: Point2[] = [
      [apexX - scaenaEdge.u[0] * tW * 0.5 - inX * tD * 0.5, apexZ - scaenaEdge.u[1] * tW * 0.5 - inZ * tD * 0.5],
      [apexX + scaenaEdge.u[0] * tW * 0.5 - inX * tD * 0.5, apexZ + scaenaEdge.u[1] * tW * 0.5 - inZ * tD * 0.5],
      [apexX + scaenaEdge.u[0] * tW * 0.5 + inX * tD * 0.5, apexZ + scaenaEdge.u[1] * tW * 0.5 + inZ * tD * 0.5],
      [apexX - scaenaEdge.u[0] * tW * 0.5 + inX * tD * 0.5, apexZ - scaenaEdge.u[1] * tW * 0.5 + inZ * tD * 0.5],
    ];
    prism(m, tRing, tBase, tBase + tColH, marble, marble);
    ancientColumnRow(
      m,
      [apexX - scaenaEdge.u[0] * tW * 0.44 - inX * tD * 0.48, apexZ - scaenaEdge.u[1] * tW * 0.44 - inZ * tD * 0.48],
      [apexX + scaenaEdge.u[0] * tW * 0.44 - inX * tD * 0.48, apexZ + scaenaEdge.u[1] * tW * 0.44 - inZ * tD * 0.48],
      6, tBase, tColH, m2u(0.46), "corinthian", marble, gilt, stageYaw,
    );
    peak = Math.max(peak, ancientPedimentRoof(m, tRing, tBase + tColH, m2u(3.6), {
      roof: gilt, rib: gilt, gable: marble, tympanum: S.pompeianRed, gold: gilt, acroteria: true,
    }));
    // Armed/draped Venus Victrix statue facing east over the cavea + heroic Pompey statue outside stage!
    standingStatue(m, {
      at: [apexX - inX * tD * 0.65, apexZ - inZ * tD * 0.65], y: tBase, yaw: Math.atan2(-inZ, -inX),
      heightM: 3.4, pose: "draped", attribute: "spear", headgear: "diadem", body: marble, accent: gilt, pedestalH: 1.0,
    });
    standingStatue(m, {
      at: [sMid[0] + scaenaEdge.n[0] * m2u(3.2), sMid[1] + scaenaEdge.n[1] * m2u(3.2)], y: y0,
      yaw: Math.atan2(scaenaEdge.n[1], scaenaEdge.n[0]), heightM: 3.2, pose: "orator", attribute: "globe",
      body: marble, accent: gilt, pedestalH: 2.2, pedestalStone: marble,
    });
  }
  return peak;
}

export function drawTheatrePompei(m: CitySolids, map: CityMap, b: MapBuilding): number {
  return drawRomanTheatre(m, map, b, { tiers: 3, topM: 37, stageStone: ROME_STONES.porphyry, templeOfVenus: true });
}

export function drawTheatreBalbi(m: CitySolids, map: CityMap, b: MapBuilding): number {
  return drawRomanTheatre(m, map, b, { tiers: 2, topM: 24, stageStone: ROME_STONES.gialloAntico });
}

/** Porticus of Pompey (Hecatostylum): 162 x 128 m quadriporticus promenade with grey granite colonnade,
 *  double plane-tree garden beds, axial water basins, and Coponius's 14 Conquered Nations marble statues! */
export function drawPorticusPompei(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const marble = ancientPaint("whiteMarble", L.marble);
  const greyGr = ancientPaint("limestone", S.greyGranite);
  const roof = ancientPaint("terracotta", L.roof);
  const pod = y0 + m2u(0.6), colH = m2u(8.2), roofTop = pod + colH + m2u(2.6), wing = m2u(13);

  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, pod, L.stone, marble);
  const inner = subRect(f, -f.halfU + wing, f.halfU - wing, -f.halfV + wing, f.halfV - wing);
  // Outer back wall & colonnaded perimeter wings.
  walls(m, outer, pod, pod + colH, S.stucco);
  for (const e of edgesOf(inner)) {
    const cols = Math.max(8, Math.round(e.length / m2u(7.5)));
    ancientColumnRow(m, e.a, e.b, cols, pod, colH, m2u(0.42), "corinthian", greyGr, marble, Math.atan2(e.u[1], e.u[0]));
  }
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const o0 = outer[i]!, o1 = outer[j]!, n1 = inner[j]!, n0 = inner[i]!;
    m.face([[o0[0], roofTop, o0[1]], [o1[0], roofTop, o1[1]], [n1[0], pod + colH + m2u(0.9), n1[1]], [n0[0], pod + colH + m2u(0.9), n0[1]]], roof, 0.92);
  }
  // Lush landscaped garden court: double rows of Mediterranean plane trees on green beds, axial marble water canal & 14 Nations!
  const trunk = ancientPaint("timber", L.timber);
  const leafDark = "#3f5f32", leafBright = "#587d44";
  for (const side of [-1, 1] as const) {
    const [gx, gz] = f.at(0, side * (f.halfV * 0.42));
    m.box(gx, pod, gz, (f.halfU - wing) * 1.72, m2u(0.28), m2u(18), L.foliage, f.yaw);
    // Double colonnade of shaded plane trees (Platanus orientalis, Propertius 2.32.13) flanking the water basin!
    for (let k = -3; k <= 3; k++) {
      const tu = k * ((f.halfU - wing) * 0.23);
      for (const tvOff of [-m2u(4.2), m2u(4.2)]) {
        const [tx, tz] = f.at(tu, side * (f.halfV * 0.42) + tvOff);
        lathe(m, tx, tz, [[m2u(0.42), pod + m2u(0.28)], [m2u(0.28), pod + m2u(4.4)]], 6, trunk);
        lathe(m, tx, tz, [
          [m2u(1.4), pod + m2u(3.8)], [m2u(3.4), pod + m2u(5.8)], [m2u(2.9), pod + m2u(8.2)], [m2u(0.4), pod + m2u(9.6)],
        ], 7, (k & 1) === 0 ? leafDark : leafBright);
      }
      // 7 marble personified Nation statues along each flank of the colonnade (14 total, Pliny NH 36.41)!
      const su = k * ((f.halfU - wing) * 0.25);
      standingStatue(m, {
        at: f.at(su, side * (f.halfV - wing - m2u(3.2))), y: pod, yaw: f.yaw + (side > 0 ? -Math.PI / 2 : Math.PI / 2),
        heightM: 2.3, pose: "draped", attribute: "scroll", body: marble, pedestalH: 1.0, pedestalStone: L.stone,
      });
    }
  }
  // Central axial marble fountain canal running down the length of the garden!
  const [wx, wz] = f.at(0, 0);
  m.box(wx, pod, wz, (f.halfU - wing) * 1.68, m2u(0.45), m2u(9.0), marble, f.yaw);
  m.box(wx, pod + m2u(0.42), wz, (f.halfU - wing) * 1.62, m2u(0.1), m2u(7.4), L.water, f.yaw);
  return roofTop + m2u(0.5);
}

/** Crypta Balbi: two-storey vaulted brick/travertine quadriporticus with eastern semicircular marble exedra,
 *  central monument altar, public latrine wing and open portico courtyard. */
export function drawCryptaBalbi(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, B = ROME_BRICK_LOOK;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const brick = ancientPaint("latericium", B.brick);
  const trav = ancientPaint("limestone", L.wall);
  const marble = ancientPaint("whiteMarble", L.marble);
  const roof = ancientPaint("terracotta", L.roof);
  const pod = y0 + m2u(0.5), h = m2u(10.5), wing = m2u(9.5);

  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, pod, L.stone, trav);
  walls(m, outer, pod, pod + h, brick);
  for (const e of edgesOf(outer)) band(m, e, pod + h - m2u(0.7), m2u(0.7), 0.16, trav);
  const inner = subRect(f, -f.halfU + wing, f.halfU - wing, -f.halfV + wing, f.halfV - wing);
  for (const e of edgesOf(inner)) {
    ancientColumnRow(m, e.a, e.b, Math.max(5, Math.round(e.length / m2u(6.0))), pod, m2u(8.2), m2u(0.38), "doric", trav, marble, Math.atan2(e.u[1], e.u[0]));
  }
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    m.face([[outer[i]![0], pod + h + m2u(1.4), outer[i]![1]], [outer[j]![0], pod + h + m2u(1.4), outer[j]![1]],
      [inner[j]![0], pod + m2u(8.5), inner[j]![1]], [inner[i]![0], pod + m2u(8.5), inner[i]![1]]], roof, 0.9);
  }
  // Eastern semicircular exedra + central inscribed altar monument in courtyard.
  const [ex, ez] = f.at(f.halfU - wing * 0.4, 0);
  lathe(m, ex, ez, [[m2u(7.5), pod], [m2u(7.5), pod + h]], 12, marble);
  const [ax, az] = f.at(0, 0);
  m.box(ax, pod, az, m2u(6.5), m2u(2.2), m2u(6.5), marble, f.yaw);
  return pod + h + m2u(1.8);
}

/** Curia of Pompey (walled exedra behind Largo Argentina) & Diribitorium (open-air vote-counting enclosure). */
export function drawCuriaPompei(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, y0 = landmarkBaseY(map, b);
  const tuff = ancientPaint("greyTuff", L.stone), marble = ancientPaint("whiteMarble", L.marble);
  retainingPlinth(m, map, b.rings[0] ?? [], y0, tuff);
  prism(m, b.rings[0] ?? [], y0, y0 + m2u(10.5), tuff, marble);
  return ancientPedimentRoof(m, b.rings[0] ?? [], y0 + m2u(10.5), m2u(2.8), {
    roof: ancientPaint("terracotta", L.roof), rib: L.roofRib, gable: marble, tympanum: L.stone,
  });
}

export function drawDiribitorium(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, B = ROME_BRICK_LOOK;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const wallMat = ancientPaint("plaster", ROME_STONES.stucco);
  const trav = ancientPaint("limestone", L.wall);
  const h = m2u(13.5);
  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, y0 + m2u(0.6), trav, trav);
  // Open-air monumental enclosure (unroofed after AD 80 fire per Cassius Dio 66.24) with buttressed perimeter walls!
  const wallT = m2u(3.2);
  for (const ring of [
    subRect(f, -f.halfU, f.halfU, -f.halfV, -f.halfV + wallT),
    subRect(f, -f.halfU, f.halfU, f.halfV - wallT, f.halfV),
    subRect(f, -f.halfU, -f.halfU + wallT, -f.halfV + wallT, f.halfV - wallT),
    subRect(f, f.halfU - wallT, f.halfU, -f.halfV + wallT, f.halfV - wallT),
  ]) {
    prism(m, ring, y0 + m2u(0.6), y0 + h, wallMat, B.brick);
  }
  return y0 + h + m2u(0.5);
}
