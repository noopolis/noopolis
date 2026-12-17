// Forum Romanum & Capitoline civic landmarks (AD 320): Curia Julia, Basilica Julia, Basilica Aemilia,
// Basilica of Maxentius and Constantine, and the Tabularium, built atop the shared ancient building kit.
import { illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import {
  ancientBasilica, ancientColumnRow, ancientPedimentRoof, subRect,
} from "./ancient-building-kit.ts";
import {
  band, edgesOf, landmarkBaseY, landmarkFrame, lathe, onEdge, opening, pilaster, prism, retainingPlinth, walls,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_STONES, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";

const metres = (m: number): number => m / CITY_UNIT;

export const CURIA_TOP = metres(26);
export const BASILICA_JULIA_TOP = metres(26);
export const BASILICA_AEMILIA_TOP = metres(26);
export const BASILICA_MAXENTIUS_TOP = metres(38);
export const TABULARIUM_TOP = metres(28);

/** Curia Julia (Diocletian's AD 283-305 Senate House): marble revetment dado, ashlar-scored white stucco upper walls,
 *  four full-height corner buttresses, bronze doors, three grand front windows, and sloped Chalcidicum porch. */
export function drawCuriaJulia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, S = ROME_STONES, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const podium = y0 + metres(2.2), dado = y0 + metres(8.0), eave = y0 + metres(20.0), rise = metres(4.4);
  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, podium, L.marble, L.marble);
  walls(m, outer, podium, dado, L.marble);
  walls(m, outer, dado, eave, S.stucco);

  for (const e of edgesOf(outer)) {
    band(m, e, dado - metres(0.45), metres(0.55), 0.14, L.marble);
    band(m, e, dado + metres(4.0), metres(0.28), 0.06, S.stuccoShade);
    band(m, e, dado + metres(8.0), metres(0.28), 0.06, S.stuccoShade);
    band(m, e, eave - metres(0.95), metres(0.95), 0.22, L.marble);
    // Diocletianic projecting corner buttresses rising the full wall height.
    pilaster(m, e, 0, y0, eave - y0, metres(2.1), 0.36, S.stucco);
    pilaster(m, e, 0, y0, dado - y0, metres(2.2), 0.4, L.marble);
    if (e.length <= f.halfV * 2.15) {
      // Monumental bronze double doors (originals moved to St. John Lateran) + three tall round-headed windows.
      opening(m, e, { at: e.length * 0.5, y: podium, width: metres(4.4), height: metres(6.2), head: "square", glass: S.bronze, frame: L.marble, mullions: 1 });
      for (const frac of [0.24, 0.5, 0.76]) {
        opening(m, e, {
          at: e.length * frac, y: y0 + metres(11.6), width: metres(2.4), height: metres(5.6), head: "round",
          glass: illuminated(L.lamp, true), frame: L.marble, arcSteps: 4,
        });
      }
    } else {
      // Solid masonry flanks with subtle vertical stuccoed blind pilasters.
      for (let i = 1; i < 4; i++) {
        pilaster(m, e, (i * e.length) / 4, dado, eave - dado, metres(0.9), 0.1, S.stuccoShade);
      }
    }
  }

  // Front Chalcidicum: stepped marble podium, 6 Corinthian columns, and sloped terracotta lean-to roof below the windows.
  const porchU0 = f.halfU, porchU1 = f.halfU + metres(3.6);
  prism(m, subRect(f, porchU0, porchU1, -f.halfV * 0.88, f.halfV * 0.88), y0, podium, L.marble, L.marble);
  prism(m, subRect(f, porchU1, porchU1 + metres(1.4), -f.halfV * 0.84, f.halfV * 0.84), y0, y0 + metres(1.1), L.marble, L.marble);
  ancientColumnRow(m, f.at(porchU1 - metres(0.55), -f.halfV * 0.78), f.at(porchU1 - metres(0.55), f.halfV * 0.78), 6, podium, metres(6.4), metres(0.36), "corinthian", L.marble, L.trim, f.yaw);
  const entY = podium + metres(6.4);
  prism(m, subRect(f, porchU0 - metres(0.15), porchU1 + metres(0.2), -f.halfV * 0.86, f.halfV * 0.86), entY, entY + metres(0.85), L.marble, L.marble);
  const [pA, pB, pC, pD] = subRect(f, porchU0 - metres(0.1), porchU1 + metres(0.35), -f.halfV * 0.88, f.halfV * 0.88);
  m.face([[pB![0], entY + metres(0.85), pB![1]], [pC![0], entY + metres(0.85), pC![1]], [pD![0], entY + metres(1.9), pD![1]], [pA![0], entY + metres(1.9), pA![1]]], L.roof, 0.92);

  ancientPedimentRoof(m, outer, eave, rise, {
    roof: L.roof, rib: L.roofRib, gable: L.marble, tympanum: S.tympanumOchre, gold: S.giltBronze, acroteria: true,
  });
  return y0 + CURIA_TOP;
}

