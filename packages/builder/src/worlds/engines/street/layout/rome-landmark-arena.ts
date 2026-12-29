// Imperial Rome (AD 320) spectacle landmarks: Flavian Amphitheatre (Colosseum), Circus Maximus, and Theatre of Marcellus.
// Every exterior is aligned to its mapped footprint via landmarkFrame, lifted onto its terrain base with retaining
// substructures, and built to published metric dimensions (LTUR / Lanciani / Lancaster / Humphrey / Claridge).
import type { CitySolids } from "../../../shared/layout/index.ts";
import { ancientColumnRow, ancientPedimentRoof, subRect } from "./ancient-building-kit.ts";
import {
  band, cap, edgesOf, facing, landmarkBaseY, landmarkFrame, lathe, onEdge, opening, pilaster, prism, retainingPlinth, walls,
  type LandmarkFrame,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { ROME_MARBLE_LOOK, ROME_STONES, ROME_TRAVERTINE_LOOK } from "./skin-rome-landmarks.ts";
import { bowlHouse, drawBowl, FLAVIAN_BOWL, poseOnFrame } from "./stadium-bowl.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import type { BleacherSeat } from "./street-scene.ts";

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

/** Flavian Amphitheatre (Colosseum): Platner 188 x 156 m, 48.50 m tall, 80 arcade bays (Tuscan, Ionic,
 *  Corinthian), attic with 40 bronze clipei, 156 upper-arcade statues (attested by Flavian sestertii & Haterii relief),
 *  deployed linen velarium awning slung from 240 masts, and Platner 86 x 54 m closed sand arena. */

/** Every drawn spectator: packed seats, stair climbers and people in the arches. Counts stay in bowlFrame. */
export function colosseumSeats(b: MapBuilding): Required<BleacherSeat>[] {
  const f = landmarkFrame(b.rings[0] ?? []);
  const y0 = GROUND_Y + b.base;
  // The drum of 80 closed bays round them all, measured at the middle of a bay.
  const shell = [f.cx, f.cz, f.halfU * Math.cos(Math.PI / 80), y0 + COLOSSEUM_TOP, f.u[0]!, f.u[1]!, f.halfU / f.halfV] as const;
  return bowlHouse(FLAVIAN_BOWL).map((pose) => {
    const at = poseOnFrame(f, y0, FLAVIAN_BOWL, pose);
    const kind = pose.tier === "stair" ? "stair" : pose.tier === "vomitorium" ? "gate" : "seat";
    return { x: at.x, y: at.y, z: at.z, heading: at.heading, kind, shell };
  });
}

export function drawColosseum(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, S = ROME_STONES, f = landmarkFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b);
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

  // 80 bays: Tuscan (tier 1), Ionic (tier 2), Corinthian (tier 3) engaged half-columns + arches,
  // 156 classical statues in the non-axial 2nd & 3rd floor arches, 4 axial entrance highlights, and Corinthian attic.
  const archSteps = map.districts?.includes("esquiline") ? 12 : 4;
  const edges = edgesOf(outer);
  for (let i = 0; i < edges.length; i++) {
    const e = edges[i]!, mid = e.length * 0.5, yaw = Math.atan2(e.u[1], e.u[0]);
    const [px, pz] = onEdge(e, 0, 0.14);
    const isAxial = i % 20 === 0;

    // Tier 1: Tuscan engaged half-column + 80 round arches (4 axial unnumbered imperial/processional entrances highlighted).
    m.box(px, y0, pz, metres(0.95), metres(9.1), metres(0.65), L.trim, yaw);
    m.box(px, y0 + metres(8.7), pz, metres(1.25), metres(0.5), metres(0.85), L.marble, yaw);
    opening(m, e, { at: mid, y: y0 + metres(0.4), width: e.length * (isAxial ? 0.68 : 0.6), height: metres(7.2), head: "round", glass: L.dark, frame: isAxial ? L.marble : L.trim, arcSteps: archSteps });
    if (isAxial) {
      const [ax, az] = onEdge(e, mid, 0.28);
      m.box(ax, h1 - metres(1.6), az, e.length * 0.92, metres(1.3), metres(0.95), L.marble, yaw);
      m.box(ax, h1 - metres(0.3), az, e.length * 0.42, metres(1.4), metres(0.65), S.giltBronze, yaw);
    }

    // Tier 2: Ionic engaged half-column + arches + 76 marble statues standing in the non-axial niches.
    m.box(px, h1, pz, metres(1.15), metres(1.5), metres(0.75), L.stone, yaw);
    m.box(px, h1 + metres(1.5), pz, metres(0.85), metres(8.8), metres(0.6), L.trim, yaw);
    m.box(px, h1 + metres(9.9), pz, metres(1.35), metres(0.55), metres(0.75), L.marble, yaw);
    opening(m, e, { at: mid, y: h1 + metres(1.4), width: e.length * 0.56, height: metres(6.8), head: "round", glass: L.dark, frame: L.trim, arcSteps: archSteps });
    if (!isAxial) {
      const [sx, sz] = onEdge(e, mid, 0.14);
      m.box(sx, h1 + metres(1.5), sz, metres(0.95), metres(3.8), metres(0.48), L.marble, yaw);
    }

    // Tier 3: Corinthian engaged half-column + arches + 76 marble statues standing in the non-axial niches.
    m.box(px, h2, pz, metres(1.1), metres(1.5), metres(0.72), L.stone, yaw);
    m.box(px, h2 + metres(1.5), pz, metres(0.78), metres(8.4), metres(0.55), L.trim, yaw);
    m.box(px, h2 + metres(9.5), pz, metres(1.28), metres(0.95), metres(0.82), L.marble, yaw);
    opening(m, e, { at: mid, y: h2 + metres(1.4), width: e.length * 0.54, height: metres(6.5), head: "round", glass: L.dark, frame: L.trim, arcSteps: archSteps });
    if (!isAxial) {
      const [sx, sz] = onEdge(e, mid, 0.14);
      m.box(sx, h2 + metres(1.5), sz, metres(0.9), metres(3.6), metres(0.45), L.marble, yaw);
    }

    // Tier 4 (Attic, 34.0-48.5 m): 80 flat Corinthian pilasters, alternating 40 square windows and 40 gilded bronze clipei.
    pilaster(m, e, 0, h3, metres(13.3), metres(0.85), 0.14, L.marble);
    if (i % 2 === 0) {
      opening(m, e, { at: mid, y: h3 + metres(3.6), width: e.length * 0.34, height: metres(3.5), head: "square", glass: L.dark, frame: L.trim });
    } else {
      const [sx, sz] = onEdge(e, mid, 0.1);
      m.box(sx, h3 + metres(4.2), sz, metres(2.1), metres(2.1), metres(0.28), S.giltBronze, yaw);
    }

    // 240 projecting travertine corbels (3 per bay at ~43.5 m) and matching cornice mast sockets (velarium poles).
    for (const frac of [0.22, 0.5, 0.78]) {
      const [cx, cz] = onEdge(e, e.length * frac, 0.18);
      m.box(cx, h3 + metres(9.2), cz, metres(0.42), metres(0.95), metres(0.55), L.marble, yaw);
      m.box(cx, topH - metres(1.05), cz, metres(0.46), metres(1.1), metres(0.52), L.dark, yaw);
    }
    // Slender timber velarium masts rising from every second bay's centre socket.
    if (i % 2 === 0) {
      const [mx, mz] = onEdge(e, mid, 0.14);
      m.box(mx, topH - metres(0.5), mz, metres(0.24), metres(4.6), metres(0.24), "#6e523a", yaw);
    }
  }

  // Attic walkway crown, Pompeian-red inner porticus soffit band, and deployed cream linen velarium awning ring.
  ovalSlopedBand(m, outer, rim, topH, topH, L.marble, 0.96);
  const porticusOuter = ovalRing(f, rx * 0.92, rz * 0.92, 40);
  const porticusInner = ovalRing(f, rx * 0.85, rz * 0.85, 40);
  ovalSlopedBand(m, porticusOuter, porticusInner, topH - metres(0.9), topH - metres(1.6), L.roof, 0.88);
  ovalRiser(m, porticusInner, topH - metres(5.5), topH - metres(1.6), S.pompeianRed);
  const velariumOuter = ovalRing(f, rx * 0.95, rz * 0.95, 40);
  const velariumInner = ovalRing(f, rx * 0.76, rz * 0.76, 40);
  ovalSlopedBand(m, velariumOuter, velariumInner, topH + metres(2.8), topH + metres(0.8), S.velarium, 0.97);

  // Stepped cavea from the shared bowl: Platner arena 86 x 54 m, podium about 4 m.
  const caveaSides = 40;
  const arenaRx = metres(FLAVIAN_BOWL.arenaA / 2), arenaRz = metres(FLAVIAN_BOWL.arenaB / 2), podiumTop = y0 + metres(4);
  drawBowl(m, f, y0, FLAVIAN_BOWL, L.marble, L.stone);

  // Podium wall at the cited 4 m, around Platner's 86 x 54 m arena.
  const arenaRing = ovalRing(f, arenaRx, arenaRz, caveaSides);
  const deckY = y0 + metres(1.35);
  ovalRiser(m, arenaRing, deckY, podiumTop, L.marble);
  // Closed show floor: timber deck under sand (Domitian's hypogeum lies beneath the floor, not an open pit).
  cap(m, arenaRing, y0 + metres(0.85), "#6e523a", 0.8);
  cap(m, arenaRing, deckY, L.sand, 0.95);
  return y0 + COLOSSEUM_TOP;
}

