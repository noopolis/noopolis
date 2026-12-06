// Three cultural landmarks of Berlin: Berliner Dom (Julius Raschdorff, 1905), Altes Museum (Karl Friedrich Schinkel,
// 1830) and Konzerthaus Berlin (Schinkel, 1821).
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { earClip, keyhole, orientedBox, ringArea } from "../../../shared/layout/footprint-geometry.ts";
import {
  band, centreOf, colonnade, edgesOf, lathe, onEdge, opening, pilaster, polygon, prism, ridgeRoof, walls, type Edge,
} from "./amsterdam-landmark-kit.ts";
import { drawMass, type MassStyle } from "./amsterdam-landmark-mass.ts";
import { metres, pediment, piecesOf, stairSteps } from "./berlin-landmark-civic.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { BERLIN_PALETTE as P } from "./skin-berlin-landmarks.ts";
import type { Point2, Point3 } from "./street-path-types.ts";

export const BERLINER_DOM_TOP = metres(98);
export const ALTES_MUSEUM_TOP = metres(23.5);
export const KONZERTHAUS_RIDGE = metres(32);

function ionicColumn(m: CitySolids, x: number, z: number, y0: number, y1: number, r: number, color: Material): void {
  const capH = r * .95, shaftTop = y1 - capH;
  m.box(x, y0, z, r * 2.4, r * .45, r * 2.4, P.plinth);
  lathe(m, x, z, [[r * .95, y0 + r * .45], [r * .88, (y0 + shaftTop) * .55], [r * .78, shaftTop], [r * 1.12, y1]], 10, color);
  m.box(x, shaftTop + capH * .5, z, r * 2.3, capH * .45, r * 1.6, color);
}

