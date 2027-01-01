// Generic classical ancient monumental builders (CitySolids, layout layer: no three.js, no DOM, no city names).
// Shared by ancient Mediterranean cities for podium temples, circular tholoi, colonnaded clerestory basilicas,
// and domed thermal/assembly halls. Callers supply all colours via AncientLook.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import {
  band, edgesOf, facing, landmarkBaseY, landmarkFrame, lathe, onEdge, opening, pilaster, prism, retainingPlinth, walls,
  type LandmarkFrame,
} from "./city-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { CITY_UNIT } from "./city-map-format.ts";
import {
  ancientColumn, ancientColumnRow, ancientPedimentRoof, subRect,
  type AncientLook, type AncientOrder, type AncientPedimentOptions,
} from "./ancient-orders.ts";
import type { Point2 } from "./street-path-types.ts";

export {
  ancientColumn, ancientColumnRow, ancientPedimentRoof, subRect,
  type AncientLook, type AncientOrder, type AncientPedimentOptions,
};

const m2u = (metres: number): number => metres / CITY_UNIT;
const TAU = Math.PI * 2;

/** Lean-to roof of a colonnade: one strip from each side of `outer` (at `eave`) down to the court (at `lip`). Each corner runs
 *  to the court corner nearest to it, because the two rings may start at different corners. */
export function ancientCourtRoof(
  m: CitySolids, outer: readonly Point2[], court: readonly Point2[], eave: number, lip: number, roof: Material, light: number,
): void {
  const far = (p: Point2, q: Point2) => Math.hypot(p[0] - q[0], p[1] - q[1]);
  const nearest = (p: Point2) => court.reduce((best, q) => (far(p, q) < far(p, best) ? q : best));
  outer.forEach((a, i) => {
    const b = outer[(i + 1) % outer.length]!, c = nearest(b), d = nearest(a);
    m.face([[a[0], eave, a[1]], [b[0], eave, b[1]], [c[0], lip, c[1]], [d[0], lip, d[1]]], roof, light);
  });
}

export interface AncientTempleOptions {
  podiumM?: number;
  colM?: number;
  riseM?: number;
  colsFront?: number;
  colsFlank?: number;
  order?: AncientOrder;
  peripteral?: boolean;
  roof?: Material;
  goldAcroteria?: boolean;
  quadriga?: boolean;
  flipFront?: boolean;
}

