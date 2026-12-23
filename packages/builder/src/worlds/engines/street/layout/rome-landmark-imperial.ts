// Imperial Rome (AD 320) imperial complex landmarks: Palatine Imperial Palace (Domus Flavia, Domus Augustana &
// Stadium of Domitian), Baths of Trajan (Thermae Traiani), the Arcus Neroniani (Aqua Claudia aqueduct branch),
// the Septizodium of Septimius Severus (AD 203), and the Colossus of Sol beside the Colosseum.
import { illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { ancientColumn, ancientColumnRow, ancientPedimentRoof, subRect } from "./ancient-building-kit.ts";
import {
  band, cap, edgesOf, landmarkBaseY, landmarkFrame, lathe, opening, pilaster, prism, retainingPlinth, walls,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES } from "./skin-rome-landmarks.ts";

const metres = (m: number): number => m / CITY_UNIT;

export const PALATINE_TOP = metres(30);
export const BATHS_TRAJAN_TOP = metres(34);
export const AQUEDUCT_TOP = metres(19);
/** Pedestal (height not published, about 6 m assumed) plus the statue's 106.5 Roman feet (Pliny, NH 34.45). */
const COLOSSUS_BASE_M = 6, COLOSSUS_M = 31.5;
export const COLOSSUS_TOP = metres(COLOSSUS_BASE_M + COLOSSUS_M + 2.5);
/** Three superimposed Corinthian orders + marble attic (~28.5 m, Forma Urbis fragments 7a-e/8a-c & Renaissance views). */
export const SEPTIZODIUM_TOP = metres(28.8);

/** Palatine Imperial Palace: Domus Flavia (marble-clad Aula Regia & colonnaded peristyle garden),
 *  Domus Augustana (two-storey Circus Maximus marble exedra loggia), and sunken Stadium of Domitian. */
export function drawPalatinePalace(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, M = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const terrace = y0 + metres(8.5), wingH = y0 + metres(19.5), aulaH = y0 + metres(26.5);
  retainingPlinth(m, map, outer, y0, L.brick);
  prism(m, outer, y0, terrace, L.brick, L.stone);
  for (const e of edgesOf(outer)) {
    band(m, e, terrace - metres(0.85), metres(0.9), 0.16, M.marble);
    const bays = Math.max(4, Math.round(e.length / metres(10)));
    for (let i = 0; i < bays; i++) {
      opening(m, e, { at: ((i + 0.5) * e.length) / bays, y: y0 + metres(0.6), width: (e.length / bays) * 0.5, height: metres(6.2), head: "round", glass: L.dark, frame: L.stone, arcSteps: 4 });
    }
  }

  // Domus Flavia: monumental Aula Regia clad in warm stuccoed ashlar & marble pilasters with pedimented roof.
  const aula = subRect(f, -f.halfU * 0.92, -f.halfU * 0.25, -f.halfV * 0.88, -f.halfV * 0.12);
  prism(m, aula, terrace, aulaH, S.stucco, S.stucco);
  for (const e of edgesOf(aula)) {
    band(m, e, aulaH - metres(1.0), metres(1.0), 0.18, M.marble);
    const bays = Math.max(3, Math.round(e.length / metres(11)));
    for (let i = 0; i < bays; i++) {
      pilaster(m, e, (i * e.length) / bays, terrace, aulaH - terrace, metres(1.1), 0.16, M.marble);
      opening(m, e, { at: ((i + 0.5) * e.length) / bays, y: terrace + metres(9.0), width: metres(3.6), height: metres(5.5), head: "round", glass: illuminated(L.lamp, true), frame: M.marble, arcSteps: 4 });
    }
  }
  ancientPedimentRoof(m, aula, aulaH, metres(3.4), {
    roof: L.roof, rib: L.roofRib, gable: M.marble, tympanum: S.tympanumOchre, gold: S.giltBronze, acroteria: true,
  });

  // Domus Flavia Peristyle: colonnaded portico wings surrounding a recessed garden & octagonal marble fountain.
  const court = subRect(f, -f.halfU * 0.88, -f.halfU * 0.22, -f.halfV * 0.04, f.halfV * 0.82);
  prism(m, court, terrace, wingH, S.stucco, L.roof);
  const garden = subRect(f, -f.halfU * 0.74, -f.halfU * 0.36, f.halfV * 0.12, f.halfV * 0.66);
  cap(m, garden, wingH + metres(0.1), "#4b6b3b", 0.95);
  for (const side of [-1, 1] as const) {
    const pv = side < 0 ? f.halfV * 0.1 : f.halfV * 0.68;
    ancientColumnRow(m, f.at(-f.halfU * 0.74, pv), f.at(-f.halfU * 0.36, pv), 7, wingH, metres(4.5), metres(0.32), "corinthian", M.marble, M.trim, f.yaw);
  }
  const [fx, fz] = f.at(-f.halfU * 0.55, f.halfV * 0.39);
  lathe(m, fx, fz, [[metres(7.8), wingH + metres(0.12)], [metres(7.8), wingH + metres(1.4)], [metres(6.4), wingH + metres(1.4)]], 8, M.marble);
  lathe(m, fx, fz, [[metres(6.2), wingH + metres(1.1)], [0, wingH + metres(1.15)]], 8, L.water);

  // Stadium of Domitian (Palatine hippodrome garden) with marble perimeter portico & imperial viewing exedra.
  const stadiumWall = subRect(f, f.halfU * 0.08, f.halfU * 0.9, -f.halfV * 0.88, f.halfV * 0.88);
  prism(m, stadiumWall, terrace, wingH - metres(2.5), S.stucco, L.roof);
  const arena = subRect(f, f.halfU * 0.2, f.halfU * 0.78, -f.halfV * 0.74, f.halfV * 0.74);
  cap(m, arena, wingH - metres(2.3), L.sand, 0.96);
  for (const side of [-1, 1] as const) {
    const pu = side < 0 ? f.halfU * 0.18 : f.halfU * 0.8;
    ancientColumnRow(m, f.at(pu, -f.halfV * 0.72), f.at(pu, f.halfV * 0.72), 12, wingH - metres(2.3), metres(4.2), metres(0.32), "corinthian", M.marble, M.trim, f.yaw);
  }
  const [ex, ez] = f.at(f.halfU * 0.83, 0);
  lathe(m, ex, ez, [[metres(14), terrace], [metres(14), terrace + metres(15.5)]], 12, S.stucco);
  lathe(m, ex, ez, [[metres(14.5), terrace + metres(15.5)], [metres(9), terrace + metres(18.5)], [0, terrace + metres(19.8)]], 12, L.roof);

  // Two-storey Corinthian marble loggia facade overlooking the Circus Maximus.
  ancientColumnRow(m, f.at(-f.halfU * 0.86, f.halfV * 0.9), f.at(f.halfU * 0.86, f.halfV * 0.9), 16, terrace, metres(11.5), metres(0.56), "corinthian", M.marble, M.trim, f.yaw);
  const loggiaRoof = subRect(f, -f.halfU * 0.88, f.halfU * 0.88, f.halfV * 0.84, f.halfV * 0.94);
  prism(m, loggiaRoof, terrace + metres(11.5), terrace + metres(13.0), M.marble, L.roof);
  return y0 + PALATINE_TOP;
}

/** Baths of Trajan (Thermae Traiani): symmetrical Oppian imperial bath block clad in ashlar-scored stucco,
 *  soaring 3-bay buttressed frigidarium with thermal clerestory windows, domed caldarium, colonnaded natatio & palaestrae. */
export function drawBathsOfTrajan(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, M = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const baseH = y0 + metres(15.5), frigH = y0 + metres(28.0), domeBase = y0 + metres(18.5);
  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, baseH, S.stucco, L.roof);
  for (const e of edgesOf(outer)) {
    band(m, e, y0 + metres(7.2), metres(0.8), 0.14, M.marble);
    band(m, e, baseH - metres(1.0), metres(1.0), 0.2, M.marble);
    const bays = Math.max(4, Math.round(e.length / metres(12.5)));
    for (let i = 0; i < bays; i++) {
      pilaster(m, e, (i * e.length) / bays, y0, baseH - y0, metres(1.3), 0.18, S.stuccoShade);
      opening(m, e, {
        at: ((i + 0.5) * e.length) / bays, y: y0 + metres(8.2), width: metres(5.6), height: metres(5.5), head: "round",
        glass: illuminated(L.lamp, i % 2 === 0), frame: M.marble, mullions: 2, arcSteps: 4,
      });
    }
  }

  // Open-air natatio (swimming pool) framed by a marble Corinthian portico on north & south sides.
  const natatio = subRect(f, -f.halfU * 0.36, f.halfU * 0.36, -f.halfV * 0.84, -f.halfV * 0.44);
  prism(m, subRect(f, -f.halfU * 0.4, f.halfU * 0.4, -f.halfV * 0.88, -f.halfV * 0.4), baseH, baseH + metres(0.55), M.marble, M.marble);
  cap(m, natatio, baseH + metres(0.6), L.water, 1.0);
  ancientColumnRow(m, f.at(-f.halfU * 0.4, -f.halfV * 0.88), f.at(f.halfU * 0.4, -f.halfV * 0.88), 10, baseH + metres(0.55), metres(6.8), metres(0.42), "corinthian", S.greyGranite, M.marble, f.yaw);
  prism(m, subRect(f, -f.halfU * 0.42, f.halfU * 0.42, -f.halfV * 0.92, -f.halfV * 0.84), baseH + metres(7.35), baseH + metres(8.5), M.marble, L.roof);

  // Soaring 3-bay vaulted frigidarium with 4 pairs of external stepped buttresses and Diocletian clerestory windows.
  const frigHalfU = f.halfU * 0.46, frigHalfV = f.halfV * 0.24;
  const frig = subRect(f, -frigHalfU, frigHalfU, -frigHalfV, frigHalfV);
  walls(m, frig, baseH, frigH, M.marble);
  for (let i = 0; i <= 3; i++) {
    const bu = -frigHalfU + (i * frigHalfU * 2) / 3;
    for (const side of [-1, 1] as const) {
      const [bx, bz] = f.at(bu, side * (frigHalfV + metres(3.6)));
      m.box(bx, baseH, bz, metres(2.8), metres(8.0), metres(7.2), S.stuccoShade, f.yaw);
      m.box(bx, baseH + metres(8.0), bz, metres(3.1), metres(0.65), metres(7.6), M.marble, f.yaw);
    }
  }
  for (const e of edgesOf(frig)) {
    band(m, e, frigH - metres(1.0), metres(1.0), 0.18, M.marble);
    if (e.length > frigHalfV * 2.2) {
      for (let i = 0; i < 3; i++) {
        opening(m, e, { at: ((i + 0.5) * e.length) / 3, y: baseH + metres(3.2), width: metres(10.5), height: metres(6.8), head: "round", glass: illuminated(L.lamp, true), frame: M.marble, mullions: 2, arcSteps: 6 });
      }
    }
  }
  ancientPedimentRoof(m, frig, frigH, metres(4.4), {
    roof: L.roof, rib: L.roofRib, gable: M.marble, tympanum: S.tympanumOchre, gold: S.giltBronze, acroteria: true,
  });

  // Sun-facing domed caldarium: stuccoed drum with marble cornice, ribbed dome, and dark oculus.
  const [dx, dz] = f.at(0, f.halfV * 0.6), dr = Math.min(f.halfU * 0.24, metres(21));
  lathe(m, dx, dz, [[dr, baseH], [dr, domeBase + metres(5.0)]], 16, S.stucco);
  lathe(m, dx, dz, [[dr * 1.04, domeBase + metres(5.0)], [dr * 1.04, domeBase + metres(5.9)]], 16, M.marble);
  lathe(m, dx, dz, [[dr * 0.96, domeBase + metres(5.9)], [dr * 0.82, domeBase + metres(10.2)], [dr * 0.5, domeBase + metres(13.6)], [metres(3.2), domeBase + metres(15.2)]], 16, L.roof);
  lathe(m, dx, dz, [[metres(3.2), domeBase + metres(15.2)], [0, domeBase + metres(15.2)]], 12, L.dark);

  // Flanking colonnaded palaestrae (exercise courtyards).
  for (const side of [-1, 1] as const) {
    const u0 = side < 0 ? -f.halfU * 0.9 : f.halfU * 0.56, u1 = side < 0 ? -f.halfU * 0.56 : f.halfU * 0.9;
    cap(m, subRect(f, u0, u1, -f.halfV * 0.55, f.halfV * 0.55), baseH + metres(0.12), L.sand, 0.94);
    const colU = side < 0 ? -f.halfU * 0.56 : f.halfU * 0.56;
    ancientColumnRow(m, f.at(colU, -f.halfV * 0.52), f.at(colU, f.halfV * 0.52), 8, baseH + metres(0.12), metres(5.8), metres(0.36), "corinthian", M.marble, M.trim, f.yaw);
  }
  return y0 + BATHS_TRAJAN_TOP;
}

