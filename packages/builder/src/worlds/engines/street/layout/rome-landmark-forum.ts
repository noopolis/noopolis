// Forum Romanum & Capitoline civic landmarks (AD 320): Curia Julia, Basilica Julia, Basilica Aemilia,
// Basilica of Maxentius and Constantine, and the Tabularium, built atop the shared ancient building kit.
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import {
  ancientBasilica, ancientColumnRow, ancientPedimentRoof, subRect,
} from "./ancient-building-kit.ts";
import {
  band, edgesOf, landmarkBaseY, landmarkFrame, lathe, opening, pilaster, prism, retainingPlinth, walls,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";

const metres = (m: number): number => m / CITY_UNIT;

export const CURIA_TOP = metres(26);
export const BASILICA_JULIA_TOP = metres(26);
export const BASILICA_AEMILIA_TOP = metres(26);
export const BASILICA_MAXENTIUS_TOP = metres(38);
export const TABULARIUM_TOP = metres(28);

/** Curia Julia (Diocletian's AD 283 brick Senate House): marble dado, Chalcidicum porch, bronze doors & pedimented roof. */
export function drawCuriaJulia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const podium = y0 + metres(2.2), dado = y0 + metres(7.8), eave = y0 + metres(19.5), rise = metres(4.5);
  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, podium, L.marble, L.marble);
  walls(m, outer, podium, dado, L.marble);
  walls(m, outer, dado, eave, L.brick);
  for (const e of edgesOf(outer)) {
    band(m, e, dado - metres(0.5), metres(0.6), 0.1, L.marble);
    band(m, e, eave - metres(0.9), metres(0.9), 0.16, L.marble);
    pilaster(m, e, 0, y0, metres(19.5), metres(1.6), 0.24, L.brick);
    if (e.length <= f.halfV * 2.15) {
      opening(m, e, { at: e.length * 0.5, y: podium, width: metres(4.2), height: metres(6.2), head: "square", glass: "#6e5032", frame: L.marble, mullions: 1 });
      for (const frac of [0.26, 0.5, 0.74]) {
        opening(m, e, {
          at: e.length * frac, y: y0 + metres(10.6), width: metres(2.3), height: metres(5.4), head: "round",
          glass: illuminated(L.lamp, true), frame: L.marble,
        });
      }
    } else {
      for (let i = 0; i < 4; i++) {
        opening(m, e, { at: ((i + 0.5) * e.length) / 4, y: y0 + metres(11.5), width: metres(2.0), height: metres(4.2), head: "round", glass: L.dark, frame: L.trim });
      }
    }
  }
  // Stepped front Chalcidicum portico with Corinthian marble colonnade.
  const porchU0 = f.halfU, porchU1 = f.halfU + metres(3.2);
  prism(m, subRect(f, porchU0, porchU1, -f.halfV * 0.85, f.halfV * 0.85), y0, podium, L.marble, L.marble);
  ancientColumnRow(m, f.at(porchU1 - metres(0.55), -f.halfV * 0.76), f.at(porchU1 - metres(0.55), f.halfV * 0.76), 6, podium, metres(6.6), metres(0.36), "corinthian", L.marble, L.trim, f.yaw);
  prism(m, subRect(f, porchU0 - metres(0.2), porchU1 + metres(0.2), -f.halfV * 0.84, f.halfV * 0.84), podium + metres(6.6), podium + metres(7.8), L.marble, L.roof);
  ancientPedimentRoof(m, outer, eave, rise, {
    roof: L.roof, rib: L.roofRib, gable: L.marble, tympanum: L.stone, gold: L.gold, acroteria: true,
  });
  return y0 + CURIA_TOP;
}

/** Basilica Julia: 100 x 48 m two-storey travertine & marble colonnaded law courts with raised clerestory nave. */
export function drawBasilicaJulia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const { y0 } = ancientBasilica(m, map, b, ROME_TRAVERTINE_LOOK, {
    podiumM: 2.0, aisleH: 12.2, naveH: 6.2, riseM: 4.2, stories: 2, order: "tuscan",
  });
  return y0 + BASILICA_JULIA_TOP;
}

/** Basilica Aemilia: two-storey marble Tabernae Novae portico fronting Via Sacra + polychrome clerestory nave. */
export function drawBasilicaAemilia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const { y0 } = ancientBasilica(m, map, b, ROME_MARBLE_LOOK, {
    podiumM: 1.8, aisleH: 11.8, naveH: 6.0, riseM: 4.0, stories: 2, order: "doric",
  });
  return y0 + BASILICA_AEMILIA_TOP;
}