/** Circus Maximus (AD 320): 590 x 134 m travertine-and-marble chariot stadium, curved semicircular sphendone with
 *  triple-bay Arch of Titus, 12 arched carceres & twin oppida towers, Palatine Pulvinar, and spina with Augustus's
 *  red granite Flaminio obelisk (10 BC; Lateran obelisk not erected until AD 357), euripi, 7 dolphins/eggs & triple metae. */
export function drawCircusMaximus(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, M = ROME_MARBLE_LOOK, S = ROME_STONES;
  const f = landmarkFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b);
  const outer = b.rings[0] ?? [], wallH = y0 + metres(20.5), trackY = y0 + metres(0.45);
  retainingPlinth(m, map, outer, y0, L.stone);
  walls(m, outer, y0, wallH, L.wall);
  for (const e of edgesOf(outer, 2)) {
    band(m, e, y0 + metres(7.4), metres(0.85), 0.14, M.marble);
    band(m, e, y0 + metres(14.2), metres(0.85), 0.14, M.marble);
    band(m, e, wallH - metres(1.0), metres(1.0), 0.2, M.marble);
    const bays = Math.max(2, Math.round(e.length / metres(10.5)));
    for (let i = 0; i < bays; i++) {
      const at = ((i + 0.5) * e.length) / bays;
      opening(m, e, { at, y: y0 + metres(0.4), width: (e.length / bays) * 0.56, height: metres(5.8), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });
      opening(m, e, { at, y: y0 + metres(8.8), width: (e.length / bays) * 0.46, height: metres(4.4), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });
      opening(m, e, { at, y: y0 + metres(15.4), width: (e.length / bays) * 0.36, height: metres(3.2), head: "square", glass: L.dark, frame: M.marble });
    }
  }

  const halfL = f.halfU, halfW = f.halfV, standW = metres(27);
  const trackHalfW = Math.max(metres(20), halfW - standW);
  const rect = (u0: number, u1: number, v0: number, v1: number): Point2[] => [f.at(u0, v0), f.at(u1, v0), f.at(u1, v1), f.at(u0, v1)];
  cap(m, rect(-halfL + metres(24), halfL - metres(32), -trackHalfW, trackHalfW), trackY, L.sand, 0.96);

  // Three-tiered marble cavea along both long flanks crowned by a terracotta-roofed porticus.
  for (const side of [-1, 1] as const) {
    for (let k = 0; k < 3; k++) {
      const innerV = side * (trackHalfW + (standW * k) / 3);
      const outerV = side * (trackHalfW + (standW * (k + 1)) / 3);
      const v0 = Math.min(innerV, outerV), v1 = Math.max(innerV, outerV);
      const h = y0 + metres(5.5 + k * 5.0);
      prism(m, rect(-halfL + metres(22), halfL - metres(34), v0, v1), trackY, h, M.marble, k === 2 ? L.roof : M.trim);
    }
  }

  // Curved semicircular sphendone (east end) + triple-bay Arch of Titus (AD 81) crowned with gilt quadriga.
  const sphenU = halfL - metres(34);
  const sphenSteps = 10;
  for (let i = 0; i < sphenSteps; i++) {
    const a0 = -Math.PI / 2 + (i / sphenSteps) * Math.PI, a1 = -Math.PI / 2 + ((i + 1) / sphenSteps) * Math.PI;
    const o0 = f.at(sphenU + Math.cos(a0) * metres(32), Math.sin(a0) * halfW * 0.94);
    const o1 = f.at(sphenU + Math.cos(a1) * metres(32), Math.sin(a1) * halfW * 0.94);
    const i0 = f.at(sphenU + Math.cos(a0) * metres(10), Math.sin(a0) * trackHalfW * 0.94);
    const i1 = f.at(sphenU + Math.cos(a1) * metres(10), Math.sin(a1) * trackHalfW * 0.94);
    m.face([[o0[0], wallH, o0[1]], [o1[0], wallH, o1[1]], [i1[0], y0 + metres(5.5), i1[1]], [i0[0], y0 + metres(5.5), i0[1]]], M.marble, 0.92);
  }
  const [archX, archZ] = f.at(halfL - metres(10), 0);
  m.box(archX, wallH, archZ, metres(10), metres(9.5), metres(24), M.marble, f.yaw);
  m.box(archX, wallH + metres(9.5), archZ, metres(10.8), metres(1.4), metres(24.8), M.trim, f.yaw);
  m.box(archX, wallH + metres(10.9), archZ, metres(6.5), metres(3.2), metres(9.5), S.giltBronze, f.yaw);

  // West end: 12 arched carceres (starting gates) + twin corniced oppida towers with pitched terracotta roofs.
  const carceres = rect(-halfL + metres(2), -halfL + metres(20), -halfW * 0.88, halfW * 0.88);
  prism(m, carceres, y0, y0 + metres(14.5), L.wall, L.roof);
  for (const e of edgesOf(carceres)) {
    if (e.length > halfW * 1.2) {
      for (let i = 0; i < 12; i++) {
        opening(m, e, { at: ((i + 0.5) * e.length) / 12, y: y0 + metres(0.5), width: (e.length / 12) * 0.62, height: metres(5.4), head: "round", glass: L.dark, frame: M.marble, arcSteps: 4 });
      }
    }
  }
  for (const side of [-1, 1] as const) {
    const [tx, tz] = f.at(-halfL + metres(11), side * (halfW - metres(10)));
    m.box(tx, y0, tz, metres(16), metres(24.5), metres(16), L.wall, f.yaw);
    m.box(tx, y0 + metres(24.5), tz, metres(17.2), metres(1.4), metres(17.2), M.marble, f.yaw);
    const towerTop = rect(-halfL + metres(3), -halfL + metres(19), side * (halfW - metres(10)) - metres(8), side * (halfW - metres(10)) + metres(8));
    ancientPedimentRoof(m, towerTop, y0 + metres(25.9), metres(3.2), { roof: L.roof, rib: L.roofRib, gable: M.marble, tympanum: L.stone });
  }

  // Spina (euripus): marble barrier, twin water basins, Augustus's pink Aswan granite Flaminio obelisk (24 m, 10 BC),
  // 7 gilt dolphins & 7 marble eggs lap counters, and triple gilded bronze conical metae at each turning end.
  const spinaHalf = Math.min(halfL * 0.56, metres(168));
  prism(m, rect(-spinaHalf, spinaHalf, -metres(4.4), metres(4.4)), trackY, y0 + metres(3.2), M.marble, M.trim);
  prism(m, rect(-spinaHalf * 0.72, -metres(18), -metres(2.2), metres(2.2)), y0 + metres(3.2), y0 + metres(3.6), L.water, L.water);
  prism(m, rect(metres(18), spinaHalf * 0.72, -metres(2.2), metres(2.2)), y0 + metres(3.2), y0 + metres(3.6), L.water, L.water);
  m.box(f.cx, y0 + metres(3.2), f.cz, metres(6.4), metres(5.6), metres(6.4), M.marble, f.yaw);
  lathe(m, f.cx, f.cz, [[metres(1.8), y0 + metres(8.8)], [metres(1.1), y0 + metres(29.8)], [0, y0 + metres(32.8)]], 4, S.pinkGranite, f.yaw + Math.PI / 4);
  // Lap counters: 7 gilt bronze dolphins (west) and 7 marble eggs (east) on architraved frames.
  for (const [lu, color] of [[-spinaHalf * 0.84, S.giltBronze], [spinaHalf * 0.84, M.marble]] as const) {
    const [lx, lz] = f.at(lu, 0);
    m.box(lx, y0 + metres(3.2), lz, metres(9.5), metres(4.2), metres(1.8), M.marble, f.yaw);
    m.box(lx, y0 + metres(7.4), lz, metres(9.0), metres(1.1), metres(1.2), color, f.yaw);
  }
  // Triple gilded bronze conical metae on semicircular marble plinths at each end of the spina.
  for (const end of [-1, 1] as const) {
    const [bx, bz] = f.at(end * (spinaHalf + metres(5.5)), 0);
    lathe(m, bx, bz, [[metres(4.2), trackY], [metres(4.2), y0 + metres(3.0)]], 10, M.marble);
    for (const [du, dv] of [[0, -metres(1.8)], [0, metres(1.8)], [end * metres(1.9), 0]] as const) {
      const [mx, mz] = f.at(end * (spinaHalf + metres(5.5)) + du, dv);
      lathe(m, mx, mz, [[metres(1.35), y0 + metres(3.0)], [metres(0.35), y0 + metres(11.0)], [0, y0 + metres(12.2)]], 6, S.giltBronze);
    }
  }

  // Palatine Imperial Pulvinar (colonnaded marble loggia with pedimented terracotta roof).
  const pulvRing = rect(-metres(18), metres(18), -halfW + metres(4), -halfW + metres(18));
  prism(m, pulvRing, wallH, wallH + metres(1.4), M.marble, M.marble);
  ancientColumnRow(m, f.at(-metres(16), -halfW + metres(17)), f.at(metres(16), -halfW + metres(17)), 8, wallH + metres(1.4), metres(6.4), metres(0.42), "corinthian", M.marble, M.trim, f.yaw);
  prism(m, pulvRing, wallH + metres(7.8), wallH + metres(9.0), M.marble, M.marble);
  ancientPedimentRoof(m, pulvRing, wallH + metres(9.0), metres(2.8), { roof: L.roof, rib: L.roofRib, gable: M.marble, tympanum: S.tympanumOchre, gold: S.giltBronze, acroteria: true });
  return y0 + CIRCUS_TOP;
}

