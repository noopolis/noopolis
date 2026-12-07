// Imperial Rome (AD 320) spectacle landmarks: Flavian Amphitheatre (Colosseum), Circus Maximus, and Theatre of Marcellus.
// Every exterior is aligned to its mapped footprint via orientedBox and built to published metric dimensions.
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { orientedBox } from "../../../shared/layout/footprint-geometry.ts";
import { band, cap, edgesOf, facing, lathe, onEdge, opening, pilaster, prism, walls } from "./amsterdam-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { ROME_MARBLE_LOOK, ROME_TRAVERTINE_LOOK } from "./skin-rome-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const metres = (m: number): number => m / CITY_UNIT;
const TAU = Math.PI * 2;

export const COLOSSEUM_TOP = metres(52);
export const CIRCUS_TOP = metres(34);
export const THEATRE_MARCELLUS_TOP = metres(34);

interface Frame2 {
  cx: number;
  cz: number;
  u: Point2;
  v: Point2;
  halfU: number;
  halfV: number;
  yaw: number;
  at(su: number, sv: number): Point2;
}

export function landmarkFrame(ring: readonly Point2[]): Frame2 {
  const { u, v, lo, hi } = orientedBox(ring);
  const midU = (lo[0] + hi[0]) / 2, midV = (lo[1] + hi[1]) / 2;
  const cx = u[0] * midU + v[0] * midV, cz = u[1] * midU + v[1] * midV;
  const halfU = (hi[0] - lo[0]) / 2, halfV = (hi[1] - lo[1]) / 2;
  const yaw = Math.atan2(u[1], u[0]);
  return { cx, cz, u, v, halfU, halfV, yaw, at: (su, sv) => [cx + u[0] * su + v[0] * sv, cz + u[1] * su + v[1] * sv] };
}

function ovalRing(f: Frame2, rx: number, rz: number, sides: number): Point2[] {
  return Array.from({ length: sides }, (_, i): Point2 => {
    const a = (i * TAU) / sides;
    return f.at(rx * Math.cos(a), rz * Math.sin(a));
  });
}

