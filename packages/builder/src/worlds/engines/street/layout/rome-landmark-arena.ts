// Imperial Rome (AD 320) spectacle landmarks: Flavian Amphitheatre (Colosseum), Circus Maximus, and Theatre of Marcellus.
// Every exterior is aligned to its mapped footprint via landmarkFrame, lifted onto its terrain base with retaining
// substructures, and built to published metric dimensions (LTUR / Lanciani / Lancaster).
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import {
  band, cap, edgesOf, facing, landmarkBaseY, landmarkFrame, lathe, onEdge, opening, pilaster, prism, retainingPlinth, walls,
  type LandmarkFrame,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { ROME_MARBLE_LOOK, ROME_TRAVERTINE_LOOK } from "./skin-rome-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const metres = (m: number): number => m / CITY_UNIT;
const TAU = Math.PI * 2;

export const COLOSSEUM_TOP = metres(48.5);
export const CIRCUS_TOP = metres(34);
export const THEATRE_MARCELLUS_TOP = metres(34);

function ovalRing(f: LandmarkFrame, rx: number, rz: number, sides: number): Point2[] {
  return Array.from({ length: sides }, (_, i): Point2 => {
    const a = (i * TAU) / sides;
    return f.at(rx * Math.cos(a), rz * Math.sin(a));
  });
}

function ovalSlopedBand(m: CitySolids, outer: readonly Point2[], inner: readonly Point2[], yOuter: number, yInner: number, color: string, light = 0.92): void {
  const n = outer.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    m.face(
      [[outer[i]![0], yOuter, outer[i]![1]], [outer[j]![0], yOuter, outer[j]![1]], [inner[j]![0], yInner, inner[j]![1]], [inner[i]![0], yInner, inner[i]![1]]],
      color,
      light,
    );
  }
}

function ovalRiser(m: CitySolids, ring: readonly Point2[], y0: number, y1: number, color: string): void {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, a = ring[i]!, b = ring[j]!;
    const dx = b[0] - a[0], dz = b[1] - a[1], len = Math.hypot(dx, dz) || 1;
    m.face([[a[0], y0, a[1]], [b[0], y0, b[1]], [b[0], y1, b[1]], [a[0], y1, a[1]]], color, facing([-dz / len, dx / len]));
  }
}

/** Flavian Amphitheatre (Colosseum): 189 x 156 m, 48.5 m tall, 80 travertine arcade bays per tier (Tuscan, Ionic,
 *  Corinthian), attic with pilasters, bronze clipei, 240 corbels and mast sockets, sloped cavea with praecinctiones,
 *  and 83 x 48 m arena floor with visible hypogeum corridor walls. */