/** Arcus Neroniani (Aqua Claudia branch): 520 m monumental Roman brick aqueduct arcade carrying level water specus across Caelian terrain. */
export function drawArcusNeroniani(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, M = ROME_MARBLE_LOOK, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const pierW = metres(2.3), pierD = Math.max(metres(2.8), f.halfV * 1.9), bayStep = metres(9.8);
  const springH = y0 + metres(10.5), archTop = y0 + metres(14.2), atticTop = y0 + metres(17.2);
  const totalU = f.halfU * 2, count = Math.max(8, Math.floor(totalU / bayStep));
  const step = totalU / count;
  // Two pieces of the aqueduct meet in one pier: the later piece stands its own inside the pier of the earlier, so no two faces share a plane.
  const laid = map.buildings.filter((o) => o.name === b.name && o.index < b.index && !o.hidden).map((o) => landmarkFrame(o.rings[0] ?? []));
  const ends = laid.flatMap((g) => [-g.halfU, g.halfU].map((u) => ({ at: g.at(u, 0), yaw: g.yaw })));
  for (let i = 0; i <= count; i++) {
    const su = -f.halfU + i * step, own = f.at(su, 0);
    const met = ends.find(({ at: [x, z] }) => Math.hypot(x - own[0], z - own[1]) < pierW / 2), [px, pz] = met?.at ?? own;
    const yaw = met?.yaw ?? f.yaw, less = met ? metres(0.12) : 0;
    // Each brick pier extends solidly down into the Caelian slope while the water specus stays level aloft.
    // In a map with the Caelian (it records `inner`) the foot reaches the lowest ground under the pier, so a pier
    // standing across a slope is not left hanging; a map without it keeps the foot the base arcade always had.
    const lowest = (v: number): number => { const [gx, gz] = f.at(su, v); return GROUND_Y + map.groundOffset(gx, gz) - 0.3; };
    const footY = map.hasTerrain ? Math.min(y0, GROUND_Y + map.groundOffset(px, pz) - 0.3, ...(map.inner ? [lowest(-pierD / 2), lowest(pierD / 2)] : [])) : 0;
    m.box(px, footY, pz, pierW - less, springH - footY, pierD - less, L.brick, yaw);
    m.box(px, springH, pz, pierW + metres(0.5) - less, metres(0.65), pierD + metres(0.5) - less, M.stone, yaw);
    if (i < count) {
      const [mx, mz] = f.at(su + step * 0.5, 0);
      m.box(mx, springH + metres(2.1), mz, step - pierW * 0.6, archTop - (springH + metres(2.1)), pierD * 0.88, L.brick, f.yaw);
      for (const end of [-1, 1] as const) {
        const [hx, hz] = f.at(su + step * (0.5 + end * 0.32), 0);
        m.box(hx, springH + metres(0.5), hz, step * 0.24, metres(1.8), pierD * 0.86, L.brick, f.yaw);
      }
    }
  }
  const attic = subRect(f, -f.halfU, f.halfU, -pierD * 0.46, pierD * 0.46);
  prism(m, attic, archTop, atticTop, L.brick, M.stone);
  for (const e of edgesOf(attic)) {
    if (e.length > pierD * 2) {
      band(m, e, archTop, metres(0.55), 0.14, M.marble);
      band(m, e, atticTop - metres(0.45), metres(0.5), 0.14, M.marble);
      pilaster(m, e, e.length * 0.5, archTop, atticTop - archTop, metres(1.0), 0.08, M.stone);
    }
  }
  cap(m, subRect(f, -f.halfU + metres(1), f.halfU - metres(1), -pierD * 0.24, pierD * 0.24), atticTop + metres(0.08), L.water, 1.0);
  return y0 + AQUEDUCT_TOP;
}

