// AD 320 Caelian and Porta Capena (Regiones I and II) monumental exteriors (pure CitySolids): the Claudium terrace and
// the temple of the deified Claudius, the Macellum Magnum with its round tholos, the Castra Peregrina and Caput Africae
// courtyards, the Basilica Hilariana, the temple of Honos and Virtus, the Fornix Dolabellae and the Arch of Drusus,
// and the tombs on the Via Appia. Everything not attested to its plan is a reconstruction; sizes follow
// rome-sources/plans-caelian.json. The Lateran works have their own file; gates, baths and domus reuse the Rome kits.
import { ancientPaint, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { ancientColumn, ancientPodiumTemple, ancientTholosTemple, subRect } from "./ancient-building-kit.ts";
import { ancientFrame } from "./ancient-frame.ts";
import { standingStatue } from "./ancient-statue-kit.ts";
import { band, cap, edgesOf, landmarkBaseY, landmarkFrame, lathe, opening, prism, retainingPlinth, ridgeRoof, type LandmarkFrame } from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT as M } from "./city-map-format.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

const m2u = (metres: number): number => metres / M;
export const CLAUDIUM_TOP = m2u(27);
export const MACELLUM_TOP = m2u(17.5);
export const CASTRA_COURT_TOP = m2u(12.5);
export const HILARIANA_TOP = m2u(12.5);
export const HONOS_TOP = m2u(19);
export const CAELIAN_ARCH_TOP = m2u(12.6);
export const SCIPIOS_TOP = m2u(8.4);
export const HYLAS_TOP = m2u(5.2);

const synth = (b: MapBuilding, ring: readonly Point2[], heightM: number): MapBuilding => ({ ...b, rings: [ring as Point2[]], top: b.base + m2u(heightM) });

/** A barrel-vaulted passage through a block: soffit and both faces, `halfM` half span, springing at `springM`. */
function archway(m: CitySolids, f: LandmarkFrame, y0: number, halfM: number, springM: number, topM: number, depthM: number, stone: Material, trim: Material): void {
  const steps = 8, R = m2u(halfM), spring = y0 + m2u(springM), top = y0 + m2u(topM), d = m2u(depthM) / 2;
  const at = (u: number, v: number, y: number): Point3 => { const [x, z] = f.at(u, v); return [x, y, z]; };
  const arc = Array.from({ length: steps + 1 }, (_, i): [number, number] => [R * Math.cos(Math.PI - (i * Math.PI) / steps), spring + R * Math.sin((i * Math.PI) / steps)]);
  for (let i = 0; i < steps; i++) {
    const [u0, y0a] = arc[i]!, [u1, y1a] = arc[i + 1]!;
    m.face([at(u0, -d, y0a), at(u1, -d, y1a), at(u1, d, y1a), at(u0, d, y0a)], trim, 0.72);
    for (const s of [-1, 1]) m.face([at(u0, s * d, y0a), at(u1, s * d, y1a), at(u1, s * d, top), at(u0, s * d, top)], stone, s < 0 ? 0.82 : 0.96);
  }
}

/** Fornix Dolabellae et Silani and the Arch of Drusus: a single travertine arch on the Caelian ridge road and the Via Appia. */
export function drawCaelianArch(m: CitySolids, map: CityMap, b: MapBuilding, kind: "dolabella" | "drusus"): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const trav = ancientPaint("limestone", ROME_TRAVERTINE_LOOK.stone), trim = ancientPaint("limestone", ROME_TRAVERTINE_LOOK.trim);
  const brick = ancientPaint("latericium", ROME_BRICK_LOOK.brick);
  const halfM = kind === "dolabella" ? 2.55 : 2.4, springM = kind === "dolabella" ? 3.6 : 3.4, topM = kind === "dolabella" ? 8.6 : 8.0, depthM = f.halfV * 2 * M;
  const [cx, cz] = f.at(0, 0), uM = f.halfU * 2 * M;
  for (const s of [-1, 1]) {
    // Each pier has its own footing: the street goes through at the height of the ground.
    retainingPlinth(m, map, subRect(f, s < 0 ? -f.halfU : m2u(halfM), s < 0 ? -m2u(halfM) : f.halfU, -f.halfV, f.halfV), y0, trav);
    const [px, pz] = f.at(s * (m2u(halfM) + (f.halfU - m2u(halfM)) / 2), 0);
    m.box(px, y0, pz, f.halfU - m2u(halfM), m2u(topM), m2u(depthM), trav, f.yaw);
  }
  archway(m, f, y0, halfM, springM, topM, depthM, trav, trim);
  m.box(cx, y0 + m2u(topM), cz, m2u(uM) * 1.02, m2u(0.45), m2u(depthM) * 1.1, trim, f.yaw);
  // The channel of an Aqua Claudia branch carried over the arch (the Neronian arcade left the main line here), in brick.
  m.box(cx, y0 + m2u(topM + 0.45), cz, m2u(uM) * 0.96, m2u(kind === "dolabella" ? 3.6 : 2.6), m2u(depthM * 0.62), brick, f.yaw);
  m.box(cx, y0 + m2u(topM + 0.45) + m2u(kind === "dolabella" ? 3.6 : 2.6), cz, m2u(uM) * 1.0, m2u(0.3), m2u(depthM * 0.74), trim, f.yaw);
  return y0 + CAELIAN_ARCH_TOP + m2u(kind === "dolabella" ? 0.2 : -1);
}