export function drawColosseum(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, f = landmarkFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b);
  const rx = f.halfU, rz = f.halfV, bays = 80;
  // Published storey heights (Lancaster / Wilson Jones): Tier 1 Tuscan 10.5 m, Tier 2 Ionic 11.8 m (22.3),
  // Tier 3 Corinthian 11.7 m (34.0), Attic 14.5 m (48.5 m total).
  const h1 = y0 + metres(10.5), h2 = y0 + metres(22.3), h3 = y0 + metres(34.0), topH = y0 + COLOSSEUM_TOP;
  const outer = ovalRing(f, rx, rz, bays), rim = ovalRing(f, rx * 0.92, rz * 0.92, bays);
  retainingPlinth(m, map, outer, y0, L.stone);

  // Outer 4-storey travertine drum shell and continuous projecting entablature cornices.
  walls(m, outer, y0, topH, L.wall);
  for (const [cy, ch, out] of [
    [h1 - metres(1.3), metres(1.3), 1.012],
    [h2 - metres(1.3), metres(1.3), 1.012],
    [h3 - metres(1.3), metres(1.3), 1.012],
    [topH - metres(1.15), metres(1.15), 1.018],
  ] as const) {
    const cornice = ovalRing(f, rx * out, rz * out, bays);
    ovalRiser(m, cornice, cy, cy + ch, L.marble);
    ovalSlopedBand(m, cornice, outer, cy + ch, cy + ch, L.trim, 0.95);
  }

  // 80 bays: Tuscan (tier 1), Ionic (tier 2), Corinthian (tier 3) engaged half-columns + arches, and Corinthian attic.
  const edges = edgesOf(outer);
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i]!, mid = e.length * 0.5, yaw = Math.atan2(e.u[1], e.u[0]);
    const [px, pz] = onEdge(e, 0, 0.14);

    // Tier 1: Tuscan engaged half-column (sturdy shaft + plain square abacus capital) + 80 round arches.
    m.box(px, y0, pz, metres(0.95), metres(9.1), metres(0.65), L.trim, yaw);
    m.box(px, y0 + metres(8.7), pz, metres(1.25), metres(0.5), metres(0.85), L.marble, yaw);
    opening(m, e, { at: mid, y: y0 + metres(0.4), width: e.length * 0.6, height: metres(7.2), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });

    // Tier 2: Ionic engaged half-column (pedestal + parapet + wider Ionic volute capital) + 80 arches.
    m.box(px, h1, pz, metres(1.15), metres(1.5), metres(0.75), L.stone, yaw);
    m.box(px, h1 + metres(1.5), pz, metres(0.85), metres(8.8), metres(0.6), L.trim, yaw);
    m.box(px, h1 + metres(9.9), pz, metres(1.35), metres(0.55), metres(0.75), L.marble, yaw);
    opening(m, e, { at: mid, y: h1 + metres(1.4), width: e.length * 0.56, height: metres(6.8), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });

    // Tier 3: Corinthian engaged half-column (pedestal + slender shaft + tall flared Corinthian capital) + 80 arches.
    m.box(px, h2, pz, metres(1.1), metres(1.5), metres(0.72), L.stone, yaw);
    m.box(px, h2 + metres(1.5), pz, metres(0.78), metres(8.4), metres(0.55), L.trim, yaw);
    m.box(px, h2 + metres(9.5), pz, metres(1.28), metres(0.95), metres(0.82), L.marble, yaw);
    opening(m, e, { at: mid, y: h2 + metres(1.4), width: e.length * 0.54, height: metres(6.5), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });

    // Tier 4 (Attic, 34.0-48.5 m): 80 flat Corinthian pilasters, alternating 40 square windows and 40 gilded bronze clipei.
    pilaster(m, e, 0, h3, metres(13.3), metres(0.85), 0.14, L.marble);
    if (i % 2 === 0) {
      opening(m, e, { at: mid, y: h3 + metres(3.6), width: e.length * 0.34, height: metres(3.5), head: "square", glass: L.dark, frame: L.trim });
    } else {
      const [sx, sz] = onEdge(e, mid, 0.1);
      m.box(sx, h3 + metres(4.2), sz, metres(2.1), metres(2.1), metres(0.28), L.gold, yaw);
    }

    // 240 projecting travertine corbels (3 per bay at ~43.5 m) and matching cornice mast sockets (for the velarium poles).
    for (const frac of [0.22, 0.5, 0.78]) {
      const [cx, cz] = onEdge(e, e.length * frac, 0.18);
      m.box(cx, h3 + metres(9.2), cz, metres(0.42), metres(0.95), metres(0.55), L.marble, yaw);
      m.box(cx, topH - metres(1.05), cz, metres(0.46), metres(1.1), metres(0.52), L.dark, yaw);
    }
    // Slender timber velarium masts rising from every second bay's centre socket.
    if (i % 2 === 0) {
      const [mx, mz] = onEdge(e, mid, 0.14);
      m.box(mx, topH - metres(0.5), mz, metres(0.22), metres(4.0), metres(0.22), "#6e523a", yaw);
    }
  }

  // Attic walkway crown & inner porticus in summa cavea colonnade rim.
  ovalSlopedBand(m, outer, rim, topH, topH, L.marble, 0.96);
  const porticusInner = ovalRing(f, rx * 0.85, rz * 0.85, 40);
  ovalSlopedBand(m, ovalRing(f, rx * 0.92, rz * 0.92, 40), porticusInner, topH - metres(0.9), topH - metres(1.6), L.roof, 0.88);

  // Sloped marble cavea (summa, media, ima cavea) separated by distinct vertical praecinctiones retaining walls & aisles.
  const caveaSides = 40;
  const arenaRx = metres(41.5), arenaRz = metres(24.0), podiumTop = y0 + metres(4.2);
  const bands: readonly [rOut: number, rIn: number, yOut: number, yIn: number, praecH: number][] = [
    // Summa cavea (upper sloped seating bank) -> praecinctio wall
    [0.85, 0.71, topH - metres(5.5), y0 + metres(26.5), metres(2.8)],
    // Media cavea (middle sloped seating bank) -> praecinctio wall
    [0.69, 0.56, y0 + metres(23.7), y0 + metres(14.8), metres(2.4)],
    // Ima cavea (senatorial & equestrian sloped marble seating) -> podium parapet
    [0.54, 0.45, y0 + metres(12.4), podiumTop + metres(1.4), metres(1.4)],
  ];
  for (const [fOut, fIn, yOut, yIn, pH] of bands) {
    const rOut = ovalRing(f, rx * fOut, rz * fOut, caveaSides);
    const rIn = ovalRing(f, rx * fIn, rz * fIn, caveaSides);
    const rWalk = ovalRing(f, rx * (fIn - 0.02), rz * (fIn - 0.02), caveaSides);
    ovalSlopedBand(m, rOut, rIn, yOut, yIn, L.marble, 0.91);
    ovalSlopedBand(m, rIn, rWalk, yIn, yIn, L.stone, 0.86); // Praecinctio aisle walkway
    ovalRiser(m, rWalk, yIn - pH, yIn, L.trim); // Vertical praecinctio retaining wall
  }

  // Senatorial marble podium wall (4.2 m) ringing the 83 x 48 m oval arena floor.
  const arenaRing = ovalRing(f, arenaRx, arenaRz, caveaSides);
  const pitY = y0 + metres(0.35), deckY = y0 + metres(1.35);
  ovalRiser(m, arenaRing, deckY, podiumTop, L.marble);
  // Outer timber-and-sand arena floor around the central hypogeum hatch/cutaway.
  const hypoOuter = ovalRing(f, arenaRx * 0.68, arenaRz * 0.64, caveaSides);
  ovalSlopedBand(m, arenaRing, hypoOuter, deckY, deckY, L.sand, 0.95);
  // Subterranean hypogeum floor + concentric elliptical and axial tuff/brick corridor walls beneath the arena.
  cap(m, hypoOuter, pitY, "#6c5d4e", 0.82);
  ovalRiser(m, hypoOuter, pitY, deckY, L.brick);
  for (const scale of [0.5, 0.32]) {
    const wallRing = ovalRing(f, arenaRx * scale, arenaRz * scale, 24);
    ovalRiser(m, wallRing, pitY, deckY - metres(0.1), L.brick);
  }
  // Central axial hypogeum corridor and transverse lift-shaft walls.
  for (const side of [-1, 1] as const) {
    const [wx, wz] = f.at(0, side * metres(3.2));
    m.box(wx, pitY, wz, arenaRx * 1.24, deckY - pitY - metres(0.08), metres(0.9), L.brick, f.yaw);
  }
  for (const frac of [-0.45, -0.22, 0, 0.22, 0.45]) {
    const [tx, tz] = f.at(arenaRx * frac, 0);
    m.box(tx, pitY, tz, metres(0.8), deckY - pitY - metres(0.12), arenaRz * 1.05, L.stone, f.yaw);
  }
  return y0 + COLOSSEUM_TOP;
}