/** Classical podium temple: high podium with cheek-walled front steps, tapered colonnade, cella, entablature & pediment. */
export function ancientPodiumTemple(
  m: CitySolids,
  map: CityMap,
  b: MapBuilding,
  look: AncientLook,
  opts: AncientTempleOptions = {},
): { f: LandmarkFrame; y0: number; top: number } {
  const outer = b.rings[0] ?? [], rawF = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const f: LandmarkFrame = opts.flipFront
    ? {
      ...rawF, u: [-rawF.u[0], -rawF.u[1]], v: [-rawF.v[0], -rawF.v[1]], yaw: rawF.yaw + Math.PI,
      at: (su, sv) => rawF.at(-su, -sv),
    }
    : rawF;
  const totalH = Math.max(m2u(10), b.top - b.base);
  const podiumH = opts.podiumM !== undefined ? m2u(opts.podiumM) : Math.min(m2u(4.5), totalH * 0.24);
  const colH = opts.colM !== undefined ? m2u(opts.colM) : Math.max(m2u(5.5), totalH * 0.52);
  const entabH = Math.min(m2u(2.1), Math.max(m2u(1.2), colH * 0.16));
  const rise = opts.riseM !== undefined ? m2u(opts.riseM) : Math.min(m2u(5.8), Math.max(m2u(2.0), f.halfV * 0.34));
  const order = opts.order ?? "corinthian";
  const colsFront = opts.colsFront ?? Math.max(4, Math.min(8, Math.round((f.halfV * 2) / m2u(3.8))));
  const colsFlank = opts.colsFlank ?? Math.max(5, Math.min(11, Math.round((f.halfU * 2) / m2u(4.4))));
  const podium = y0 + podiumH;

  retainingPlinth(m, map, outer, y0, look.stone);
  const stairStartU = f.halfU * 0.68;
  prism(m, subRect(f, -f.halfU, stairStartU, -f.halfV, f.halfV), y0, podium, look.stone, look.marble);
  prism(m, subRect(f, -f.halfU * 1.02, stairStartU, -f.halfV * 1.02, f.halfV * 1.02), podium - m2u(0.45), podium, look.marble, look.marble);
  for (const side of [-1, 1] as const) {
    const v0 = side > 0 ? f.halfV * 0.78 : -f.halfV, v1 = side > 0 ? f.halfV : -f.halfV * 0.78;
    prism(m, subRect(f, stairStartU, f.halfU, v0, v1), y0, podium, look.stone, look.marble);
  }
  const steps = 5;
  for (let s = 0; s < steps; s++) {
    const t0 = s / steps, t1 = (s + 1) / steps;
    const u0 = stairStartU + (f.halfU - stairStartU) * t0;
    const u1 = stairStartU + (f.halfU - stairStartU) * t1;
    prism(m, subRect(f, u0, u1, -f.halfV * 0.78, f.halfV * 0.78), y0, y0 + podiumH * (1 - t0 * 0.84), look.marble, look.marble);
  }

  const cellaU0 = -f.halfU * (opts.peripteral ? 0.68 : 0.9), cellaU1 = f.halfU * 0.18;
  const cellaV = f.halfV * (opts.peripteral ? 0.62 : 0.82);
  prism(m, subRect(f, cellaU0, cellaU1, -cellaV, cellaV), podium, podium + colH - m2u(0.2), look.wall, look.marble);
  const [dx, dz] = f.at(cellaU1 + m2u(0.18), 0);
  m.box(dx, podium, dz, m2u(0.45), colH * 0.64, Math.min(cellaV * 0.72, m2u(4.4)), look.shutter, f.yaw);

  const colR = Math.min(m2u(0.68), Math.max(m2u(0.32), (f.halfV * 1.7) / Math.max(4, colsFront * 3.1)));
  const frontU = stairStartU - colR - m2u(0.22);
  const backU = -f.halfU + colR + m2u(0.28);
  const flankV = f.halfV - colR - m2u(0.22);
  ancientColumnRow(m, f.at(frontU, -flankV), f.at(frontU, flankV), colsFront, podium, colH, colR, order, look.marble, look.trim, f.yaw);
  const sideEndU = opts.peripteral ? backU : cellaU1;
  const flankCols = opts.peripteral ? colsFlank : Math.max(2, Math.round((frontU - sideEndU) / m2u(3.6)) + 1);
  for (const side of [-1, 1] as const) {
    ancientColumnRow(m, f.at(frontU, side * flankV), f.at(sideEndU, side * flankV), flankCols, podium, colH, colR, order, look.marble, look.trim, f.yaw);
  }
  if (opts.peripteral) {
    ancientColumnRow(m, f.at(backU, -flankV), f.at(backU, flankV), colsFront, podium, colH, colR, order, look.marble, look.trim, f.yaw);
  }

  const roofRing = subRect(f, -f.halfU * 0.96, stairStartU + m2u(0.25), -f.halfV * 0.96, f.halfV * 0.96);
  const eave = podium + colH;
  prism(m, roofRing, eave, eave + entabH * 0.55, look.marble, look.marble);
  prism(m, subRect(f, -f.halfU * 0.99, stairStartU + m2u(0.45), -f.halfV * 0.99, f.halfV * 0.99), eave + entabH * 0.55, eave + entabH, look.trim, look.marble);
  const top = ancientPedimentRoof(m, roofRing, eave + entabH, rise, {
    roof: opts.roof ?? look.roof,
    rib: opts.roof === look.gold ? look.gold : look.roofRib,
    gable: look.marble,
    tympanum: look.stone,
    gold: look.gold,
    acroteria: !!opts.goldAcroteria,
  });
  if (opts.quadriga) {
    const [qx, qz] = f.at(stairStartU - m2u(0.2), 0);
    m.box(qx, eave + entabH + rise + m2u(0.3), qz, m2u(3.0), m2u(2.8), m2u(4.4), look.gold, f.yaw);
  }
  return { f, y0, top };
}

/** Circular peripteral classical temple (tholos / round temple): stepped podium, column ring, drum cella & conical roof. */
export function ancientTholosTemple(
  m: CitySolids,
  map: CityMap,
  b: MapBuilding,
  look: AncientLook,
  order: AncientOrder = "corinthian",
): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const r = Math.max(m2u(4.5), Math.min(f.halfU, f.halfV));
  const totalH = Math.max(m2u(10), b.top - b.base);
  const podH = Math.min(m2u(2.4), totalH * 0.2), colH = Math.max(m2u(5.2), totalH * 0.5), entH = m2u(1.2), roofH = Math.max(m2u(2.6), totalH * 0.26);
  retainingPlinth(m, map, outer, y0, look.stone);
  lathe(m, f.cx, f.cz, [[r * 1.04, y0], [r * 1.04, y0 + podH * 0.5], [r * 0.98, y0 + podH * 0.5], [r * 0.98, y0 + podH]], 16, look.marble);
  const styleY = y0 + podH;
  lathe(m, f.cx, f.cz, [[r * 0.64, styleY], [r * 0.64, styleY + colH]], 16, look.wall);
  const cols = Math.max(10, Math.min(18, Math.round((TAU * r * 0.88) / m2u(2.8))));
  const colR = Math.min(m2u(0.42), r * 0.085);
  for (let i = 0; i < cols; i++) {
    const a = (i * TAU) / cols;
    ancientColumn(m, f.cx + Math.cos(a) * r * 0.88, styleY, f.cz + Math.sin(a) * r * 0.88, colR, colH, order, look.marble, look.trim, a);
  }
  lathe(m, f.cx, f.cz, [[r * 0.96, styleY + colH], [r * 1.02, styleY + colH + entH]], 16, look.marble);
  const roofBase = styleY + colH + entH;
  lathe(m, f.cx, f.cz, [[r * 1.08, roofBase], [r * 0.52, roofBase + roofH * 0.55], [0, roofBase + roofH]], 16, look.roof);
  lathe(m, f.cx, f.cz, [[m2u(0.28), roofBase + roofH], [m2u(0.45), roofBase + roofH + m2u(0.5)], [0, roofBase + roofH + m2u(1.1)]], 8, look.gold);
  return roofBase + roofH + m2u(1.1);
}