/** The Claudium (AD 54 to 68, rebuilt by Vespasian): a terrace on arcaded substructures, a portico round a garden, the temple of Divus Claudius. */
export function drawClaudium(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const brick = ancientPaint("latericium", B.brick), trav = ancientPaint("limestone", L.stone), marble = ancientPaint("whiteMarble", L.marble);
  const garden = ancientPaint("terracotta", "#6b8a4c"), water = B.water, gilt = ancientPaint("bronze", S.giltBronze);
  const top = y0 + m2u(7.5);
  retainingPlinth(m, map, outer, y0, brick);
  prism(m, outer, y0, top, brick, garden);
  for (const e of edgesOf(outer)) {
    band(m, e, y0 + m2u(0.8), m2u(0.7), 0.1, trav);
    band(m, e, top - m2u(0.8), m2u(0.8), 0.14, trav);
    for (let at = m2u(6); at < e.length - m2u(5); at += m2u(9.5)) {
      opening(m, e, { at, y: y0 + m2u(1.6), width: m2u(5.2), height: m2u(5.4), head: "round", glass: B.dark, frame: trav, arcSteps: 4 });
    }
  }
  // The portico round the garden: a single Corinthian order, entablature on all four sides, open at the south stair.
  const inset = m2u(9), colH = m2u(10.5), r = m2u(0.62), order = "corinthian" as const;
  const ring = subRect(f, -f.halfU + inset, f.halfU - inset, -f.halfV + inset, f.halfV - inset);
  for (const e of edgesOf(ring)) {
    const bays = Math.max(4, Math.round(e.length / m2u(8.4)));
    for (let i = 0; i <= bays; i++) {
      const t = (e.length * i) / bays;
      ancientColumn(m, e.a[0] + e.u[0] * t, top, e.a[1] + e.u[1] * t, r, colH, order, marble, trav, Math.atan2(e.u[1], e.u[0]));
    }
    band(m, e, top + colH, m2u(1.4), r * 2.4, marble);
    band(m, e, top + colH + m2u(1.4), m2u(0.5), r * 2.8, trav);
  }
  prism(m, subRect(f, -f.halfU + inset + m2u(1.4), f.halfU - inset - m2u(1.4), -f.halfV + inset + m2u(1.4), f.halfV - inset - m2u(1.4)), top, top + m2u(0.12), garden, garden);
  // Axial water in front of the temple, and the temple itself on its own podium on the north-centre of the terrace.
  const [wx, wz] = f.at(0, f.halfV * 0.3);
  m.box(wx, top + m2u(0.1), wz, m2u(4.2), m2u(0.5), m2u(f.halfU * 1.3 * M), trav, f.yaw + Math.PI / 2);
  m.box(wx, top + m2u(0.35), wz, m2u(3.2), m2u(0.3), m2u(f.halfU * 1.3 * M - 1), water, f.yaw + Math.PI / 2);
  const temple = synth({ ...b, base: b.base + (top - y0) }, subRect(f, -m2u(27), m2u(27), -f.halfV + inset + m2u(10), -f.halfV + inset + m2u(10) + m2u(30)), 20);
  ancientPodiumTemple(m, map, temple, L, { podiumM: 5.5, colM: 11, colsFront: 8, colsFlank: 15, order, riseM: 5, goldAcroteria: true, flipFront: true });
  // Marble statues on pedestals along the garden axes.
  const poses = ["draped", "athlete", "armed", "orator", "standing", "draped"] as const;
  for (let i = 0; i < 6; i++) {
    const side = i % 2 ? 1 : -1, u = -f.halfU * 0.6 + (i >> 1) * f.halfU * 0.6;
    standingStatue(m, { at: f.at(u, side * f.halfV * 0.1 + f.halfV * 0.35), y: top + m2u(0.12), yaw: f.yaw + (side < 0 ? 0 : Math.PI), heightM: 2.6, pose: poses[i]!, body: marble, accent: gilt, pedestalH: 1.4, pedestalStone: trav });
  }
  return y0 + CLAUDIUM_TOP;
}

