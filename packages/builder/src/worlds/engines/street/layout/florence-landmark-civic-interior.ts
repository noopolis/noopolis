// Interiors for Florence's civic and Medici landmarks: Palazzo Vecchio (Cortile, Salone dei Cinquecento,
// Sala delle Carte), Uffizi (Loggiato, Prints Cabinet, Gallery & Tribuna), Palazzo Pitti (Androne, Palatine
// Gallery, GAM), Ponte Vecchio (goldsmith botteghe & Cellini bust), and Firenze SMN (Biglietteria, Galleria
// di Testa, platform heads, tracks, and green buffer stops). Every fixture checks inFootprint.
import { citySolids, illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { inFootprint, pointInRing } from "../../../shared/layout/footprint-geometry.ts";
import { toPlan, type FloorFixtures, type PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { lathe } from "./amsterdam-landmark-kit.ts";
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { boxOf } from "./city-map-data.ts";
import {
  PALAZZO_PITTI_LOOK, PALAZZO_VECCHIO_LOOK, PONTE_VECCHIO_LOOK, SMN_STATION_LOOK, UFFIZI_LOOK,
} from "./skin-florence-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

const FLOOR = .136;
type Rings = readonly (readonly Point2[])[];

const fits = (rings: Rings, x: number, z: number, r = .3): boolean =>
  [[0, 0], [-r, -r], [r, -r], [r, r], [-r, r]].every(([dx = 0, dz = 0]) => inFootprint([x + dx, z + dz], rings));

function fitsBox(rings: Rings, x: number, z: number, w: number, d: number, yaw = 0): boolean {
  const c = Math.cos(yaw), s = Math.sin(yaw), hw = w / 2 + .04, hd = d / 2 + .04;
  return [[0, 0], [-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].every(([lx = 0, lz = 0]) =>
    inFootprint([x + c * lx - s * lz, z + s * lx + c * lz], rings));
}

function putBox(m: CitySolids, rings: Rings, x: number, y: number, z: number, w: number, h: number, d: number, color: Material, yaw = 0): void {
  if (fitsBox(rings, x, z, w, d, yaw)) m.box(x, y, z, w, h, d, color, yaw);
}

function putLathe(m: CitySolids, rings: Rings, x: number, z: number, profile: readonly (readonly [number, number])[], sides: number, color: Material): void {
  const maxR = Math.max(...profile.map(([r]) => r));
  if (fits(rings, x, z, maxR + .04)) lathe(m, x, z, profile, sides, color);
}

function paveHall(m: CitySolids, frame: PlaceFrame, step: number, slabs: readonly Material[]): void {
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  for (let x = x0; x < x1 - .2; x += step) for (let z = z0 + .08, k = 0; z < z1 - .2; z += step, k++) {
    const w = Math.min(step - .04, x1 - x), d = Math.min(step - .04, z1 - .08 - z), cx = x + w / 2, cz = z + d / 2;
    if (w > .2 && d > .2 && fitsBox(frame.rings, cx, cz, w, d)) {
      m.face([[x, FLOOR, z], [x + w, FLOOR, z], [x + w, FLOOR, z + d], [x, FLOOR, z + d]], slabs[(k + Math.round(Math.abs(x))) % slabs.length]!);
    }
  }
}

function openSpot(frame: PlaceFrame): Point2 {
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun, midZ = (z0 + z1) / 2, midX = (x0 + x1) / 2;
  let best: Point2 = [midX, midZ], score = -1;
  for (let x = x0 + 1; x <= x1 - 1; x += 1.4) for (let z = z0 + .8; z <= z1 - .8; z += 1.2) {
    if (!inFootprint([x, z], frame.rings)) continue;
    let r = 0;
    for (let rad = .6; rad <= 4; rad += .6) if (fits(frame.rings, x, z, rad)) r = rad; else break;
    if (r > score) { score = r; best = [x, z]; }
  }
  return best;
}

function colonnadeRun(m: CitySolids, frame: PlaceFrame, step: number, size: number, h: number, color: Material): void {
  const [z0, z1] = frame.layout.hall, [x0, x1] = frame.layout.hallRun;
  for (let x = x0 + .8; x < x1 - .6; x += step) for (const z of [z0 + .22, z1 - .22]) {
    putBox(m, frame.rings, x, FLOOR, z, size, h, size, color);
  }
}

function fountain(m: CitySolids, rings: Rings, x: number, z: number, basin: Material, figure: Material, water: Material): void {
  if (!fits(rings, x, z, 1.05)) return;
  lathe(m, x, z, [[.95, FLOOR], [.95, FLOOR + .35], [.8, FLOOR + .38]], 8, basin);
  m.oval(x, FLOOR + .33, z, .78, .78, water, 8);
  lathe(m, x, z, [[.22, FLOOR + .3], [.18, FLOOR + .85], [.42, FLOOR + .95], [.1, FLOOR + 1.4], [0, FLOOR + 1.55]], 8, figure);
}

/** Palazzo Vecchio: Ground Cortile & Verrocchio fountain, Floor 1 Salone dei Cinquecento, Floor 2 Sala delle Carte. */
export function palazzoVecchioFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = PALAZZO_VECCHIO_LOOK, [z0, z1] = frame.layout.hall, midZ = (z0 + z1) / 2, [x0, x1] = frame.layout.hallRun;
  const east = Math.cos(frame.yaw) >= 0 ? 1 : -1, farX = east > 0 ? x1 - 1.2 : x0 + 1.2;

  const g = citySolids();
  paveHall(g, frame, 1.3, [L.slabs[1]!, L.slabs[2]!]);
  colonnadeRun(g, frame, 2.1, .34, 2.4, L.trim);
  const [fx, fz] = openSpot(frame);
  fountain(g, frame.rings, fx, fz, L.marble, L.gold, "#3d626e");

  const f1 = citySolids();
  paveHall(f1, frame, 1.1, [L.slabs[0]!, L.slabs[0]!]);
  putBox(f1, frame.rings, farX, FLOOR, midZ, 1.6, .28, Math.min(2.6, (z1 - z0) * .6), L.marble);
  putBox(f1, frame.rings, farX + east * .2, FLOOR + .28, midZ, .55, .7, .55, L.gold);
  for (let x = x0 + 1.4; x < x1 - 1.4; x += 2.2) for (const z of [z0 + .28, z1 - .28]) {
    putBox(f1, frame.rings, x, FLOOR, z, .48, .55, .42, L.trim);
    putLathe(f1, frame.rings, x, z, [[.18, FLOOR + .55], [.14, FLOOR + 1.35], [.08, FLOOR + 1.55]], 6, L.marble);
    putBox(f1, frame.rings, x, FLOOR + 2.6, midZ, .24, .18, Math.max(.8, z1 - z0 - .4), L.timber);
  }

  const f2 = citySolids();
  paveHall(f2, frame, 1.2, [L.slabs[0]!, L.slabs[2]!]);
  for (let x = x0 + 1; x < x1 - 1; x += 1.6) for (const z of [z0 + .24, z1 - .24]) {
    putBox(f2, frame.rings, x, FLOOR, z, 1.1, 1.55, .36, L.timber);
    putBox(f2, frame.rings, x, FLOOR + .45, z + (z < midZ ? .19 : -.19), .85, .8, .03, "#4d788a");
  }
  const tableW = Math.min(4.8, Math.max(1.8, (x1 - x0) * .4));
  putBox(f2, frame.rings, (x0 + x1) / 2, FLOOR, midZ, tableW, .52, 1.1, L.timber);

  return [
    { faces: g.faces, labels: [{ name: "Cortile di Michelozzo", at: [(x0 + x1) / 2, .7, midZ] }, { name: "Verrocchio fountain", at: [fx, 1.7, fz] }] },
    { faces: f1.faces, labels: [{ name: "Salone dei Cinquecento", at: [(x0 + x1) / 2, .7, midZ] }, { name: "Grand dais", at: [farX, 1.2, midZ] }] },
    { faces: f2.faces, labels: [{ name: "Sala delle Carte", at: [(x0 + x1) / 2, .8, midZ] }] },
  ];
}

/** Galleria degli Uffizi: Ground Loggiato piers, Floor 1 Prints Cabinet, Floor 2 Gallery pedestals, benches & Tribuna. */
export function uffiziFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = UFFIZI_LOOK, [z0, z1] = frame.layout.hall, midZ = (z0 + z1) / 2, [x0, x1] = frame.layout.hallRun;

  const g = citySolids();
  paveHall(g, frame, 1.4, [L.slabs[0]!, L.slabs[2]!]);
  colonnadeRun(g, frame, 2.2, .38, 2.5, L.trim);

  const f1 = citySolids();
  paveHall(f1, frame, 1.2, [L.slabs[1]!, L.slabs[1]!]);
  for (let x = x0 + 1.2; x < x1 - 1.2; x += 2.2) {
    putBox(f1, frame.rings, x, FLOOR, midZ, 1.3, .55, .9, L.timber);
    for (const z of [z0 + .28, z1 - .28]) putBox(f1, frame.rings, x, FLOOR, z, 1.1, 1.35, .42, L.timber);
  }

  const f2 = citySolids();
  paveHall(f2, frame, 1.3, [L.slabs[1]!, L.slabs[2]!]);
  for (let x = x0 + 1.4; x < x1 - 1.4; x += 2.8) {
    for (const z of [z0 + .28, z1 - .28]) {
      putBox(f2, frame.rings, x, FLOOR, z, .42, .65, .42, L.marble);
      putLathe(f2, frame.rings, x, z, [[.14, FLOOR + .65], [.16, FLOOR + 1.1], [0, FLOOR + 1.25]], 6, L.marble);
    }
    putBox(f2, frame.rings, x + 1.2, FLOOR, midZ, 1.2, .34, .46, L.door);
  }
  const [tx, tz] = openSpot(frame);
  if (fits(frame.rings, tx, tz, 1.3)) {
    lathe(f2, tx, tz, [[1.2, FLOOR], [1.2, FLOOR + .18]], 8, L.pinkMarble);
    lathe(f2, tx, tz, [[.55, FLOOR + .18], [.55, FLOOR + .75]], 8, L.gold);
  }

  return [
    { faces: g.faces, labels: [{ name: "Loggiato", at: [(x0 + x1) / 2, .7, midZ] }] },
    { faces: f1.faces, labels: [{ name: "Prints and Drawings Cabinet", at: [(x0 + x1) / 2, .7, midZ] }] },
    { faces: f2.faces, labels: [{ name: "Uffizi Gallery", at: [(x0 + x1) / 2, .7, midZ] }, { name: "Tribuna", at: [tx, 1.1, tz] }] },
  ];
}

/** Palazzo Pitti: Ground Androne & Ammannati fountain, Floor 1 Palatine tables & gilt pedestals, Floor 2 GAM benches. */
export function pittiFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = PALAZZO_PITTI_LOOK, [z0, z1] = frame.layout.hall, midZ = (z0 + z1) / 2, [x0, x1] = frame.layout.hallRun;

  const g = citySolids();
  paveHall(g, frame, 1.4, [L.slabs[0]!, L.slabs[2]!]);
  colonnadeRun(g, frame, 2.4, .44, 2.6, L.stoneDark);
  const [fx, fz] = openSpot(frame);
  fountain(g, frame.rings, fx, fz, L.marble, L.trim, "#3d626e");

  const f1 = citySolids();
  paveHall(f1, frame, 1.2, [L.slabs[1]!, L.slabs[2]!]);
  for (let x = x0 + 1.5; x < x1 - 1.5; x += 2.6) {
    putBox(f1, frame.rings, x, FLOOR, midZ, 1.3, .52, .85, L.gold);
    putBox(f1, frame.rings, x, FLOOR + .52, midZ, 1.36, .08, .9, L.marble);
    for (const z of [z0 + .28, z1 - .28]) {
      putBox(f1, frame.rings, x, FLOOR, z, .4, .7, .4, L.gold);
      putLathe(f1, frame.rings, x, z, [[.14, FLOOR + .7], [.14, FLOOR + 1.1], [0, FLOOR + 1.25]], 6, L.marble);
    }
  }

  const f2 = citySolids();
  paveHall(f2, frame, 1.2, [L.slabs[1]!, L.slabs[1]!]);
  for (let x = x0 + 1.6; x < x1 - 1.6; x += 2.6) {
    putBox(f2, frame.rings, x, FLOOR, midZ, 1.4, .34, .48, L.door);
    putBox(f2, frame.rings, x + 1.2, FLOOR, midZ, .45, .6, .45, L.marble);
  }

  return [
    { faces: g.faces, labels: [{ name: "Androne", at: [(x0 + x1) / 2, .7, midZ] }, { name: "Ammannati courtyard fountain", at: [fx, 1.7, fz] }] },
    { faces: f1.faces, labels: [{ name: "Palatine Gallery", at: [(x0 + x1) / 2, .8, midZ] }] },
    { faces: f2.faces, labels: [{ name: "Gallery of Modern Art", at: [(x0 + x1) / 2, .7, midZ] }] },
  ];
}