/** Basilica Julia: 100 x 48 m two-storey travertine open-arcaded law courts with spectator terrace parapet and clerestory nave. */
export function drawBasilicaJulia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, S = ROME_STONES;
  const { f, y0 } = ancientBasilica(m, map, b, L, {
    podiumM: 2.0, aisleH: 12.4, naveH: 6.4, riseM: 4.2, stories: 2, order: "tuscan",
  });
  // Marble spectator terrace parapet (maenianum) and gilt corner acroteria crowning the two-storey travertine arcade.
  const paraY = y0 + metres(14.4);
  const paraRing = subRect(f, -f.halfU * 0.99, f.halfU * 0.99, -f.halfV * 0.99, f.halfV * 0.99);
  for (const e of edgesOf(paraRing)) {
    band(m, e, paraY, metres(1.1), 0.14, L.marble);
    const posts = Math.max(4, Math.round(e.length / metres(10)));
    for (let i = 0; i <= posts; i++) {
      const [px, pz] = onEdge(e, (i * e.length) / posts, 0.05);
      m.box(px, paraY + metres(1.1), pz, metres(0.55), metres(0.95), metres(0.55), S.giltBronze, Math.atan2(e.u[1], e.u[0]));
    }
  }
  return y0 + BASILICA_JULIA_TOP;
}

/** Basilica Aemilia: two-storey marble Portico of Gaius & Lucius (Tabernae Novae) with Doric frieze, portrait clipei & nave. */
export function drawBasilicaAemilia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, S = ROME_STONES;
  const { f, y0 } = ancientBasilica(m, map, b, L, {
    podiumM: 1.8, aisleH: 12.0, naveH: 6.2, riseM: 4.0, stories: 2, order: "doric",
  });
  // Marble attic above the Forum-facing Tabernae Novae portico with gilded portrait shields (imagines clipeatae) & polychrome accents.
  const atticY = y0 + metres(13.8);
  const atticRing = subRect(f, -f.halfU * 0.98, f.halfU * 0.98, -f.halfV * 0.98, f.halfV * 0.98);
  for (const e of edgesOf(atticRing)) {
    band(m, e, atticY, metres(1.5), 0.16, L.marble);
    band(m, e, atticY + metres(1.5), metres(0.35), 0.22, S.gialloAntico);
    if (e.length > f.halfV * 2.1) {
      const shields = Math.max(6, Math.round(e.length / metres(6.4)));
      const yaw = Math.atan2(e.u[1], e.u[0]);
      for (let i = 0; i < shields; i++) {
        const [sx, sz] = onEdge(e, ((i + 0.5) * e.length) / shields, 0.14);
        m.box(sx, atticY + metres(0.25), sz, metres(1.05), metres(1.05), metres(0.2), S.giltBronze, yaw);
      }
    }
  }
  return y0 + BASILICA_AEMILIA_TOP;
}

/** Basilica of Maxentius and Constantine (Basilica Nova, AD 312-315): 100 x 65 m, 35 m tall triple groin-vaulted hall.
 *  Stuccoed ashlar concrete exterior, 4 pairs of stepped flying/spur buttresses, semicircular Diocletian clerestory windows,
 *  gilded bronze nave roof tiles, Maxentian east vestibule, Constantinian porphyry south porch, and tiled west & north apses. */