/** Berliner Dom: Silesian sandstone Neo-Baroque facade, Lustgarten portico, 98m dome and four 65m corner towers. */
export function drawBerlinerDom(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const parts = piecesOf(map, b), outer = b.rings[0] ?? [], mainCornice = metres(28);
  const lower = parts.filter((p) => p.base < metres(26) && p.top <= metres(34));
  const style: MassStyle = {
    roof: (p) => p.roof === "gabled" ? { kind: "ridge", rise: metres(4) } : { kind: "flat", rise: 0 },
    wall: () => P.sandstoneWarm,
    roofColor: () => P.copperDark,
    dress(mm, e, from, to, piece) {
      if (to - from < metres(4)) return;
      band(mm, e, from, metres(2.8), .14, P.plinth);
      band(mm, e, to - .25, .25, .22, P.sandstonePale);
      const bays = Math.max(1, Math.round(e.length / metres(5.5))), step = e.length / bays;
      for (let i = 0; i <= bays; i++) pilaster(mm, e, i * step, from, to - from - .25, .32, .12, P.sandstonePale);
      for (let i = 0; i < bays; i++) {
        opening(mm, e, { at: (i + .5) * step, y: from + metres(4), width: Math.min(step * .5, metres(2.4)), height: Math.max(1, to - from - metres(6.5)),
          head: "round", glass: illuminated(P.glass, (i + piece.index) % 4 === 0), frame: P.sandstonePale, mullions: 1, transoms: 1 });
      }
    },
  };
  if (lower.length) drawMass(m, lower, style);
  else {
    walls(m, outer, 0, mainCornice, P.sandstoneWarm);
    for (const tri of earClip(keyhole(b.rings))) m.face(tri.map(([x, z]): Point3 => [x, mainCornice, z]), P.copperDark, .9);
  }

  // Grand west portico facing Lustgarten.
  const west = edgesOf(outer, 1).sort((p, q) => p.n[0] - q.n[0])[0];
  if (west) {
    const mid = west.length / 2, pw = Math.min(west.length * .36, metres(24)), depth = metres(4.5), base = metres(2.8);
    stairSteps(m, west, mid - pw * .42, mid + pw * .42, 0, base, depth, P.plinth);
    for (let k = 0; k < 4; k++) {
      const [cx, cz] = onEdge(west, mid + (k - 1.5) * (pw * .72 / 3), depth * .72);
      ionicColumn(m, cx, cz, base, mainCornice - metres(1.5), metres(.78), P.sandstonePale);
    }
    pediment(m, west, mainCornice - metres(1.5), metres(5.5), P.sandstoneWarm, P.sandstonePale, P.plinth);
    band(m, west, base + .4, .2, depth * .6, illuminated(P.lampWarm, true), mid - pw * .4, mid + pw * .4);
  }

  // Colossal octagonal main dome rising to 98m with gilded lantern and cross.
  const domePart = parts.find((p) => p.roof === "dome" && ringArea(p.rings[0] ?? []) > 100);
  const [dx, dz] = domePart ? centreOf(domePart.rings[0] ?? []) : b.centre;
  const drumBase = mainCornice, drumTop = metres(55), domeTop = metres(80), lanternTop = metres(93);
  const dr = metres(16.2), oct = polygon(dx, dz, dr, 8, Math.PI / 8);
  walls(m, oct, drumBase, drumTop, P.sandstoneWarm);
  for (const e of edgesOf(oct)) {
    band(m, e, drumTop - .28, .28, .24, P.sandstonePale);
    opening(m, e, { at: e.length / 2, y: drumBase + metres(4.5), width: e.length * .46, height: metres(14), head: "round",
      glass: illuminated(P.glass, true), frame: P.sandstonePale, mullions: 2, transoms: 2 });
  }
  colonnade(m, dx, dz, dr * 1.05, 16, drumBase + metres(2), drumTop - drumBase - metres(2.5), .24, P.sandstonePale, Math.PI / 8 - .08);
  lathe(m, dx, dz, [
    [dr * 1.04, drumTop], [dr * 1.01, drumTop + metres(7)], [dr * .84, drumTop + metres(15)],
    [dr * .54, drumTop + metres(21)], [dr * .24, domeTop],
  ], 8, P.copper, Math.PI / 8);
  for (const [rx, rz] of polygon(dx, dz, dr * .98, 8, Math.PI / 8)) m.box(rx, drumTop, rz, .24, metres(18), .24, P.copperDark);
  colonnade(m, dx, dz, dr * .22, 8, domeTop, lanternTop - domeTop - metres(4), .14, P.gold, Math.PI / 8);
  lathe(m, dx, dz, [[dr * .24, lanternTop - metres(4)], [dr * .18, lanternTop - metres(1.5)], [0, lanternTop]], 8, P.copper, Math.PI / 8);
  lathe(m, dx, dz, [[0, lanternTop - .2], [.35, lanternTop + .3], [0, lanternTop + .8]], 8, P.gold);
  m.box(dx, lanternTop + .7, dz, .14, BERLINER_DOM_TOP - lanternTop - .7, .14, P.gold);
  m.box(dx, BERLINER_DOM_TOP - metres(2.1), dz, metres(2.6), .16, .16, P.gold);

  // Four symmetrical corner cupola towers at 65m.
  const westTowers = parts.filter((p) => p.base > metres(25) && p.top > metres(40) && ringArea(p.rings[0] ?? []) < 50);
  const eastTowers = parts.filter((p) => p.base > metres(25) && p.top >= metres(32) && p.top <= metres(35) && ringArea(p.rings[0] ?? []) > 10 && ringArea(p.rings[0] ?? []) < 20);
  const towerCentres = [...westTowers, ...eastTowers].map((p) => centreOf(p.rings[0] ?? []));
  for (const [tx, tz] of towerCentres) {
    const tr = metres(4.5), shaftTop = metres(50), cupolaTop = metres(61.5), finialTop = metres(65);
    const tOct = polygon(tx, tz, tr, 8, Math.PI / 8);
    prism(m, tOct, mainCornice, shaftTop, P.sandstoneWarm, P.copperDark);
    for (const e of edgesOf(tOct)) {
      band(m, e, shaftTop - .2, .2, .16, P.sandstonePale);
      opening(m, e, { at: e.length / 2, y: mainCornice + metres(4), width: e.length * .44, height: metres(10), head: "round", glass: P.glass, frame: P.sandstonePale });
    }
    lathe(m, tx, tz, [[tr * 1.04, shaftTop], [tr * .92, shaftTop + metres(4.5)], [tr * .5, shaftTop + metres(8.5)], [tr * .22, cupolaTop]], 8, P.copper, Math.PI / 8);
    lathe(m, tx, tz, [[tr * .22, cupolaTop], [tr * .18, cupolaTop + metres(1.8)], [0, finialTop]], 8, P.gold, Math.PI / 8);
  }
  return BERLINER_DOM_TOP;
}

