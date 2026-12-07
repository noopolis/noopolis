// Imperial Rome (AD 320) imperial complex landmarks: Palatine Imperial Palace (Domus Flavia, Domus Augustana &
// Stadium of Domitian), Baths of Trajan (Thermae Traiani), and the Arcus Neroniani (Aqua Claudia aqueduct branch).
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { ancientColumnRow, ancientPedimentRoof, subRect } from "./ancient-building-kit.ts";
import {
  band, cap, edgesOf, landmarkBaseY, landmarkFrame, lathe, opening, pilaster, prism, retainingPlinth, walls,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK } from "./skin-rome-landmarks.ts";

const metres = (m: number): number => m / CITY_UNIT;

export const PALATINE_TOP = metres(30);
export const BATHS_TRAJAN_TOP = metres(34);
export const AQUEDUCT_TOP = metres(19);

/** Palatine Imperial Palace: Domus Flavia (Aula Regia), Domus Augustana peristyle & curved Circus facade, Stadium of Domitian. */
export function drawPalatinePalace(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, M = ROME_MARBLE_LOOK, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const terrace = y0 + metres(8.5), wingH = y0 + metres(20.5), aulaH = y0 + metres(26.5);
  retainingPlinth(m, map, outer, y0, L.brick);
  prism(m, outer, y0, terrace, L.brick, L.stone);
  for (const e of edgesOf(outer)) {
    band(m, e, terrace - metres(0.8), metres(0.85), 0.14, M.marble);
    const bays = Math.max(4, Math.round(e.length / metres(10)));
    for (let i = 0; i < bays; i++) {
      opening(m, e, { at: (i + 0.5) * e.length / bays, y: y0 + metres(0.6), width: e.length / bays * 0.5, height: metres(6.2), head: "round", glass: L.dark, frame: L.stone, arcSteps: 4 });
    }
  }
  const aula = subRect(f, -f.halfU * 0.92, -f.halfU * 0.25, -f.halfV * 0.88, -f.halfV * 0.12);
  prism(m, aula, terrace, aulaH, L.brick, L.brick);
  ancientPedimentRoof(m, aula, aulaH, metres(3.2), {
    roof: L.roof, rib: L.roofRib, gable: M.marble, tympanum: L.stone, gold: M.gold, acroteria: true,
  });
  const court = subRect(f, -f.halfU * 0.88, -f.halfU * 0.22, -f.halfV * 0.04, f.halfV * 0.82);
  prism(m, court, terrace, wingH, L.brick, L.roof);
  const garden = subRect(f, -f.halfU * 0.72, -f.halfU * 0.36, f.halfV * 0.12, f.halfV * 0.66);
  cap(m, garden, wingH + metres(0.1), "#4b6b3b", 0.95);
  const [fx, fz] = f.at(-f.halfU * 0.54, f.halfV * 0.39);
  lathe(m, fx, fz, [[metres(7.5), wingH + metres(0.12)], [metres(7.5), wingH + metres(1.4)], [metres(6.2), wingH + metres(1.4)]], 8, M.marble);
  lathe(m, fx, fz, [[metres(6.0), wingH + metres(1.1)], [0, wingH + metres(1.15)]], 8, L.water);
  const stadiumWall = subRect(f, f.halfU * 0.1, f.halfU * 0.9, -f.halfV * 0.88, f.halfV * 0.88);
  prism(m, stadiumWall, terrace, wingH - metres(2.5), L.brick, L.roof);
  const arena = subRect(f, f.halfU * 0.22, f.halfU * 0.78, -f.halfV * 0.74, f.halfV * 0.74);
  cap(m, arena, wingH - metres(2.3), L.sand, 0.96);
  const [ex, ez] = f.at(f.halfU * 0.82, 0);
  m.box(ex, terrace, ez, metres(14), metres(16), metres(30), M.marble, f.yaw);
  m.box(ex, terrace + metres(16), ez, metres(15), metres(1.5), metres(32), L.roof, f.yaw);
  ancientColumnRow(m, f.at(-f.halfU * 0.85, f.halfV * 0.9), f.at(f.halfU * 0.85, f.halfV * 0.9), 14, terrace, metres(11.5), metres(0.58), "corinthian", M.marble, M.trim, f.yaw);
  return y0 + PALATINE_TOP;
}