/** The Macellum Magnum (Nero's provision market, AD 59): a walled colonnaded court of shops round a tholos with a fish pond. */
export function drawMacellum(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, L = ROME_MARBLE_LOOK;
  const brick = ancientPaint("latericium", B.brick), trav = ancientPaint("limestone", L.stone), marble = ancientPaint("whiteMarble", L.marble);
  const floor = ancientPaint("tesserae", "#d9cfb8"), roof = ancientPaint("terracotta", B.roof);
  const wallH = y0 + m2u(9.5), shopD = m2u(11);
  retainingPlinth(m, map, outer, y0, brick);
  const court = subRect(f, -f.halfU + shopD, f.halfU - shopD, -f.halfV + shopD, f.halfV - shopD);
  for (const part of [[-f.halfU, f.halfU, -f.halfV, -f.halfV + shopD], [-f.halfU, f.halfU, f.halfV - shopD, f.halfV], [-f.halfU, -f.halfU + shopD, -f.halfV + shopD, f.halfV - shopD], [f.halfU - shopD, f.halfU, -f.halfV + shopD, f.halfV - shopD]] as const) {
    const ring = subRect(f, part[0], part[1], part[2], part[3]);
    prism(m, ring, y0, wallH, brick, roof);
  }
  cap(m, court, y0 + m2u(0.15), floor, 1);
  for (const e of edgesOf(outer)) {
    band(m, e, wallH - m2u(0.9), m2u(0.9), 0.14, trav);
    for (let at = m2u(5); at < e.length - m2u(4); at += m2u(9)) {
      opening(m, e, { at, y: y0 + m2u(0.2), width: m2u(3.4), height: m2u(5.2), head: "round", glass: B.dark, frame: trav, arcSteps: 4 });
    }
  }
  // The portico facing the court and the tholos on a round podium with a pond ring (the fish stalls).
  for (const e of edgesOf(court)) {
    const bays = Math.max(4, Math.round(e.length / m2u(4.6)));
    for (let i = 0; i <= bays; i++) {
      const t = (e.length * i) / bays;
      ancientColumn(m, e.a[0] + e.u[0] * t, y0 + m2u(0.15), e.a[1] + e.u[1] * t, m2u(0.42), m2u(7.2), "tuscan", marble, trav, Math.atan2(e.u[1], e.u[0]));
    }
    band(m, e, y0 + m2u(7.35), m2u(0.9), m2u(0.9), marble);
  }
  const pond = m2u(15);
  lathe(m, f.cx, f.cz, [[pond, y0 + m2u(0.15)], [pond, y0 + m2u(0.7)], [pond * 0.9, y0 + m2u(0.7)], [pond * 0.9, y0 + m2u(0.35)]], 20, trav);
  lathe(m, f.cx, f.cz, [[pond * 0.9, y0 + m2u(0.5)], [m2u(10), y0 + m2u(0.5)]], 20, B.water);
  const tholos = synth({ ...b, base: b.base }, subRect(f, -m2u(10), m2u(10), -m2u(10), m2u(10)), 13);
  ancientTholosTemple(m, map, tholos, L, "corinthian");
  return y0 + MACELLUM_TOP;
}

/** A castra courtyard: two storeys of barrack ranges (contubernia) round a drill yard, a headquarters aedes, a gate tower. */
export function drawCaelianCastra(m: CitySolids, map: CityMap, b: MapBuilding, kind: "peregrina" | "caput"): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const B = ROME_BRICK_LOOK, L = ROME_MARBLE_LOOK;
  const brick = ancientPaint("latericium", B.brick), roof = ancientPaint("terracotta", B.roof), trav = ancientPaint("limestone", B.trim);
  const marble = ancientPaint("whiteMarble", L.marble), yard = ancientPaint("cocciopesto", B.sand);
  const wallM = kind === "peregrina" ? 9.6 : 8.4, wallH = y0 + m2u(wallM), wU = f.halfU * (kind === "peregrina" ? 0.2 : 0.26), wV = f.halfV * (kind === "peregrina" ? 0.26 : 0.3);
  retainingPlinth(m, map, outer, y0, brick);
  for (const part of [[-f.halfU, f.halfU, -f.halfV, -f.halfV + wV], [-f.halfU, f.halfU, f.halfV - wV, f.halfV], [-f.halfU, -f.halfU + wU, -f.halfV + wV, f.halfV - wV], [f.halfU - wU, f.halfU, -f.halfV + wV, f.halfV - wV]] as const) {
    prism(m, subRect(f, part[0], part[1], part[2], part[3]), y0, wallH, brick, roof);
  }
  cap(m, subRect(f, -f.halfU + wU, f.halfU - wU, -f.halfV + wV, f.halfV - wV), y0 + m2u(0.18), yard, 1);
  for (const e of edgesOf(outer)) {
    band(m, e, y0 + m2u(4.6), m2u(0.35), 0.1, trav);
    band(m, e, wallH - m2u(0.45), m2u(0.45), 0.14, trav);
    for (let at = m2u(4.5); at < e.length - m2u(3); at += m2u(kind === "peregrina" ? 5.6 : 6.4)) {
      opening(m, e, { at, y: y0 + m2u(5.6), width: m2u(1.1), height: m2u(1.9), head: "round", glass: B.dark, frame: trav, arcSteps: 3 });
    }
  }
  const fr = ancientFrame(m, f.at(0, 0), y0, f.yaw), HU = f.halfU * M, HV = f.halfV * M;
  // Headquarters aedes with its standards on the yard axis, and a shrine-lined flagstaff yard.
  fr.box(0, -HV * 0.28, 0.18, 9.6, 6.4, 5.4, marble);
  fr.box(0, -HV * 0.28, 5.58, 10.4, 7.2, 0.4, roof);
  for (const s of [-1, 1]) fr.box(s * 4.6, -HV * 0.28 + 4.6, 0.18, 0.5, 0.5, 4.8, trav);
  for (const s of [-1, 1]) fr.box(s * (HU * 0.3), HV * 0.0, 0.18, 0.24, 0.24, 8.4, ancientPaint("timber", L.timber));
  // A gate tower on the long south side.
  fr.box(0, HV - 3.2, 0, 7.6, 7.6, wallM + 3.4, brick);
  fr.box(0, HV - 3.2, wallM + 3.4, 8.6, 8.6, 0.5, roof);
  return y0 + CASTRA_COURT_TOP;
}