/** Colossus of Sol: Zenodorus' bronze Nero recut as the Sun god, moved by Hadrian to a brick-faced pedestal beside the
 *  amphitheatre (Historia Augusta, Hadrian 19.12) and standing in AD 320. Pose and crown follow coin images: a
 *  standing nude figure with a radiate crown, one hand on a rudder and a globe in the other; the details are a hypothesis. */
export function drawColossus(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, M = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const top = y0 + metres(COLOSSUS_BASE_M);
  retainingPlinth(m, map, outer, y0, L.brick);
  prism(m, outer, y0, top, L.brick, M.marble);
  for (const e of edgesOf(outer)) {
    band(m, e, y0, metres(0.9), 0.2, M.marble);
    band(m, e, top - metres(0.8), metres(0.8), 0.24, M.marble);
  }
  const s = (h: number): number => top + metres((h * COLOSSUS_M) / 31.5), [cx, cz] = f.at(0, 0);
  lathe(m, cx, cz, [
    [metres(2.7), s(0)], [metres(2.3), s(8)], [metres(2.9), s(14)], [metres(2.6), s(17.5)], [metres(3.3), s(22)],
    [metres(3.7), s(24.2)], [metres(1.3), s(25.4)], [metres(1.25), s(26.4)], [metres(1.9), s(27.6)], [metres(1.5), s(29.6)], [0, s(30.4)],
  ], 12, S.bronze);
  // Radiate crown: seven rays round the head.
  for (let i = 0; i < 7; i++) {
    const a = f.yaw + (i * Math.PI * 2) / 7, rx = cx + Math.cos(a) * metres(1.7), rz = cz + Math.sin(a) * metres(1.7);
    lathe(m, rx, rz, [[metres(0.32), s(28.4)], [0, s(28.4) + metres(3.4)]], 4, S.giltBronze);
  }
  // Arms: one lowered to a rudder standing on the pedestal, one bent forward with the globe.
  const [rx, rz] = f.at(metres(4.2), 0), [lx, lz] = f.at(-metres(4.4), -metres(1.2));
  m.box(rx, s(13.5), rz, metres(1.3), s(24) - s(13.5), metres(1.3), S.bronze, f.yaw);
  m.box(rx, top, rz, metres(0.7), s(13.5) - top, metres(0.7), S.bronze, f.yaw);
  m.box(rx, top, rz, metres(2.6), metres(3.2), metres(0.4), S.bronze, f.yaw);
  m.box(lx, s(16.5), lz, metres(1.3), s(24) - s(16.5), metres(1.3), S.bronze, f.yaw);
  lathe(m, lx, lz, [[0, s(14)], [metres(1.2), s(14.4)], [metres(1.6), s(15.6)], [metres(1.2), s(16.8)], [0, s(17.2)]], 10, S.giltBronze);
  return y0 + COLOSSUS_TOP;
}