function ovalBand(m: CitySolids, outer: readonly Point2[], inner: readonly Point2[], y: number, color: string, light = 0.94): void {
  const n = outer.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    m.face([[outer[i]![0], y, outer[i]![1]], [outer[j]![0], y, outer[j]![1]], [inner[j]![0], y, inner[j]![1]], [inner[i]![0], y, inner[i]![1]]], color, light);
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

/** Flavian Amphitheatre (Colosseum): 189 x 156 m, 48.5 m tall, 4 travertine storeys, stepped cavea & timber-sand arena. */
export function drawColosseum(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, f = landmarkFrame(b.rings[0] ?? []);
  const rx = f.halfU, rz = f.halfV, sides = 36;
  const h1 = metres(10.5), h2 = metres(22.3), h3 = metres(34.0), topH = metres(48.5);
  const outer = ovalRing(f, rx, rz, sides), rim = ovalRing(f, rx * 0.92, rz * 0.92, sides);
  // Outer 4-storey travertine wall shell with engaged piers, cornice bands and 3 tiers of open arcades.
  walls(m, outer, 0, topH, L.wall);
  for (const e of edgesOf(outer)) {
    for (const y of [h1, h2, h3, topH - metres(1.1)]) band(m, e, y - metres(0.9), metres(0.95), 0.14, L.marble);
    pilaster(m, e, 0, 0, topH, metres(1.1), 0.12, L.trim);
    // 3 arcaded storeys (Tuscan, Ionic, Corinthian) + attic rectangular windows & bronze shields.
    opening(m, e, { at: e.length * 0.5, y: metres(0.6), width: e.length * 0.54, height: metres(7.4), head: "round", glass: L.dark, frame: L.trim });
    opening(m, e, { at: e.length * 0.5, y: h1 + metres(1.2), width: e.length * 0.5, height: metres(7.2), head: "round", glass: L.dark, frame: L.trim });
    opening(m, e, { at: e.length * 0.5, y: h2 + metres(1.2), width: e.length * 0.48, height: metres(7.0), head: "round", glass: L.dark, frame: L.trim });
    opening(m, e, { at: e.length * 0.5, y: h3 + metres(4.2), width: e.length * 0.3, height: metres(3.6), head: "square", glass: L.dark, frame: L.trim });
  }
  // Attic gallery walkway ring + 24 velarium masts & crimson-purple shade canopy valance.
  ovalBand(m, outer, rim, topH, L.marble, 0.96);
  const velarium = ovalRing(f, rx * 0.86, rz * 0.86, sides);
  ovalBand(m, rim, velarium, topH - metres(1.8), L.accent, 0.88);
  for (let i = 0; i < 24; i++) {
    const a = (i * TAU) / 24, [mx, mz] = f.at(rx * 0.96 * Math.cos(a), rz * 0.96 * Math.sin(a));
    m.box(mx, topH, mz, metres(0.45), metres(3.4), metres(0.45), L.dark, a);
  }
  // Stepped marble/travertine cavea descending inward to the 4 m senatorial podium and 83 x 48 m sandy arena floor.
  const tiers = 5, arenaRx = rx * 0.45, arenaRz = rz * 0.34, podiumTop = metres(4.2);
  for (let k = 0; k < tiers; k++) {
    const t0 = k / tiers, t1 = (k + 1) / tiers;
    const r0 = ovalRing(f, rx * 0.92 - (rx * 0.92 - arenaRx) * t0, rz * 0.92 - (rz * 0.92 - arenaRz) * t0, sides);
    const r1 = ovalRing(f, rx * 0.92 - (rx * 0.92 - arenaRx) * t1, rz * 0.92 - (rz * 0.92 - arenaRz) * t1, sides);
    const y = topH - metres(3.8) - (topH - metres(3.8) - podiumTop) * t0;
    const nextY = topH - metres(3.8) - (topH - metres(3.8) - podiumTop) * t1;
    ovalBand(m, r0, r1, y, k % 2 === 0 ? L.marble : L.stone, 0.92);
    ovalRiser(m, r1, nextY, y, L.trim);
  }
  const arenaRing = ovalRing(f, arenaRx, arenaRz, sides);
  ovalRiser(m, arenaRing, metres(0.5), podiumTop, L.marble);
  cap(m, arenaRing, metres(0.55), L.sand, 0.95);
  // Subtle hypogeum timber trapdoor axis across the sand.
  m.box(f.cx, metres(0.58), f.cz, arenaRx * 1.4, metres(0.1), metres(2.8), L.stone, f.yaw);
  return COLOSSEUM_TOP;
}

/** Circus Maximus: 590 x 134 m chariot stadium, curved sphendone with triumphal arch, 12 carceres & spina with obelisk. */
export function drawCircusMaximus(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, f = landmarkFrame(b.rings[0] ?? []);
  const outer = b.rings[0] ?? [], wallH = metres(19), trackY = metres(0.45);
  // Outer travertine/marble grandstand facade with rhythmic lower arcades.
  walls(m, outer, 0, wallH, L.stone);
  for (const e of edgesOf(outer, 2)) {
    band(m, e, metres(7.5), metres(0.8), 0.12, L.marble);
    band(m, e, wallH - metres(1.0), metres(1.0), 0.16, L.marble);
    const bays = Math.max(2, Math.round(e.length / metres(10)));
    for (let i = 0; i < bays; i++) {
      opening(m, e, { at: (i + 0.5) * e.length / bays, y: metres(0.4), width: e.length / bays * 0.56, height: metres(5.8), head: "round", glass: L.dark, frame: L.trim });
      opening(m, e, { at: (i + 0.5) * e.length / bays, y: metres(9.2), width: e.length / bays * 0.44, height: metres(4.8), head: "round", glass: L.dark, frame: L.trim });
    }
  }
  // Stepped cavea banks on both long sides & curved sphendone end, framing the recessed sand racing track.
  const halfL = f.halfU, halfW = f.halfV, standW = metres(26);
  const trackHalfW = Math.max(metres(20), halfW - standW);
  const rect = (u0: number, u1: number, v0: number, v1: number): Point2[] => [f.at(u0, v0), f.at(u1, v0), f.at(u1, v1), f.at(u0, v1)];
  // Sand track floor.
  cap(m, rect(-halfL + metres(24), halfL - metres(26), -trackHalfW, trackHalfW), trackY, L.sand, 0.96);
  // North and South stepped seating banks (3 terraces each).
  for (const side of [-1, 1] as const) {
    for (let k = 0; k < 3; k++) {
      const innerV = side * (trackHalfW + (standW * k) / 3);
      const outerV = side * (trackHalfW + (standW * (k + 1)) / 3);
      const v0 = Math.min(innerV, outerV), v1 = Math.max(innerV, outerV);
      const h = metres(5.5 + k * 4.5);
      prism(m, rect(-halfL + metres(22), halfL - metres(28), v0, v1), trackY, h, L.marble, k === 2 ? L.roof : L.trim);
    }
  }
  // Curved sphendone gallery at +u end with Arch of Titus in the Circus.
  prism(m, rect(halfL - metres(28), halfL - metres(4), -halfW * 0.85, halfW * 0.85), trackY, wallH, L.marble, L.marble);
  const [archX, archZ] = f.at(halfL - metres(14), 0);
  m.box(archX, wallH, archZ, metres(14), metres(8), metres(22), L.marble, f.yaw);
  m.box(archX, wallH + metres(8), archZ, metres(8), metres(4), metres(10), L.gold, f.yaw);
  // Carceres (12 chariot starting gates) & Oppidum towers at -u end.
  prism(m, rect(-halfL + metres(2), -halfL + metres(22), -halfW * 0.9, halfW * 0.9), 0, metres(14), L.wall, L.roof);
  for (const side of [-1, 1] as const) {
    const [tx, tz] = f.at(-halfL + metres(11), side * (halfW - metres(10)));
    m.box(tx, 0, tz, metres(16), metres(24), metres(16), L.stone, f.yaw);
    m.box(tx, metres(24), tz, metres(17), metres(1.5), metres(17), L.marble, f.yaw);
  }
  // Central 335 m marble Spina barrier with water basins, Flaminian red-granite obelisk, and twin gilded Metae cones.
  const spinaHalf = Math.min(halfL * 0.56, metres(168));
  prism(m, rect(-spinaHalf, spinaHalf, -metres(4.2), metres(4.2)), trackY, metres(3.2), L.marble, L.trim);
  prism(m, rect(-spinaHalf * 0.72, -metres(16), -metres(2.2), metres(2.2)), metres(3.2), metres(3.6), L.water, L.water);
  prism(m, rect(metres(16), spinaHalf * 0.72, -metres(2.2), metres(2.2)), metres(3.2), metres(3.6), L.water, L.water);
  // Flaminian Obelisk at centre of spina (32 m total with pedestal).
  m.box(f.cx, metres(3.2), f.cz, metres(6), metres(5.5), metres(6), L.marble, f.yaw);
  lathe(m, f.cx, f.cz, [[metres(1.8), metres(8.7)], [metres(1.1), metres(29.5)], [0, metres(32.5)]], 4, "#9c5646", f.yaw + Math.PI / 4);
  for (const end of [-1, 1] as const) {
    const [mx, mz] = f.at(end * (spinaHalf + metres(4)), 0);
    lathe(m, mx, mz, [[metres(2.6), metres(2.5)], [metres(0.5), metres(10.5)], [0, metres(11.5)]], 8, L.gold);
  }
  // Imperial Pulvinar box on the Palatine side (-v).
  const [px, pz] = f.at(0, -halfW + metres(11));
  m.box(px, wallH, pz, metres(34), metres(6.5), metres(14), L.marble, f.yaw);
  m.box(px, wallH + metres(6.5), pz, metres(36), metres(1.2), metres(16), L.roof, f.yaw);
  return CIRCUS_TOP;
}

/** Theatre of Marcellus: 130 m travertine semicircular arcade (32 m tall) with interior cavea and marble scaenae frons. */
export function drawTheatreMarcellus(m: CitySolids, _map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, f = landmarkFrame(b.rings[0] ?? []);
  const outer = b.rings[0] ?? [], wallH = metres(32);
  walls(m, outer, 0, wallH, L.wall);
  for (const e of edgesOf(outer, 1.5)) {
    band(m, e, metres(10.5), metres(0.85), 0.12, L.marble);
    band(m, e, metres(21.5), metres(0.85), 0.12, L.marble);
    band(m, e, wallH - metres(1.1), metres(1.1), 0.16, L.marble);
    const bays = Math.max(1, Math.round(e.length / metres(6.8)));
    for (let i = 0; i < bays; i++) {
      const at = (i + 0.5) * e.length / bays;
      opening(m, e, { at, y: metres(0.5), width: e.length / bays * 0.54, height: metres(7.4), head: "round", glass: L.dark, frame: L.trim });
      opening(m, e, { at, y: metres(11.8), width: e.length / bays * 0.5, height: metres(7.2), head: "round", glass: L.dark, frame: L.trim });
    }
  }
  // Interior stepped semicircular cavea and tall marble Scaenae Frons stage wall along the flat edge.
  cap(m, outer, metres(10), L.stone, 0.9);
  const [sx, sz] = f.at(0, f.halfV * 0.62);
  m.box(sx, 0, sz, f.halfU * 1.75, wallH, metres(9), L.marble, f.yaw);
  m.box(sx, wallH, sz, f.halfU * 1.8, metres(1.6), metres(10), L.roof, f.yaw);
  // Orchestra marble floor in front of stage.
  const [ox, oz] = f.at(0, f.halfV * 0.18);
  const orch: Point3[] = Array.from({ length: 12 }, (_, i): Point3 => {
    const a = (i * TAU) / 12, [px, pz] = f.at(metres(16) * Math.cos(a), f.halfV * 0.18 + metres(16) * Math.sin(a));
    return [px, metres(10.15), pz];
  });
  m.face(orch, L.marble, 0.96);
  void ox; void oz;
  return THEATRE_MARCELLUS_TOP;
}