/** Ponte Vecchio: central open roadway flanked by goldsmith counters and central Cellini bust pedestal. */
export function ponteVecchioFixtures(frame: PlaceFrame): FloorFixtures[] {
  const L = PONTE_VECCHIO_LOOK, [z0, z1] = frame.layout.hall, midZ = (z0 + z1) / 2, [x0, x1] = frame.layout.hallRun;
  const m = citySolids(), midX = (x0 + x1) / 2;

  paveHall(m, frame, 1.1, [L.slabs[0]!, L.slabs[1]!]);
  for (let x = x0 + .9; x < x1 - .9; x += 1.8) {
    if (Math.abs(x - midX) < 1.8) continue;
    for (const z of [z0 + .34, z1 - .34]) {
      putBox(m, frame.rings, x, FLOOR, z, 1.35, .58, .48, L.timber);
      putBox(m, frame.rings, x, FLOOR + .58, z, 1.2, .06, .38, illuminated(L.gold, true));
    }
  }
  putBox(m, frame.rings, midX, FLOOR, midZ, .6, .85, .6, L.marble);
  putLathe(m, frame.rings, midX, midZ, [[.18, FLOOR + .85], [.2, FLOOR + 1.25], [0, FLOOR + 1.4]], 8, L.gold);

  return [{
    faces: m.faces,
    labels: [
      { name: "Bridge roadway", at: [x0 + (x1 - x0) * .25, .6, midZ] },
      { name: "Cellini bust", at: [midX, 1.6, midZ] },
      { name: "Goldsmith botteghe", at: [x0 + (x1 - x0) * .75, .8, z0 + .4] },
    ],
  }];
}