/** Septizodium of Septimius Severus (AD 203): monumental three-storey marble nymphaeum facade at the SE foot of the
 *  Palatine greeting travelers from Via Appia. Follows Forma Urbis Romae fragments 7a-e/8a-c, 16th-century drawings
 *  of the surviving eastern pavilion (Heemskerck, Dosio, Duperac), Platner & Ashby (1929), Claridge (2010), and
 *  Lusnia (2004, 2014): high podium with front water basin, three semicircular exedrae, two projecting end pavilions,
 *  three superimposed polychrome Corinthian orders, and central imperial statue (HA, Severus 24.3). */
export function drawSeptizodium(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, M = ROME_MARBLE_LOOK, S = ROME_STONES;
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  // Orient the nymphaeum facade toward the south/SE (Via Appia & Circus Maximus) and backing wall against the Palatine.
  const fs = f.v[1] > 0 ? 1 : -1;
  const sv = (t: number): number => fs * t * f.halfV;
  const rect = (u0: number, u1: number, v0: number, v1: number) =>
    subRect(f, Math.min(u0, u1), Math.max(u0, u1), Math.min(v0, v1), Math.max(v0, v1));

  const podiumY = y0 + metres(3.6);
  const tiers = [
    { colH: metres(7.2), entH: metres(1.25), colR: metres(0.54), shaft: S.greyGranite },
    { colH: metres(6.2), entH: metres(1.2), colR: metres(0.48), shaft: S.gialloAntico },
    { colH: metres(5.2), entH: metres(1.15), colR: metres(0.42), shaft: M.marble },
  ] as const;
  const atticBot = podiumY + tiers.reduce((sum, t) => sum + t.colH + t.entH, 0);
  const atticTop = atticBot + metres(2.0);

  // Retaining plinth into Palatine slope, full-length travertine/marble podium, and front nymphaeum water basin.
  retainingPlinth(m, map, outer, y0, L.brick);
  prism(m, outer, y0, podiumY, M.stone, M.marble);
  for (const e of edgesOf(outer)) {
    band(m, e, y0, metres(0.75), 0.14, M.marble);
    band(m, e, podiumY - metres(0.55), metres(0.55), 0.18, M.marble);
  }
  const basin = rect(-f.halfU * 0.74, f.halfU * 0.74, sv(0.22), sv(0.90));
  cap(m, basin, podiumY + metres(0.08), L.water, 1.0);
  prism(m, rect(-f.halfU * 0.76, f.halfU * 0.76, sv(0.90), sv(1.0)), podiumY, podiumY + metres(0.85), M.marble, M.marble);

  // Solid ashlar-scored stucco backing wall against the Palatine slope with rear buttresses.
  const backWall = rect(-f.halfU, f.halfU, sv(-1.0), sv(-0.62));
  prism(m, backWall, podiumY, atticTop, S.stucco, M.marble);
  for (let i = 0; i <= 9; i++) {
    const bu = -f.halfU * 0.94 + (i * f.halfU * 1.88) / 9;
    const [bx, bz] = f.at(bu, sv(-0.98));
    m.box(bx, podiumY, bz, metres(1.5), atticTop - podiumY, metres(1.1), S.stuccoShade, f.yaw);
  }

  // Two projecting rectangular end pavilions (eastern wing attested by 16th-century drawings before 1588 demolition)
  // and four projecting avant-corps piers separating the three deep semicircular exedrae (Forma Urbis 7a-e/8a-c).
  const wingU = f.halfU * 0.76;
  const exedraCenters = [-f.halfU * 0.44, 0, f.halfU * 0.44] as const;
  const exedraR = Math.min(f.halfU * 0.17, f.halfV * 0.82);
  const pierUs = [-f.halfU * 0.67, -f.halfU * 0.22, f.halfU * 0.22, f.halfU * 0.67] as const;
  const arcSegs = 5;
  const arcPt = (eu: number, r: number, a: number) => f.at(eu + Math.cos(a) * r, sv(0.30) + fs * Math.sin(a) * r * 0.92);
  const arcChord = (eu: number, r: number, a0: number, a1: number, y: number, h: number, d: number, color: string) => {
    const p0 = arcPt(eu, r, a0), p1 = arcPt(eu, r, a1);
    const segW = Math.hypot(p1[0] - p0[0], p1[1] - p0[1]) + metres(0.28);
    m.box((p0[0] + p1[0]) * 0.5, y, (p0[1] + p1[1]) * 0.5, segW, h, d, color, Math.atan2(p1[1] - p0[1], p1[0] - p0[0]));
  };

  let tierY = podiumY;
  for (const tier of tiers) {
    const entBot = tierY + tier.colH, entTop = entBot + tier.entH;
    // Continuous marble stringcourse along the rear Palatine backing wall.
    prism(m, rect(-f.halfU * 1.01, f.halfU * 1.01, sv(-1.02), sv(-0.60)), entBot, entTop, M.marble, M.marble);

    // Projecting end pavilions: three-storey trabeated Corinthian colonnades around a stuccoed core.
    for (const side of [-1, 1] as const) {
      const u0 = side < 0 ? -f.halfU : wingU, u1 = side < 0 ? -wingU : f.halfU;
      const midU = (u0 + u1) * 0.5;
      prism(m, rect(u0, u1, sv(-0.62), sv(0.20)), tierY, entBot, S.stucco, M.marble);
      ancientColumnRow(m, f.at(u0 + metres(1.0), sv(0.84)), f.at(u1 - metres(1.0), sv(0.84)), 4, tierY, tier.colH, tier.colR, "corinthian", tier.shaft, M.trim, f.yaw);
      for (const colU of [u0 + metres(1.0), u1 - metres(1.0)]) {
        const [cx, cz] = f.at(colU, sv(0.46));
        ancientColumn(m, cx, tierY, cz, tier.colH, tier.colR, "corinthian", tier.shaft, M.trim, f.yaw);
      }
      prism(m, rect(u0 - metres(0.2), u1 + metres(0.2), sv(-0.62), sv(0.98)), entBot, entTop, M.marble, M.marble);
      const [nx, nz] = f.at(midU, sv(0.22));
      m.box(nx, tierY + metres(0.5), nz, Math.abs(u1 - u0) * 0.42, tier.colH * 0.62, metres(0.35), L.dark, f.yaw);
    }

    // Four projecting avant-corps piers separating the three exedrae, each fronted by paired columns.
    for (const pu of pierUs) {
      prism(m, rect(pu - metres(2.2), pu + metres(2.2), sv(-0.62), sv(0.34)), tierY, entBot, S.stucco, M.marble);
      for (const du of [-metres(1.3), metres(1.3)]) {
        const [cx, cz] = f.at(pu + du, sv(0.76));
        ancientColumn(m, cx, tierY, cz, tier.colH, tier.colR, "corinthian", tier.shaft, M.trim, f.yaw);
      }
      prism(m, rect(pu - metres(2.6), pu + metres(2.6), sv(-0.62), sv(0.96)), entBot, entTop, M.marble, M.marble);
    }

    // Three deep semicircular exedrae: segmented concave wall, curved columnar screen, and curved entablature arc.
    for (const eu of exedraCenters) {
      for (let i = 0; i < arcSegs; i++) {
        const a0 = Math.PI + (Math.PI * i) / arcSegs, a1 = Math.PI + (Math.PI * (i + 1)) / arcSegs;
        const am = (a0 + a1) * 0.5;
        arcChord(eu, exedraR, a0, a1, tierY, tier.colH, metres(0.95), i % 2 === 0 ? S.pavonazzetto : S.stuccoShade);
        const [cx, cz] = arcPt(eu, exedraR - metres(1.5), am);
        ancientColumn(m, cx, tierY, cz, tier.colH, tier.colR * 0.92, "corinthian", tier.shaft, M.trim, f.yaw);
        arcChord(eu, exedraR - metres(0.85), a0, a1, entBot, tier.entH, metres(2.3), M.marble);
      }
    }
    tierY = entTop;
  }

  // Flat marble attic following the projecting pavilions, avant-corps piers, and curved exedra rims (leaving niches open).
  for (const side of [-1, 1] as const) {
    const u0 = side < 0 ? -f.halfU * 1.01 : wingU - metres(0.2), u1 = side < 0 ? -wingU + metres(0.2) : f.halfU * 1.01;
    prism(m, rect(u0, u1, sv(-0.62), sv(0.96)), atticBot, atticTop, M.marble, M.stone);
  }
  for (const pu of pierUs) {
    prism(m, rect(pu - metres(2.5), pu + metres(2.5), sv(-0.62), sv(0.94)), atticBot, atticTop, M.marble, M.stone);
  }
  for (const eu of exedraCenters) {
    for (let i = 0; i < arcSegs; i++) {
      const a0 = Math.PI + (Math.PI * i) / arcSegs, a1 = Math.PI + (Math.PI * (i + 1)) / arcSegs;
      arcChord(eu, exedraR - metres(0.85), a0, a1, atticBot, atticTop - atticBot, metres(2.1), M.marble);
    }
  }

  // Exedra statue plinths in the water basin: central colossal statue of Septimius Severus (HA, Severus 24.3)
  // and flanking statues in the side exedrae (planetary deities / imperial family, reconstructed).
  for (let i = 0; i < exedraCenters.length; i++) {
    const eu = exedraCenters[i]!, isCenter = i === 1;
    const [sx, sz] = f.at(eu, sv(0.50));
    const plinthH = isCenter ? metres(2.2) : metres(1.6);
    const statH = isCenter ? metres(4.6) : metres(3.2);
    m.box(sx, podiumY, sz, isCenter ? metres(2.8) : metres(2.0), plinthH, isCenter ? metres(2.4) : metres(1.8), M.marble, f.yaw);
    lathe(m, sx, sz, [
      [metres(isCenter ? 0.65 : 0.45), podiumY + plinthH],
      [metres(isCenter ? 0.85 : 0.58), podiumY + plinthH + statH * 0.62],
      [metres(isCenter ? 0.48 : 0.34), podiumY + plinthH + statH * 0.85],
      [0, podiumY + plinthH + statH],
    ], 8, isCenter ? S.giltBronze : M.marble);
  }
  return y0 + SEPTIZODIUM_TOP;
}