export function drawBasilicaMaxentius(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_BRICK_LOOK, S = ROME_STONES, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const podium = y0 + metres(2.5), aisleTop = y0 + metres(23.5), naveTop = y0 + metres(34.5), rise = metres(3.5);
  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, podium, L.marble, L.marble);
  // Exterior brick-faced concrete finished in warm travertine-cream stucco scored to imitate ashlar masonry.
  prism(m, outer, podium, aisleTop, S.stucco, L.roof);

  for (const e of edgesOf(outer)) {
    band(m, e, y0 + metres(12.5), metres(0.85), 0.16, L.marble);
    band(m, e, aisleTop - metres(1.2), metres(1.2), 0.24, L.marble);
    const isLong = e.length > f.halfV * 2.2;
    const bays = isLong ? 3 : 5;
    for (let i = 0; i < bays; i++) {
      const at = ((i + 0.5) * e.length) / bays;
      pilaster(m, e, (i * e.length) / bays, podium, aisleTop - podium, isLong ? metres(3.2) : metres(1.8), isLong ? 0.42 : 0.26, S.stuccoShade);
      pilaster(m, e, (i * e.length) / bays, podium, aisleTop - podium, isLong ? metres(1.6) : metres(1.0), isLong ? 0.48 : 0.32, L.marble);
      opening(m, e, {
        at, y: podium + metres(1.8), width: (e.length / bays) * (isLong ? 0.48 : 0.52),
        height: metres(7.8), head: "round", glass: L.dark, frame: L.marble, arcSteps: 4,
      });
      opening(m, e, {
        at, y: y0 + metres(14.0), width: (e.length / bays) * (isLong ? 0.46 : 0.44),
        height: metres(6.8), head: "round", glass: illuminated(L.lamp, true), frame: L.marble, arcSteps: 4,
      });
    }
  }

  // Raised 35 m central triple groin-vaulted nave with 4 pairs of stepped external spur buttresses bracing the vaults.
  const naveHalfU = f.halfU * 0.84, naveHalfV = f.halfV * 0.36;
  const nave = subRect(f, -naveHalfU, naveHalfU, -naveHalfV, naveHalfV);
  walls(m, nave, aisleTop, naveTop, S.stucco);
  for (let i = 0; i <= 3; i++) {
    const bu = -naveHalfU + (i * naveHalfU * 2) / 3;
    for (const side of [-1, 1] as const) {
      const [bx, bz] = f.at(bu, side * (naveHalfV + metres(4.8)));
      m.box(bx, aisleTop, bz, metres(3.4), metres(8.5), metres(9.6), S.stuccoShade, f.yaw);
      m.box(bx, aisleTop + metres(8.5), bz, metres(3.8), metres(0.75), metres(10.0), L.marble, f.yaw);
    }
  }
  for (const e of edgesOf(nave)) {
    band(m, e, naveTop - metres(1.1), metres(1.1), 0.2, L.marble);
    if (e.length > f.halfV) {
      // Three monumental semicircular Diocletian (thermal) clerestory windows per flank.
      for (let i = 0; i < 3; i++) {
        opening(m, e, {
          at: ((i + 0.5) * e.length) / 3, y: aisleTop + metres(2.2), width: metres(12.5), height: metres(7.2), head: "round",
          glass: illuminated(L.lamp, true), frame: L.marble, mullions: 2, arcSteps: 6,
        });
      }
    }
  }
  // Gilded bronze roof tiles (tegulae aeneae inauratae) over the central vaulted nave.
  ancientPedimentRoof(m, nave, naveTop, rise, {
    roof: S.giltBronze, rib: L.gold, gable: L.marble, tympanum: S.tympanumOchre, gold: S.giltBronze, acroteria: true,
  });

  // Constantinian south porch fronting Via Sacra: stepped marble stairs, 4 red Egyptian porphyry columns & pedimented roof.
  const porchV0 = f.halfV, porchV1 = f.halfV + metres(5.2);
  const porchBase = subRect(f, -metres(13.5), metres(13.5), porchV0, porchV1);
  prism(m, porchBase, y0, podium, L.marble, L.marble);
  prism(m, subRect(f, -metres(12.5), metres(12.5), porchV1, porchV1 + metres(2.0)), y0, y0 + metres(1.2), L.marble, L.marble);
  ancientColumnRow(m, f.at(-metres(11.0), porchV1 - metres(0.85)), f.at(metres(11.0), porchV1 - metres(0.85)), 4, podium, metres(12.0), metres(0.72), "corinthian", S.porphyry, L.marble, f.yaw);
  const porchEntY = podium + metres(12.0);
  const porchEnt = subRect(f, -metres(13.6), metres(13.6), porchV0 - metres(0.2), porchV1 + metres(0.35));
  prism(m, porchEnt, porchEntY, porchEntY + metres(2.1), L.marble, L.marble);
  ancientPedimentRoof(m, porchEnt, porchEntY + metres(2.1), metres(2.6), {
    roof: L.roof, rib: L.roofRib, gable: L.marble, tympanum: S.tympanumOchre, gold: S.giltBronze, acroteria: true,
  });

  // Maxentian west apse (Colossus of Constantine) and Constantinian north apse with stuccoed drums and tiled half-domes.
  for (const [au, av, r, h] of [[-f.halfU - metres(0.4), 0, metres(11.2), metres(17.5)], [0, -f.halfV - metres(0.4), metres(10.0), metres(16.2)]] as const) {
    const [ax, az] = f.at(au, av);
    lathe(m, ax, az, [[r, podium], [r, podium + h]], 14, S.stucco);
    lathe(m, ax, az, [[r * 1.04, podium + h], [r * 1.04, podium + h + metres(0.9)]], 14, L.marble);
    lathe(m, ax, az, [[r * 1.05, podium + h + metres(0.9)], [r * 0.65, podium + h + metres(4.2)], [0, podium + h + metres(5.6)]], 14, L.roof);
  }
  return y0 + BASILICA_MAXENTIUS_TOP;
}

