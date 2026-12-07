// Forum Romanum & Capitoline civic landmarks (AD 320): Curia Julia, Basilica Julia, Basilica Aemilia,
// Basilica of Maxentius and Constantine, and the Tabularium, lifted onto terrain with retaining substructures.
import { illuminated, type CitySolids } from "../../../shared/layout/city-solids.ts";
import {
  band, edgesOf, landmarkBaseY, landmarkFrame, onEdge, opening, pilaster, prism, retainingPlinth, ridgeRoof, walls,
  type LandmarkFrame,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import { ROME_BRICK_LOOK, ROME_MARBLE_LOOK, ROME_TRAVERTINE_LOOK, ROME_TUFF_LOOK } from "./skin-rome-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const metres = (m: number): number => m / CITY_UNIT;

export const CURIA_TOP = metres(26);
export const BASILICA_JULIA_TOP = metres(26);
export const BASILICA_AEMILIA_TOP = metres(26);
export const BASILICA_MAXENTIUS_TOP = metres(38);
export const TABULARIUM_TOP = metres(28);

function subRect(f: LandmarkFrame, u0: number, u1: number, v0: number, v1: number): Point2[] {
  return [f.at(u0, v0), f.at(u1, v0), f.at(u1, v1), f.at(u0, v1)];
}

/** Curia Julia (Diocletian's AD 283 brick Senate House): marble dado, bronze doors, 3 tall windows & pedimented roof. */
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
    pilaster(m, e, 0, y0, metres(19.5), metres(1.3), 0.18, L.brick);
    if (e.length <= f.halfV * 2.15) {
      opening(m, e, { at: e.length * 0.5, y: podium, width: metres(4.2), height: metres(6.2), head: "square", glass: "#6e5032", frame: L.marble, mullions: 1 });
      for (const frac of [0.26, 0.5, 0.74]) {
        opening(m, e, { at: e.length * frac, y: y0 + metres(10.6), width: metres(2.3), height: metres(5.4), head: "round",
          glass: illuminated(L.lamp, true), frame: L.marble });
      }
    } else {
      for (let i = 0; i < 4; i++) {
        opening(m, e, { at: (i + 0.5) * e.length / 4, y: y0 + metres(11.5), width: metres(2.0), height: metres(4.2), head: "round", glass: L.dark, frame: L.trim });
      }
    }
  }
  ridgeRoof(m, outer, eave, rise, L.roof, L.marble, L.marble);
  const [vx, vz] = f.at(f.halfU * 0.85, 0);
  m.box(vx, eave + rise, vz, metres(1.2), metres(2.2), metres(1.2), L.gold, f.yaw);
  return y0 + CURIA_TOP;
}

/** Basilica Julia: 100 x 48 m two-storey travertine & marble arcaded law courts with raised clerestory nave. */
export function drawBasilicaJulia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_TRAVERTINE_LOOK, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const podium = y0 + metres(2.0), aisleTop = y0 + metres(14.5), naveTop = y0 + metres(20.5), rise = metres(4.2);
  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, podium, L.marble, L.marble);
  prism(m, outer, podium, aisleTop, L.wall, L.roof);
  for (const e of edgesOf(outer)) {
    band(m, e, podium + metres(6.2), metres(0.65), 0.12, L.marble);
    band(m, e, aisleTop - metres(0.8), metres(0.85), 0.16, L.marble);
    const bays = Math.max(4, Math.round(e.length / metres(5.8)));
    for (let i = 0; i < bays; i++) {
      const at = (i + 0.5) * e.length / bays, w = e.length / bays * 0.56;
      opening(m, e, { at, y: podium, width: w, height: metres(5.2), head: "round", glass: L.dark, frame: L.marble, arcSteps: 4 });
      opening(m, e, { at, y: podium + metres(7.0), width: w * 0.9, height: metres(4.8), head: "round", glass: illuminated(L.lamp, i % 3 === 0), frame: L.marble, arcSteps: 4 });
    }
  }
  const nave = subRect(f, -f.halfU * 0.78, f.halfU * 0.78, -f.halfV * 0.44, f.halfV * 0.44);
  walls(m, nave, aisleTop, naveTop, L.marble);
  for (const e of edgesOf(nave)) {
    band(m, e, naveTop - metres(0.7), metres(0.7), 0.12, L.marble);
    const bays = Math.max(3, Math.round(e.length / metres(7.5)));
    for (let i = 0; i < bays; i++) {
      opening(m, e, { at: (i + 0.5) * e.length / bays, y: aisleTop + metres(1.4), width: metres(2.6), height: metres(3.4), head: "round",
        glass: illuminated(L.lamp, i % 2 === 0), frame: L.trim, arcSteps: 4 });
    }
  }
  ridgeRoof(m, nave, naveTop, rise, L.roof, L.marble, L.marble);
  return y0 + BASILICA_JULIA_TOP;
}