/** Altes Museum: raised podium and central staircase, 18-column Ionic stoa facing Lustgarten, central attic at 23m. */
export function drawAltesMuseum(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const outer = b.rings[0] ?? [], plinth = metres(3.6), cornice = metres(18.6), atticTop = metres(23);
  const { u, v } = orientedBox(outer), southDir: Point2 = v[1] > 0 ? v : [-v[0], -v[1]];
  walls(m, outer, 0, plinth, P.plinth);
  walls(m, outer, plinth, cornice, P.sandstonePale);
  for (const hole of b.rings.slice(1)) walls(m, hole, 0, cornice, P.sandstone);
  for (const tri of earClip(keyhole(b.rings))) m.face(tri.map(([x, z]): Point3 => [x, cornice, z]), P.zinc, .92);

  // Lustgarten front edge: unbroken 18-column Ionic stoa and central monumental staircase.
  const front = edgesOf(outer, 1).sort((p, q) => (q.n[0] * southDir[0] + q.n[1] * southDir[1]) - (p.n[0] * southDir[0] + p.n[1] * southDir[1]))[0];
  for (const e of edgesOf(outer, .8)) {
    band(m, e, plinth, .22, .14, P.sandstone);
    band(m, e, cornice - .28, .28, .26, P.sandstonePale);
    if (e === front) continue;
    const bays = Math.max(2, Math.round(e.length / metres(4.4))), step = e.length / bays;
    for (let i = 0; i <= bays; i++) pilaster(m, e, i * step, plinth, cornice - plinth - .25, .24, .06, P.sandstone);
    for (let i = 0; i < bays; i++) {
      for (const [sill, h] of [[metres(5.2), metres(4.2)], [metres(11.6), metres(4.2)]] as const) {
        opening(m, e, { at: (i + .5) * step, y: sill, width: Math.min(step * .44, metres(1.8)), height: h, head: "square",
          glass: illuminated(P.glass, (i + Math.round(sill)) % 4 === 0), frame: P.sandstone, mullions: 1, transoms: 1 });
      }
    }
  }
  if (front) {
    const mid = front.length / 2, stairW = Math.min(front.length * .32, metres(24)), stoaDepth = metres(3.6), yaw = Math.atan2(front.u[1], front.u[0]);
    stairSteps(m, front, mid - stairW / 2, mid + stairW / 2, 0, plinth, metres(5.5), P.plinth);
    const [sx, sz] = onEdge(front, mid, stoaDepth / 2);
    m.box(sx, 0, sz, front.length, plinth, stoaDepth, P.plinth, yaw);
    m.box(sx, cornice - metres(2.4), sz, front.length, metres(2.4), stoaDepth + .2, P.sandstonePale, yaw);
    band(m, front, plinth + .3, .2, stoaDepth * .4, illuminated(P.lampWarm, true));
    for (let k = 0; k < 18; k++) {
      const at = metres(2.2) + k * (front.length - metres(4.4)) / 17;
      const [cx, cz] = onEdge(front, at, stoaDepth * .78);
      ionicColumn(m, cx, cz, plinth, cornice - metres(2.4), metres(.58), P.sandstonePale);
    }
  }

  // Central square attic concealing the Pantheon rotunda dome, with corner acroteria.
  const rotunda = piecesOf(map, b).find((p) => p.roof === "pyramidal") ?? b;
  const [rx, rz] = centreOf(rotunda.rings[0] ?? []);
  const attic = polygon(rx, rz, metres(15.5), 4, Math.atan2(u[1], u[0]) + Math.PI / 4);
  prism(m, attic, cornice, atticTop, P.sandstonePale, P.zinc);
  for (const e of edgesOf(attic)) band(m, e, atticTop - .22, .22, .18, P.sandstone);
  for (const [ax, az] of attic) lathe(m, ax, az, [[.2, atticTop], [.24, atticTop + .35], [0, ALTES_MUSEUM_TOP]], 6, P.gold);
  return ALTES_MUSEUM_TOP;
}