export interface AncientBasilicaOptions {
  podiumM?: number;
  aisleH?: number;
  naveH?: number;
  riseM?: number;
  stories?: 1 | 2;
  order?: AncientOrder;
  roof?: Material;
  naveRoof?: Material;
}

/**
 * Classical basilica: stepped podium, freestanding 3D perimeter colonnade/arcade in front of recessed ambulatory aisles,
 * sloping aisle roofs, and raised marble clerestory nave with arched clerestory windows and pedimented ribbed roof.
 */
export function ancientBasilica(
  m: CitySolids,
  map: CityMap,
  b: MapBuilding,
  look: AncientLook,
  opts: AncientBasilicaOptions = {},
): { f: LandmarkFrame; y0: number; top: number } {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const podH = m2u(opts.podiumM ?? 2.0);
  const aisleH = m2u(opts.aisleH ?? 12.2);
  const naveExtra = m2u(opts.naveH ?? 6.8);
  const rise = m2u(opts.riseM ?? 4.2);
  const stories = opts.stories ?? 2;
  const order = opts.order ?? "tuscan";
  const podium = y0 + podH;
  const aisleTop = podium + aisleH;
  const naveTop = aisleTop + naveExtra;

  retainingPlinth(m, map, outer, y0, look.stone);
  prism(m, outer, y0, y0 + podH * 0.5, look.stone, look.marble);
  prism(m, subRect(f, -f.halfU * 0.985, f.halfU * 0.985, -f.halfV * 0.985, f.halfV * 0.985), y0 + podH * 0.5, podium, look.marble, look.marble);

  const inset = Math.min(m2u(2.2), f.halfV * 0.14);
  const innerRing = subRect(f, -f.halfU + inset, f.halfU - inset, -f.halfV + inset, f.halfV - inset);
  prism(m, innerRing, podium, aisleTop - m2u(0.8), look.dark, look.wall);

  const colRing = subRect(f, -f.halfU + m2u(0.75), f.halfU - m2u(0.75), -f.halfV + m2u(0.75), f.halfV - m2u(0.75));
  const midY = podium + aisleH * 0.5;
  const entabBand = m2u(0.95);
  const floorH = stories === 2 ? aisleH * 0.5 - entabBand : aisleH - entabBand;
  const colR = Math.min(m2u(0.58), Math.max(m2u(0.36), inset * 0.28));

  for (const e of edgesOf(colRing)) {
    const bays = Math.max(4, Math.round(e.length / m2u(6.2)));
    const yaw = Math.atan2(e.u[1], e.u[0]);
    ancientColumnRow(m, e.a, e.b, bays + 1, podium, floorH, colR, order, look.marble, look.trim, yaw);
    for (let i = 0; i < bays; i++) {
      const [mx, mz] = onEdge(e, ((i + 0.5) * e.length) / bays, 0);
      m.box(mx, podium + floorH - m2u(0.5), mz, e.length / bays - colR * 1.4, m2u(0.7), colR * 1.4, look.wall, yaw);
    }
    if (stories === 2) {
      band(m, e, midY - entabBand, entabBand, colR * 2.1, look.marble);
      band(m, e, midY, m2u(0.95), colR * 1.1, look.trim);
      ancientColumnRow(m, e.a, e.b, bays + 1, midY, floorH, colR * 0.86, "ionic", look.marble, look.trim, yaw);
    }
    band(m, e, aisleTop - entabBand, entabBand, colR * 2.3, look.marble);
  }

  const naveHalfU = f.halfU * 0.78, naveHalfV = f.halfV * 0.44;
  const naveRing = subRect(f, -naveHalfU, naveHalfU, -naveHalfV, naveHalfV);
  const eaveRing = subRect(f, -f.halfU * 1.01, f.halfU * 1.01, -f.halfV * 1.01, f.halfV * 1.01);
  const aisleRoofTop = aisleTop + m2u(1.4);
  const aisleRoofColor = opts.roof ?? look.roof;
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    const o0 = eaveRing[i]!, o1 = eaveRing[j]!, n1 = naveRing[j]!, n0 = naveRing[i]!;
    const dx = o1[0] - o0[0], dz = o1[1] - o0[1], len = Math.hypot(dx, dz) || 1;
    m.face(
      [[o0[0], aisleTop, o0[1]], [o1[0], aisleTop, o1[1]], [n1[0], aisleRoofTop, n1[1]], [n0[0], aisleRoofTop, n0[1]]],
      aisleRoofColor,
      0.86 + 0.1 * facing([dz / len, -dx / len]),
    );
  }

  walls(m, naveRing, aisleRoofTop - m2u(0.2), naveTop, look.marble);
  for (const e of edgesOf(naveRing)) {
    band(m, e, naveTop - m2u(0.85), m2u(0.85), 0.16, look.marble);
    const bays = Math.max(3, Math.round(e.length / m2u(6.4)));
    for (let i = 0; i < bays; i++) {
      pilaster(m, e, (i * e.length) / bays, aisleRoofTop, naveTop - aisleRoofTop, m2u(0.85), 0.12, look.trim);
      opening(m, e, {
        at: ((i + 0.5) * e.length) / bays,
        y: aisleRoofTop + m2u(1.2),
        width: Math.min(m2u(2.6), (e.length / bays) * 0.48),
        height: Math.max(m2u(2.2), naveTop - aisleRoofTop - m2u(2.6)),
        head: "round",
        glass: look.lamp && i % 2 === 0 ? illuminated(look.dark, false) : look.dark,
        frame: look.trim,
        arcSteps: 4,
      });
    }
  }
  const top = ancientPedimentRoof(m, naveRing, naveTop, rise, {
    roof: opts.naveRoof ?? look.roof,
    rib: (opts.naveRoof ?? look.roof) === look.gold ? look.gold : look.roofRib,
    gable: look.marble,
    tympanum: look.stone,
    gold: look.gold,
    acroteria: (opts.naveRoof ?? look.roof) === look.gold,
  });
  return { f, y0, top };
}