/** Basilica of Maxentius and Constantine (Basilica Nova, AD 312-315): 100 x 65 m, 35 m tall triple-vaulted imperial hall. */
export function drawBasilicaMaxentius(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const podium = y0 + metres(2.5), aisleTop = y0 + metres(23.5), naveTop = y0 + metres(34.5), rise = metres(3.5);
  retainingPlinth(m, map, outer, y0, L.brick);
  prism(m, outer, y0, podium, L.marble, L.marble);
  prism(m, outer, podium, aisleTop, L.brick, L.roof);
  for (const e of edgesOf(outer)) {
    band(m, e, y0 + metres(12.5), metres(0.75), 0.12, L.marble);
    band(m, e, aisleTop - metres(1.1), metres(1.1), 0.18, L.marble);
    const bays = e.length > f.halfV * 2.2 ? 3 : 2;
    for (let i = 0; i < bays; i++) {
      const at = ((i + 0.5) * e.length) / bays;
      pilaster(m, e, (i * e.length) / bays, podium, aisleTop - podium, metres(2.8), 0.34, L.brick);
      pilaster(m, e, (i * e.length) / bays, podium, aisleTop - podium, metres(1.6), 0.4, L.marble);
      opening(m, e, { at, y: podium + metres(2.0), width: (e.length / bays) * 0.46, height: metres(7.8), head: "round", glass: L.dark, frame: L.marble });
      opening(m, e, {
        at, y: y0 + metres(14.0), width: (e.length / bays) * 0.44, height: metres(6.6), head: "round",
        glass: illuminated(L.lamp, true), frame: L.marble,
      });
    }
  }
  const nave = subRect(f, -f.halfU * 0.82, f.halfU * 0.82, -f.halfV * 0.36, f.halfV * 0.36);
  walls(m, nave, aisleTop, naveTop, L.marble);
  for (const e of edgesOf(nave)) {
    band(m, e, naveTop - metres(1.0), metres(1.0), 0.16, L.marble);
    if (e.length > f.halfV) {
      for (let i = 0; i < 3; i++) {
        opening(m, e, {
          at: ((i + 0.5) * e.length) / 3, y: aisleTop + metres(2.0), width: metres(9.5), height: metres(6.8), head: "round",
          glass: illuminated(L.lamp, true), frame: L.trim, mullions: 2,
        });
      }
    }
  }
  ancientPedimentRoof(m, nave, naveTop, rise, {
    roof: L.gold, rib: L.gold, gable: L.marble, tympanum: L.stone, gold: L.gold, acroteria: true,
  });
  // Constantinian south porphyry-columned porch fronting Via Sacra + semicircular west & north apses.
  const porchV0 = f.halfV, porchV1 = f.halfV + metres(4.5);
  prism(m, subRect(f, -metres(13), metres(13), porchV0, porchV1), y0, podium, L.marble, L.marble);
  ancientColumnRow(m, f.at(-metres(11.2), porchV1 - metres(0.8)), f.at(metres(11.2), porchV1 - metres(0.8)), 4, podium, metres(11.5), metres(0.68), "corinthian", "#7c4246", L.marble, f.yaw);
  prism(m, subRect(f, -metres(13.2), metres(13.2), porchV0, porchV1 + metres(0.3)), podium + metres(11.5), podium + metres(13.6), L.marble, L.roof);
  const [ax, az] = f.at(-f.halfU - metres(0.5), 0);
  lathe(m, ax, az, [[metres(10.5), podium], [metres(10.5), podium + metres(16.5)], [metres(6.2), podium + metres(20.5)], [0, podium + metres(22.0)]], 14, L.brick);
  const [nx, nz] = f.at(0, -f.halfV - metres(0.5));
  lathe(m, nx, nz, [[metres(9.5), podium], [metres(9.5), podium + metres(15.5)], [metres(5.5), podium + metres(19.2)], [0, podium + metres(20.6)]], 14, L.brick);
  return y0 + BASILICA_MAXENTIUS_TOP;
}

/** Tabularium: monumental peperino tuff substructure on the Capitoline crowned by the 11-bay Doric travertine arcade. */
export function drawTabularium(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TUFF_LOOK, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const subTop = y0 + metres(12.5), galTop = y0 + metres(20.5), atticTop = y0 + metres(24.5), rise = metres(3.0);
  retainingPlinth(m, map, outer, y0, L.wall);
  prism(m, outer, y0, subTop, L.wall, L.stone);
  const gallery = subRect(f, -f.halfU * 0.96, f.halfU * 0.96, -f.halfV * 0.92, f.halfV * 0.92);
  prism(m, gallery, subTop, galTop, L.marble, L.marble);
  for (const e of edgesOf(gallery)) {
    band(m, e, galTop - metres(0.9), metres(0.9), 0.16, L.marble);
    const bays = Math.max(4, Math.round(e.length / metres(6.4)));
    ancientColumnRow(m, e.a, e.b, bays + 1, subTop, galTop - subTop - metres(0.9), metres(0.45), "doric", L.marble, L.trim, Math.atan2(e.u[1], e.u[0]));
    for (let i = 0; i < bays; i++) {
      opening(m, e, {
        at: ((i + 0.5) * e.length) / bays, y: subTop + metres(0.4), width: (e.length / bays) * 0.56, height: metres(6.2), head: "round",
        glass: illuminated(L.dark, false), frame: L.trim, arcSteps: 4,
      });
    }
  }
  const upper = subRect(f, -f.halfU * 0.84, f.halfU * 0.84, -f.halfV * 0.72, f.halfV * 0.72);
  walls(m, upper, galTop, atticTop, L.trim);
  ancientPedimentRoof(m, upper, atticTop, rise, {
    roof: L.roof, rib: L.roofRib, gable: L.marble, tympanum: L.stone,
  });
  return y0 + TABULARIUM_TOP;
}