/** Firenze SMN: Salone Biglietteria travertine counters, Galleria di Testa board & benches, platforms, tracks & buffer stops. */
export function smnStationFixtures(map: CityMap, b: MapBuilding, frame: PlaceFrame): FloorFixtures[] {
  const L = SMN_STATION_LOOK, [z0, z1] = frame.layout.hall, midZ = (z0 + z1) / 2, [x0, x1] = frame.layout.hallRun;
  const m = citySolids(), slab = .1 * frame.layout.scale, top = slab + .34;
  const local = ([x, z]: Point2): Point2 => { const [px, , pz] = toPlan(frame, [x, 0, z]); return [px - frame.x, pz - frame.z]; };

  paveHall(m, frame, 1.4, [L.marble, L.pinkMarble]);
  // Salone Biglietteria travertine ticket counters and Galleria di Testa departure board & waiting benches.
  const ticketX = x0 + (x1 - x0) * .25, boardX = x0 + (x1 - x0) * .72;
  for (let k = -2; k <= 2; k++) {
    putBox(m, frame.rings, ticketX + k * 1.6, FLOOR, midZ, 1.15, .65, .58, L.marble);
    putBox(m, frame.rings, ticketX + k * 1.6, FLOOR + .65, midZ, 1.2, .08, .62, L.gold);
  }
  putBox(m, frame.rings, boardX, FLOOR, z0 + .28, 3.4, 1.6, .2, L.trim);
  putBox(m, frame.rings, boardX, FLOOR + .45, z0 + .39, 3, .9, .05, illuminated(L.lamp, true));
  for (let x = ticketX + 3.5; x < x1 - 1.5; x += 2.2) {
    putBox(m, frame.rings, x, FLOOR, midZ, 1.4, .32, .45, L.timber);
  }

  // Platform islands clipped strictly inside frame.rings so nothing protrudes outside station walls.
  const [fl, fr, fn, ff] = boxOf(frame.rings[0] ?? []);
  for (const cover of map.cover) {
    if (cover.kind !== "platform") continue;
    const island = (cover.rings[0] ?? []).map(local), [il, ir, inf, ifa] = boxOf(island);
    if (ir < fl || il > fr || ifa < fn || inf > ff) continue;
    for (let x = Math.max(fl, il) + .35; x < Math.min(fr, ir); x += .7) {
      for (let z = Math.max(fn, inf) + .35; z < Math.min(ff, ifa); z += .7) {
        if (pointInRing([x, z], island) && fitsBox(frame.rings, x, z, .66, .66)) {
          m.box(x, slab, z, .66, top - slab, .66, L.plaster);
        }
      }
    }
  }

  // Tracks and green metallic buffer stops (#456856) placed inside the station plan where footprint allows.
  const rails = map.rails.filter((r) => r.kind === "rail" && r.points.length >= 2);
  const key = ([x, z]: Point2): string => Math.round(x * 5) + "," + Math.round(z * 5);
  const deg = new Map<string, number>();
  for (const r of rails) for (const pt of [r.points[0]!, r.points[r.points.length - 1]!]) deg.set(key(pt), (deg.get(key(pt)) ?? 0) + 1);
  for (const rail of rails) {
    for (const idx of [0, rail.points.length - 1] as const) {
      const wp = rail.points[idx]!, wo = idx === 0 ? rail.points[1]! : rail.points[rail.points.length - 2]!;
      if (deg.get(key(wp)) !== 1) continue;
      if (wp[0] < b.box[0] - 15 || wp[0] > b.box[1] + 15 || wp[1] < b.box[2] - 20 || wp[1] > b.box[3] + 5) continue;
      const p = local(wp), o = local(wo), dx = p[0] - o[0], dz = p[1] - o[1], len = Math.hypot(dx, dz) || 1;
      const ux = dx / len, uz = dz / len, ryaw = Math.atan2(uz, ux);
      for (let step = 0; step <= 8; step += .5) {
        const bx = p[0] + ux * step, bz = p[1] + uz * step;
        if (fitsBox(frame.rings, bx, bz, .42, .72, ryaw) && fitsBox(frame.rings, bx - ux * .35, bz - uz * .35, .8, .55, ryaw)) {
          m.box(bx - ux * .35, slab + .01, bz - uz * .35, .8, .04, .55, L.slabs[0]!, ryaw);
          m.box(bx, slab + .04, bz, .38, .65, .7, L.serpentine, ryaw);
          break;
        }
      }
    }
  }

  return [{
    faces: m.faces,
    labels: [
      { name: "Salone Biglietteria", at: [ticketX, .9, midZ] },
      { name: "Galleria di Testa", at: [(x0 + x1) / 2, .7, midZ] },
      { name: "Departure board", at: [boardX, 1.8, z0 + .5] },
    ],
  }];
}