/** Tabularium: monumental rusticated peperino tuff substructure on the Capitoline crowned by the 11-bay Doric arcade
 *  and an upper Corinthian gallery overlooking the Forum Romanum. */
export function drawTabularium(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TUFF_LOOK, S = ROME_STONES, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const subTop = y0 + metres(12.5), galTop = y0 + metres(20.5), upperTop = y0 + metres(25.2), rise = metres(2.5);
  retainingPlinth(m, map, outer, y0, L.wall);
  prism(m, outer, y0, subTop, L.wall, L.stone);
  // Rusticated peperino stringcourses and narrow vaulted-corridor slit windows in the substructure.
  for (const e of edgesOf(outer)) {
    band(m, e, y0 + metres(6.2), metres(0.65), 0.14, L.stone);
    band(m, e, subTop - metres(0.85), metres(0.85), 0.2, L.trim);
    const slits = Math.max(3, Math.round(e.length / metres(10.5)));
    for (let i = 0; i < slits; i++) {
      opening(m, e, { at: ((i + 0.5) * e.length) / slits, y: y0 + metres(7.8), width: metres(1.3), height: metres(2.4), head: "square", glass: L.dark, frame: L.stone });
    }
  }
  // 11-bay Doric travertine-and-peperino arcade overlooking the Forum.
  const gallery = subRect(f, -f.halfU * 0.96, f.halfU * 0.96, -f.halfV * 0.92, f.halfV * 0.92);
  prism(m, gallery, subTop, galTop, L.trim, L.marble);
  for (const e of edgesOf(gallery)) {
    band(m, e, galTop - metres(1.0), metres(1.0), 0.2, L.marble);
    const bays = e.length > f.halfV * 1.9 ? 11 : Math.max(4, Math.round(e.length / metres(6.4)));
    ancientColumnRow(m, e.a, e.b, bays + 1, subTop, galTop - subTop - metres(1.0), metres(0.46), "doric", L.marble, L.trim, Math.atan2(e.u[1], e.u[0]));
    for (let i = 0; i < bays; i++) {
      opening(m, e, {
        at: ((i + 0.5) * e.length) / bays, y: subTop + metres(0.45), width: (e.length / bays) * 0.56, height: metres(6.0), head: "round",
        glass: illuminated(L.dark, false), frame: L.trim, arcSteps: 4,
      });
    }
  }
  // Upper Corinthian gallery storey with arched windows and low-pitched terracotta roof.
  const upper = subRect(f, -f.halfU * 0.88, f.halfU * 0.88, -f.halfV * 0.78, f.halfV * 0.78);
  walls(m, upper, galTop, upperTop, S.stucco);
  for (const e of edgesOf(upper)) {
    band(m, e, upperTop - metres(0.75), metres(0.75), 0.16, L.marble);
    const bays = e.length > f.halfV * 1.9 ? 11 : Math.max(4, Math.round(e.length / metres(6.4)));
    for (let i = 0; i < bays; i++) {
      pilaster(m, e, (i * e.length) / bays, galTop, upperTop - galTop, metres(0.65), 0.12, L.marble);
      opening(m, e, {
        at: ((i + 0.5) * e.length) / bays, y: galTop + metres(0.8), width: (e.length / bays) * 0.44, height: metres(3.0), head: "round",
        glass: L.dark, frame: L.marble, arcSteps: 4,
      });
    }
  }
  ancientPedimentRoof(m, upper, upperTop, rise, {
    roof: L.roof, rib: L.roofRib, gable: L.marble, tympanum: S.stuccoShade,
  });
  return y0 + TABULARIUM_TOP;
}