/** Theatre of Marcellus (AD 320): 130 m travertine semicircular arcade in 3 storeys (Doric, Ionic, and Corinthian
 *  pilastered attic), stepped semicircular marble cavea around the orchestra, and 3-storey polychrome scaenae frons. */
export function drawTheatreMarcellus(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, M = ROME_MARBLE_LOOK, S = ROME_STONES;
  const f = landmarkFrame(b.rings[0] ?? []), y0 = landmarkBaseY(map, b);
  const outer = b.rings[0] ?? [], wallH = y0 + metres(32.5);
  retainingPlinth(m, map, outer, y0, L.stone);
  walls(m, outer, y0, wallH, L.wall);

  // Three-storey exterior travertine facade: Doric (tier 1), Ionic (tier 2), Corinthian pilastered attic (tier 3).
  for (const e of edgesOf(outer, 1.5)) {
    const yaw = Math.atan2(e.u[1], e.u[0]);
    band(m, e, y0 + metres(10.5), metres(0.95), 0.16, M.marble);
    band(m, e, y0 + metres(21.5), metres(0.95), 0.16, M.marble);
    band(m, e, wallH - metres(1.2), metres(1.2), 0.22, M.marble);
    const bays = Math.max(1, Math.round(e.length / metres(6.2)));
    for (let i = 0; i < bays; i++) {
      const at = ((i + 0.5) * e.length) / bays;
      pilaster(m, e, (i * e.length) / bays, y0, metres(9.6), metres(0.75), 0.14, L.trim);
      pilaster(m, e, (i * e.length) / bays, y0 + metres(11.4), metres(9.2), metres(0.68), 0.14, L.trim);
      pilaster(m, e, (i * e.length) / bays, y0 + metres(22.5), metres(8.8), metres(0.65), 0.14, M.marble);
      opening(m, e, { at, y: y0 + metres(0.5), width: (e.length / bays) * 0.56, height: metres(7.6), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });
      opening(m, e, { at, y: y0 + metres(11.8), width: (e.length / bays) * 0.52, height: metres(7.2), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });
      if (i % 2 === 0) {
        opening(m, e, { at, y: y0 + metres(24.6), width: (e.length / bays) * 0.34, height: metres(3.6), head: "square", glass: L.dark, frame: M.marble });
      } else {
        const [sx, sz] = onEdge(e, at, 0.12);
        m.box(sx, y0 + metres(25.2), sz, metres(1.4), metres(1.4), metres(0.22), S.giltBronze, yaw);
      }
    }
  }

  // Semicircular marble orchestra & stepped concentric cavea seating tiers rising from 2.5 m to 28 m.
  const orchV = f.halfV * 0.36;
  const orchR = Math.min(f.halfU * 0.32, metres(18.5));
  const caveaMaxR = Math.min(f.halfU * 0.92, f.halfV * 1.25);
  const segs = 14;
  const semi = (r: number, y: number): Point3[] => Array.from({ length: segs + 1 }, (_, i): Point3 => {
    const a = Math.PI + (i / segs) * Math.PI;
    const [px, pz] = f.at(r * Math.cos(a), orchV + r * Math.sin(a));
    return [px, y, pz];
  });
  const orchPts = semi(orchR, y0 + metres(2.5));
  m.face(orchPts, M.marble, 0.96);
  const tiers = 6;
  for (let t = 0; t < tiers; t++) {
    const r0 = orchR + ((caveaMaxR - orchR) * t) / tiers;
    const r1 = orchR + ((caveaMaxR - orchR) * (t + 1)) / tiers;
    const yLo = y0 + metres(3.2 + t * 4.1), yHi = y0 + metres(3.2 + (t + 1) * 4.1);
    const inArc = semi(r0, yLo), outArc = semi(r1, yHi);
    for (let i = 0; i < segs; i++) {
      m.face([outArc[i]!, outArc[i + 1]!, inArc[i + 1]!, inArc[i]!], t % 2 === 0 ? M.marble : L.trim, 0.9);
    }
  }

  // Three-storey polychrome marble scaenae frons (stage building) with columnar orders and terracotta roof.
  const sfRing = subRect(f, -f.halfU * 0.88, f.halfU * 0.88, f.halfV * 0.56, f.halfV * 0.84);
  prism(m, sfRing, y0, wallH, M.marble, M.marble);
  ancientColumnRow(m, f.at(-f.halfU * 0.78, f.halfV * 0.53), f.at(f.halfU * 0.78, f.halfV * 0.53), 10, y0 + metres(2.5), metres(10.5), metres(0.45), "corinthian", S.gialloAntico, M.marble, f.yaw);
  ancientColumnRow(m, f.at(-f.halfU * 0.78, f.halfV * 0.53), f.at(f.halfU * 0.78, f.halfV * 0.53), 10, y0 + metres(14.5), metres(9.5), metres(0.4), "corinthian", S.porphyry, M.marble, f.yaw);
  const [vx, vz] = f.at(0, f.halfV * 0.55);
  m.box(vx, y0 + metres(2.5), vz, metres(6.0), metres(9.5), metres(1.2), L.dark, f.yaw);
  ancientPedimentRoof(m, sfRing, wallH, metres(2.8), { roof: L.roof, rib: L.roofRib, gable: M.marble, tympanum: S.tympanumOchre });
  return y0 + THEATRE_MARCELLUS_TOP;
}