/** Basilica Aemilia: two-storey marble Tabernae Novae portico fronting Via Sacra + polychrome clerestory nave. */
export function drawBasilicaAemilia(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const L = ROME_MARBLE_LOOK, outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const podium = y0 + metres(1.8), porticoTop = y0 + metres(13.8), naveTop = y0 + metres(20.0), rise = metres(4.0);
  retainingPlinth(m, map, outer, y0, L.stone);
  prism(m, outer, y0, podium, L.marble, L.marble);
  prism(m, outer, podium, porticoTop, L.wall, L.roof);
  for (const e of edgesOf(outer)) {
    band(m, e, podium + metres(6.0), metres(0.65), 0.12, L.marble);
    band(m, e, porticoTop - metres(0.85), metres(0.9), 0.16, L.marble);
    const bays = Math.max(3, Math.round(e.length / metres(5.6)));
    for (let i = 0; i < bays; i++) {
      const at = (i + 0.5) * e.length / bays, w = e.length / bays * 0.54;
      opening(m, e, { at, y: podium, width: w, height: metres(5.0), head: "round", glass: L.dark, frame: L.trim, arcSteps: 4 });
      opening(m, e, { at, y: podium + metres(6.8), width: w * 0.85, height: metres(4.6), head: "round", glass: illuminated(L.lamp, i % 4 === 0), frame: L.trim, arcSteps: 4 });
    }
  }
  const nave = subRect(f, -f.halfU * 0.84, f.halfU * 0.84, -f.halfV * 0.42, f.halfV * 0.42);
  walls(m, nave, porticoTop, naveTop, L.marble);
  ridgeRoof(m, nave, naveTop, rise, L.roof, L.marble, L.gold);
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
      const at = (i + 0.5) * e.length / bays;
      pilaster(m, e, i * e.length / bays, podium, aisleTop - podium, metres(2.0), 0.16, L.marble);
      opening(m, e, { at, y: podium + metres(2.0), width: e.length / bays * 0.46, height: metres(7.8), head: "round", glass: L.dark, frame: L.marble });
      opening(m, e, { at, y: y0 + metres(14.0), width: e.length / bays * 0.44, height: metres(6.6), head: "round",
        glass: illuminated(L.lamp, true), frame: L.marble });
    }
  }
  const nave = subRect(f, -f.halfU * 0.82, f.halfU * 0.82, -f.halfV * 0.36, f.halfV * 0.36);
  walls(m, nave, aisleTop, naveTop, L.marble);
  for (const e of edgesOf(nave)) {
    band(m, e, naveTop - metres(1.0), metres(1.0), 0.16, L.marble);
    if (e.length > f.halfV) {
      for (let i = 0; i < 3; i++) {
        opening(m, e, { at: (i + 0.5) * e.length / 3, y: aisleTop + metres(2.0), width: metres(9.5), height: metres(6.8), head: "round",
          glass: illuminated(L.lamp, true), frame: L.trim, mullions: 2 });
      }
    }
  }
  ridgeRoof(m, nave, naveTop, rise, L.gold, L.marble, L.gold);
  const [px, pz] = f.at(0, f.halfV + metres(1.6));
  m.box(px, podium, pz, metres(24), metres(12.5), metres(4.5), L.marble, f.yaw);
  const [ax, az] = f.at(-f.halfU - metres(2.0), 0);
  m.box(ax, podium, az, metres(7), metres(18), metres(20), L.brick, f.yaw);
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
    for (let i = 0; i <= bays; i++) {
      const [cx, cz] = onEdge(e, i * e.length / bays, 0.16);
      m.box(cx, subTop, cz, metres(0.9), galTop - subTop, metres(0.9), L.marble, f.yaw);
    }
    for (let i = 0; i < bays; i++) {
      opening(m, e, { at: (i + 0.5) * e.length / bays, y: subTop + metres(0.4), width: e.length / bays * 0.56, height: metres(6.2), head: "round",
        glass: illuminated(L.dark, false), frame: L.trim, arcSteps: 4 });
    }
  }
  const upper = subRect(f, -f.halfU * 0.84, f.halfU * 0.84, -f.halfV * 0.72, f.halfV * 0.72);
  walls(m, upper, galTop, atticTop, L.trim);
  ridgeRoof(m, upper, atticTop, rise, L.roof, L.marble, L.marble);
  return y0 + TABULARIUM_TOP;
}