/** The Basilica Hilariana: a brick meeting hall of the Magna Mater cult with a tetrastyle porch, on a low podium. */
export function drawHilariana(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const B = ROME_BRICK_LOOK;
  const hall = ancientPodiumTemple(m, map, b, B, { podiumM: 1.8, colM: 6.4, colsFront: 4, colsFlank: 6, order: "tuscan", riseM: 3.2, peripteral: false });
  return hall.top;
}

/** Temple of Honos and Virtus (Marcellus, 205 BC; Marius' rebuild) outside the Porta Capena: hexastyle, twin cellae. */
export function drawHonosVirtus(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK;
  return ancientPodiumTemple(m, map, b, L, { podiumM: 3.4, colM: 8.6, colsFront: 6, colsFlank: 9, order: "corinthian", riseM: 4, goldAcroteria: true }).top;
}

/** Tomb of the Scipios (a rock-cut tufa hypogeum under a Doric facade) and the Columbarium of Pomponius Hylas (a brick chamber). */
export function drawCaelianTomb(m: CitySolids, map: CityMap, b: MapBuilding, kind: "scipios" | "hylas"): number {
  const outer = b.rings[0] ?? [], y0 = landmarkBaseY(map, b);
  const tufa = ancientPaint("greyTuff", ROME_TUFF_LOOK.wall), brick = ancientPaint("latericium", ROME_BRICK_LOOK.brick);
  const roof = ancientPaint("terracotta", ROME_BRICK_LOOK.roof), earth = ancientPaint("cocciopesto", "#6e8a4e"), trim = ancientPaint("limestone", ROME_TUFF_LOOK.trim);
  retainingPlinth(m, map, outer, y0, tufa);
  if (kind === "hylas") {
    prism(m, outer, y0, y0 + m2u(3.4), brick, roof);
    ridgeRoof(m, outer, y0 + m2u(3.4), m2u(1.7), roof, brick);
    const e = edgesOf(outer).reduce((a, c) => (c.length > a.length ? c : a));
    opening(m, e, { at: e.length / 2, y: y0, width: m2u(1.3), height: m2u(2.3), head: "round", glass: ROME_BRICK_LOOK.dark, frame: trim, arcSteps: 4 });
    return y0 + HYLAS_TOP;
  }
  prism(m, outer, y0, y0 + m2u(6.4), tufa, earth);
  const front = edgesOf(outer).reduce((a, c) => (c.n[1] > a.n[1] ? c : a));
  band(m, front, y0 + m2u(5.2), m2u(1.2), 0.14, trim);
  for (let i = 0; i < 4; i++) {
    const t = (front.length * (i + 0.5)) / 4, x = front.a[0] + front.u[0] * t + front.n[0] * 0.03, z = front.a[1] + front.u[1] * t + front.n[1] * 0.03;
    ancientColumn(m, x, y0, z, m2u(0.36), m2u(5.2), "doric", trim, trim, Math.atan2(front.u[1], front.u[0]));
  }
  opening(m, front, { at: front.length / 2, y: y0, width: m2u(2.0), height: m2u(3.6), head: "round", glass: ROME_TUFF_LOOK.dark, frame: trim, arcSteps: 4 });
  return y0 + SCIPIOS_TOP;
}