/** Konzerthaus Berlin: Schinkel pale sandstone facade on Gendarmenmarkt, 6-column Ionic portico and 32m ridge. */
export function drawKonzerthaus(m: CitySolids, map: CityMap, b: MapBuilding): number {
  const parts = piecesOf(map, b), plinth = metres(3.8), wingEave = metres(19.5), hallEave = metres(25);
  const wings = parts.filter((p) => ringArea(p.rings[0] ?? []) < 200 && ringArea(p.rings[0] ?? []) > 25);
  const hall = parts.find((p) => ringArea(p.rings[0] ?? []) >= 200) ?? b;

  const dressClassical = (e: Edge, from: number, to: number, seed: number): void => {
    band(m, e, plinth, .22, .12, P.sandstone);
    band(m, e, to - .24, .24, .22, P.sandstonePale);
    const bays = Math.max(2, Math.round(e.length / metres(4.2))), step = e.length / bays;
    for (let i = 0; i <= bays; i++) pilaster(m, e, i * step, plinth, to - plinth - .25, .22, .07, P.sandstone);
    for (let i = 0; i < bays; i++) {
      for (const [sill, h] of [[metres(5.2), metres(4.4)], [metres(12.2), metres(4.4)]] as const) {
        if (sill < from + .5 || sill + h > to - .5) continue;
        opening(m, e, { at: (i + .5) * step, y: sill, width: Math.min(step * .46, metres(1.7)), height: h, head: "square",
          glass: illuminated(P.glass, (i + seed) % 3 === 0), frame: P.sandstone, mullions: 1, transoms: 1 });
      }
    }
  };

  for (const wing of wings) {
    const ring = wing.rings[0] ?? [];
    walls(m, ring, 0, plinth, P.plinth);
    walls(m, ring, plinth, wingEave, P.sandstonePale);
    for (const e of edgesOf(ring, .6)) dressClassical(e, 0, wingEave, wing.index);
    ridgeRoof(m, ring, wingEave, metres(4.2), P.zinc, P.sandstonePale, P.sandstone);
  }
  const hallRing = hall.rings[0] ?? [];
  walls(m, hallRing, 0, plinth, P.plinth);
  walls(m, hallRing, plinth, hallEave, P.sandstonePale);
  for (const e of edgesOf(hallRing, .6)) dressClassical(e, 0, hallEave, hall.index);
  ridgeRoof(m, hallRing, hallEave, KONZERTHAUS_RIDGE - hallEave, P.zinc, P.sandstonePale, P.gold);

  // Raised portico stairs and 6-column Ionic portico facing Gendarmenmarkt (east).
  const east = edgesOf(hallRing, 1).sort((p, q) => q.n[0] - p.n[0])[0];
  if (east) {
    const mid = east.length / 2, pw = Math.min(east.length * .62, metres(20)), depth = metres(5), yaw = Math.atan2(east.u[1], east.u[0]);
    stairSteps(m, east, mid - pw * .48, mid + pw * .48, 0, plinth, depth + metres(2), P.plinth);
    const [px, pz] = onEdge(east, mid, depth * .45);
    m.box(px, 0, pz, pw, plinth, depth, P.plinth, yaw);
    m.box(px, wingEave - metres(2), pz, pw, metres(2), depth, P.sandstonePale, yaw);
    for (let k = 0; k < 6; k++) {
      const [cx, cz] = onEdge(east, mid + (k - 2.5) * (pw * .84 / 5), depth * .82);
      ionicColumn(m, cx, cz, plinth, wingEave - metres(2), metres(.54), P.sandstonePale);
    }
    pediment(m, east, wingEave, metres(4.8), P.sandstonePale, P.sandstone, P.plinth);
    const [gx, gz] = onEdge(east, mid, depth * .2);
    lathe(m, gx, gz, [[.22, wingEave + metres(4.8)], [.18, wingEave + metres(5.6)], [0, wingEave + metres(6.4)]], 6, P.gold);
    band(m, east, plinth + .3, .2, depth * .5, illuminated(P.lampWarm, true), mid - pw * .42, mid + pw * .42);
  }
  return KONZERTHAUS_RIDGE + .4;
}