/** Circus Maximus: 590 x 134 m chariot stadium, curved sphendone with triumphal arch, 12 carceres & spina with obelisk. */
export function drawCircusMaximus(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, f = landmarkFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b);
  const outer = b.rings[0] ?? [], wallH = y0 + metres(19), trackY = y0 + metres(0.45);
  retainingPlinth(m, map, outer, y0, L.stone);
  walls(m, outer, y0, wallH, L.stone);
  for (const e of edgesOf(outer, 2)) {
    band(m, e, y0 + metres(7.5), metres(0.8), 0.12, L.marble);
    band(m, e, wallH - metres(1.0), metres(1.0), 0.16, L.marble);
    const bays = Math.max(2, Math.round(e.length / metres(10)));
    for (let i = 0; i < bays; i++) {
      opening(m, e, { at: (i + 0.5) * e.length / bays, y: y0 + metres(0.4), width: e.length / bays * 0.56, height: metres(5.8), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });
      opening(m, e, { at: (i + 0.5) * e.length / bays, y: y0 + metres(9.2), width: e.length / bays * 0.44, height: metres(4.8), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });
    }
  }
  const halfL = f.halfU, halfW = f.halfV, standW = metres(26);
  const trackHalfW = Math.max(metres(20), halfW - standW);
  const rect = (u0: number, u1: number, v0: number, v1: number): Point2[] => [f.at(u0, v0), f.at(u1, v0), f.at(u1, v1), f.at(u0, v1)];
  cap(m, rect(-halfL + metres(24), halfL - metres(26), -trackHalfW, trackHalfW), trackY, L.sand, 0.96);
  for (const side of [-1, 1] as const) {
    for (let k = 0; k < 3; k++) {
      const innerV = side * (trackHalfW + (standW * k) / 3);
      const outerV = side * (trackHalfW + (standW * (k + 1)) / 3);
      const v0 = Math.min(innerV, outerV), v1 = Math.max(innerV, outerV);
      const h = y0 + metres(5.5 + k * 4.5);
      prism(m, rect(-halfL + metres(22), halfL - metres(28), v0, v1), trackY, h, L.marble, k === 2 ? L.roof : L.trim);
    }
  }
  prism(m, rect(halfL - metres(28), halfL - metres(4), -halfW * 0.85, halfW * 0.85), trackY, wallH, L.marble, L.marble);
  const [archX, archZ] = f.at(halfL - metres(14), 0);
  m.box(archX, wallH, archZ, metres(14), metres(8), metres(22), L.marble, f.yaw);
  m.box(archX, wallH + metres(8), archZ, metres(8), metres(4), metres(10), L.gold, f.yaw);
  prism(m, rect(-halfL + metres(2), -halfL + metres(22), -halfW * 0.9, halfW * 0.9), y0, y0 + metres(14), L.wall, L.roof);
  for (const side of [-1, 1] as const) {
    const [tx, tz] = f.at(-halfL + metres(11), side * (halfW - metres(10)));
    m.box(tx, y0, tz, metres(16), metres(24), metres(16), L.stone, f.yaw);
    m.box(tx, y0 + metres(24), tz, metres(17), metres(1.5), metres(17), L.marble, f.yaw);
  }
  const spinaHalf = Math.min(halfL * 0.56, metres(168));
  prism(m, rect(-spinaHalf, spinaHalf, -metres(4.2), metres(4.2)), trackY, y0 + metres(3.2), L.marble, L.trim);
  prism(m, rect(-spinaHalf * 0.72, -metres(16), -metres(2.2), metres(2.2)), y0 + metres(3.2), y0 + metres(3.6), L.water, L.water);
  prism(m, rect(metres(16), spinaHalf * 0.72, -metres(2.2), metres(2.2)), y0 + metres(3.2), y0 + metres(3.6), L.water, L.water);
  m.box(f.cx, y0 + metres(3.2), f.cz, metres(6), metres(5.5), metres(6), L.marble, f.yaw);
  lathe(m, f.cx, f.cz, [[metres(1.8), y0 + metres(8.7)], [metres(1.1), y0 + metres(29.5)], [0, y0 + metres(32.5)]], 4, "#9c5646", f.yaw + Math.PI / 4);
  for (const end of [-1, 1] as const) {
    const [mx, mz] = f.at(end * (spinaHalf + metres(4)), 0);
    lathe(m, mx, mz, [[metres(2.6), y0 + metres(2.5)], [metres(0.5), y0 + metres(10.5)], [0, y0 + metres(11.5)]], 8, L.gold);
  }
  const [px, pz] = f.at(0, -halfW + metres(11));
  m.box(px, wallH, pz, metres(34), metres(6.5), metres(14), L.marble, f.yaw);
  m.box(px, wallH + metres(6.5), pz, metres(36), metres(1.2), metres(16), L.roof, f.yaw);
  return y0 + CIRCUS_TOP;
}