/** Baths of Trajan (Thermae Traiani): symmetrical Oppian bath block with vaulted frigidarium, domed caldarium & natatio pool. */
export function drawBathsOfTrajan(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, M = ROME_MARBLE_LOOK, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const baseH = y0 + metres(16.5), frigH = y0 + metres(27.5), domeBase = y0 + metres(18.5);
  retainingPlinth(m, map, outer, y0, L.brick);
  prism(m, outer, y0, baseH, L.brick, L.roof);
  for (const e of edgesOf(outer)) {
    band(m, e, y0 + metres(7.5), metres(0.75), 0.12, M.marble);
    band(m, e, baseH - metres(0.9), metres(0.95), 0.16, M.marble);
    const bays = Math.max(4, Math.round(e.length / metres(12)));
    for (let i = 0; i < bays; i++) {
      opening(m, e, { at: (i + 0.5) * e.length / bays, y: y0 + metres(8.6), width: metres(5.5), height: metres(5.6), head: "round",
        glass: illuminated(L.lamp, i % 2 === 0), frame: M.marble, mullions: 2, arcSteps: 4 });
    }
  }
  const natatio = subRect(f, -f.halfU * 0.36, f.halfU * 0.36, -f.halfV * 0.86, -f.halfV * 0.42);
  cap(m, natatio, baseH + metres(0.15), L.water, 1.0);
  ancientColumnRow(m, f.at(-f.halfU * 0.4, -f.halfV * 0.88), f.at(f.halfU * 0.4, -f.halfV * 0.88), 10, baseH, metres(6.8), metres(0.42), "corinthian", M.marble, M.trim, f.yaw);
  const frig = subRect(f, -f.halfU * 0.44, f.halfU * 0.44, -f.halfV * 0.24, f.halfV * 0.24);
  walls(m, frig, baseH, frigH, M.marble);
  ancientPedimentRoof(m, frig, frigH, metres(4.2), {
    roof: L.roof, rib: L.roofRib, gable: M.marble, tympanum: L.stone,
  });
  const [dx, dz] = f.at(0, f.halfV * 0.58), dr = Math.min(f.halfU * 0.24, metres(21));
  lathe(m, dx, dz, [[dr, baseH], [dr, domeBase + metres(5.0)], [dr * 0.88, domeBase + metres(9.5)], [dr * 0.55, domeBase + metres(13.2)], [metres(3.2), domeBase + metres(14.8)]], 16, L.brick);
  lathe(m, dx, dz, [[metres(3.2), domeBase + metres(14.8)], [0, domeBase + metres(14.8)]], 12, L.dark);
  for (const side of [-1, 1] as const) {
    const u0 = side < 0 ? -f.halfU * 0.9 : f.halfU * 0.56, u1 = side < 0 ? -f.halfU * 0.56 : f.halfU * 0.9;
    cap(m, subRect(f, u0, u1, -f.halfV * 0.55, f.halfV * 0.55), baseH + metres(0.12), L.sand, 0.94);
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
  for (let i = 0; i <= count; i++) {
    const su = -f.halfU + i * step, [px, pz] = f.at(su, 0);
    // Each brick pier extends solidly down into the Caelian slope while the water specus stays level aloft.
    const footY = map.hasTerrain ? Math.min(y0, GROUND_Y + map.groundOffset(px, pz) - 0.3) : 0;
    m.box(px, footY, pz, pierW, springH - footY, pierD, L.brick, f.yaw);
    m.box(px, springH, pz, pierW + metres(0.5), metres(0.65), pierD + metres(0.5), M.stone, f.yaw);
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