/** Classical vaulted/domed brick-and-marble bath or assembly hall (for imperial thermae and domed civic halls). */
export function ancientDomedHall(
  m: CitySolids,
  map: CityMap,
  b: MapBuilding,
  look: AncientLook,
): number {
  const outer = b.rings[0] ?? [], f = landmarkFrame(outer), y0 = landmarkBaseY(map, b);
  const totalH = Math.max(m2u(16), b.top - b.base);
  const baseH = y0 + totalH * 0.56, frigH = y0 + totalH * 0.88;
  retainingPlinth(m, map, outer, y0, look.brick);
  prism(m, outer, y0, baseH, look.brick, look.roof);
  for (const e of edgesOf(outer)) {
    band(m, e, y0 + (baseH - y0) * 0.46, m2u(0.7), 0.12, look.marble);
    band(m, e, baseH - m2u(0.85), m2u(0.85), 0.16, look.marble);
    const bays = Math.max(3, Math.round(e.length / m2u(10.5)));
    for (let i = 0; i < bays; i++) {
      opening(m, e, {
        at: ((i + 0.5) * e.length) / bays,
        y: y0 + (baseH - y0) * 0.54,
        width: Math.min(m2u(4.8), (e.length / bays) * 0.48),
        height: (baseH - y0) * 0.34,
        head: "round",
        glass: look.dark,
        frame: look.marble,
        mullions: 2,
        arcSteps: 4,
      });
    }
  }
  const hallRing = subRect(f, -f.halfU * 0.44, f.halfU * 0.44, -f.halfV * 0.24, f.halfV * 0.24);
  walls(m, hallRing, baseH, frigH, look.marble);
  const roofTop = ancientPedimentRoof(m, hallRing, frigH, m2u(3.2), {
    roof: look.roof, rib: look.roofRib, gable: look.marble, tympanum: look.stone,
  });
  const [dx, dz] = f.at(0, f.halfV * 0.52);
  const dr = Math.min(f.halfU * 0.24, f.halfV * 0.32, m2u(18));
  const domeTop = baseH + dr * 1.15;
  lathe(m, dx, dz, [
    [dr, baseH], [dr, baseH + dr * 0.35], [dr * 0.86, baseH + dr * 0.72], [dr * 0.52, baseH + dr * 0.98], [dr * 0.16, domeTop],
  ], 16, look.brick);
  lathe(m, dx, dz, [[dr * 0.16, domeTop], [0, domeTop]], 12, look.dark);
  return Math.max(roofTop, domeTop);
}