/** Theatre of Marcellus: 130 m travertine semicircular arcade (32 m tall) with interior cavea and marble scaenae frons. */
export function drawTheatreMarcellus(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, f = landmarkFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b);
  const outer = b.rings[0] ?? [], wallH = y0 + metres(32);
  retainingPlinth(m, map, outer, y0, L.stone);
  walls(m, outer, y0, wallH, L.wall);
  for (const e of edgesOf(outer, 1.5)) {
    band(m, e, y0 + metres(10.5), metres(0.85), 0.12, L.marble);
    band(m, e, y0 + metres(21.5), metres(0.85), 0.12, L.marble);
    band(m, e, wallH - metres(1.1), metres(1.1), 0.16, L.marble);
    const bays = Math.max(1, Math.round(e.length / metres(6.8)));
    for (let i = 0; i < bays; i++) {
      const at = (i + 0.5) * e.length / bays;
      opening(m, e, { at, y: y0 + metres(0.5), width: e.length / bays * 0.54, height: metres(7.4), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });
      opening(m, e, { at, y: y0 + metres(11.8), width: e.length / bays * 0.5, height: metres(7.2), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });
    }
  }
  cap(m, outer, y0 + metres(10), L.stone, 0.9);
  const [sx, sz] = f.at(0, f.halfV * 0.62);
  m.box(sx, y0, sz, f.halfU * 1.75, metres(32), metres(9), L.marble, f.yaw);
  m.box(sx, wallH, sz, f.halfU * 1.8, metres(1.6), metres(10), L.roof, f.yaw);
  const orch: Point3[] = Array.from({ length: 12 }, (_, i): Point3 => {
    const a = (i * TAU) / 12, [px, pz] = f.at(metres(16) * Math.cos(a), f.halfV * 0.18 + metres(16) * Math.sin(a));
    return [px, y0 + metres(10.15), pz];
  });
  m.face(orch, L.marble, 0.96);
  return y0 + THEATRE_MARCELLUS_TOP;
}
