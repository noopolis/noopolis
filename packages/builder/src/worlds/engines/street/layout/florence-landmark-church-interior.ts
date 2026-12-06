// Inside Florence's churches, baptistery, and campanili: pietra serena nave piers, timber roof
// trusses and vault ribs, raised sanctuary and high altar, wooden choir enclosure and benches,
// octagonal Baptistery colonnade and font, Santa Croce monumental wall tombs, and Giotto's Campanile
// belfry with perimeter stone stairs and bronze bells. Every fixture checks inFootprint.
import { citySolids, type CitySolids } from "../../../shared/layout/city-solids.ts";
import { inFootprint } from "../../../shared/layout/footprint-geometry.ts";
import type { FloorFixtures, PlaceFrame } from "../../../shared/layout/place-frame.ts";
import { lathe, polygon } from "./amsterdam-landmark-kit.ts";
import type { FlorenceLandmarkLook } from "./skin-florence-landmarks.ts";
import type { Point2 } from "./street-path-types.ts";

export interface FlorenceChurchOptions {
  look: FlorenceLandmarkLook;
  pillars?: number;
  bay?: number;
  octagonal?: boolean;
  tombs?: boolean;
  belfry?: boolean;
}

const FLOOR = .135;

const along = (from: number, to: number, step: number): number[] => {
  const span = Math.abs(to - from), count = Math.max(0, Math.floor(span / step)), lo = Math.min(from, to);
  return count ? Array.from({ length: count }, (_, i) => lo + (i + .5) * span / count) : [];
};

function rib(m: CitySolids, x: number, z: number, half: number, spring: number, crown: number, color: string): void {
  const steps = 8, at = (t: number): [number, number] => [z - Math.cos(t * Math.PI) * half, spring + Math.sin(t * Math.PI) * (crown - spring)];
  for (let i = 0; i < steps; i++) {
    const [za, ya] = at(i / steps), [zb, yb] = at((i + 1) / steps), w = .08;
    m.face([[x - w, ya, za], [x + w, ya, za], [x + w, yb, zb], [x - w, yb, zb]], color, .9);
  }
}

function paveSlabs(m: CitySolids, rings: readonly (readonly Point2[])[], [r0, r1]: [number, number], [z0, z1]: [number, number],
  slabs: readonly string[]): void {
  const inside = (x: number, z: number): boolean => inFootprint([x, z], rings);
  for (let x = r0, row = 0; x < r1; x += .65, row++) {
    for (let z = z0 + .05, k = 0; z + .6 < z1; z += .65, k++) {
      if (!inside(x + .03, z + .03) || !inside(x + .62, z + .03) || !inside(x + .62, z + .62) || !inside(x + .03, z + .62)) continue;
      m.face([[x + .03, FLOOR, z + .03], [x + .62, FLOOR, z + .03], [x + .62, FLOOR, z + .62], [x + .03, FLOOR, z + .62]],
        slabs[(row * 3 + k * 5) % slabs.length]!);
    }
  }
}

/** One floor of interior fixtures for a Florentine church, baptistery, or bell tower. */
export function florenceChurchFixtures(frame: PlaceFrame, opts: FlorenceChurchOptions): FloorFixtures[] {
  const m = citySolids(), { layout, rings } = frame, [z0, z1] = layout.hall, mid = (z0 + z1) / 2, [r0, r1] = layout.hallRun;
  const height = (frame.levels[1] ?? 6) - (frame.levels[0] ?? 0);
  const inside = (x: number, z: number): boolean => inFootprint([x, z], rings);
  const fits = (x: number, z: number, hx: number, hz = hx): boolean =>
    inside(x, z) && inside(x - hx, z - hz) && inside(x + hx, z - hz) && inside(x + hx, z + hz) && inside(x - hx, z + hz);
  const { look } = opts, labels: FloorFixtures["labels"] = [];
  paveSlabs(m, rings, [r0, r1], [z0, z1], look.slabs);

  if (opts.belfry) {
    const cx = (r0 + r1) / 2, spanX = Math.max(1, r1 - r0), spanZ = Math.max(1, z1 - z0);
    // Perimeter stone staircase flights rising along the inner walls.
    for (const side of [-1, 1]) {
      for (const x of along(r0 + .35, r1 - .35, .42)) {
        const z = mid + side * Math.max(.5, spanZ * .36), stepY = FLOOR + ((x - r0) / spanX) * 1.4;
        if (fits(x, z, .18, .22)) m.box(x, FLOOR, z, .34, stepY - FLOOR + .18, .4, look.stone);
      }
    }
    // Central timber belfry frame and suspended bronze bells.
    if (fits(cx, mid, .65)) {
      for (const sx of [-.45, .45]) for (const sz of [-.45, .45]) {
        if (fits(cx + sx, mid + sz, .1)) m.box(cx + sx, FLOOR, mid + sz, .14, 2.5, .14, look.timber);
      }
      m.box(cx, FLOOR + 2.4, mid, 1.1, .16, 1.1, look.timber);
      for (const [bx, bz, r] of [[cx - .22, mid, .2], [cx + .22, mid, .2], [cx, mid - .22, .16]] as const) {
        if (fits(bx, bz, r)) lathe(m, bx, bz, [[r, FLOOR + 1.3], [r * .75, FLOOR + 1.6], [r * .55, FLOOR + 2.1], [0, FLOOR + 2.25]], 8, look.gold);
      }
      labels.push({ name: "Belfry", at: [cx, 1.8, mid] });
    }
    return [{ faces: m.faces, labels }];
  }

  if (opts.octagonal) {
    const cx = (r0 + r1) / 2, maxR = Math.min(r1 - r0, z1 - z0) * .44;
    let colR = maxR;
    while (colR > .8 && !polygon(cx, mid, colR, 8, Math.PI / 8).every(([px, pz]) => fits(px, pz, .26))) colR -= .2;
    const colH = Math.min(height * .68, 4.4);
    for (const [px, pz] of polygon(cx, mid, colR, 8, Math.PI / 8)) {
      if (!fits(px, pz, .25)) continue;
      lathe(m, px, pz, [[.24, FLOOR], [.24, .32], [.18, .38], [.17, colH - .25], [.24, colH]], 8, look.marble);
      m.box(px, colH, pz, .48, .12, .48, look.gold);
    }
    if (fits(cx, mid, .85)) {
      lathe(m, cx, mid, [[.82, FLOOR], [.82, FLOOR + .18], [.65, FLOOR + .22], [.65, FLOOR + .75], [.72, FLOOR + .82]], 8, look.marble);
      lathe(m, cx, mid, [[.58, FLOOR + .78], [.58, FLOOR + .84], [.25, FLOOR + 1.05]], 8, look.serpentine);
      labels.push({ name: "Baptismal Font", at: [cx, 1.3, mid] });
    }
    const ax = r0 + .85;
    if (fits(ax, mid, .5, .9)) {
      m.box(ax, FLOOR, mid, .9, .18, 1.7, look.marble);
      m.box(ax, FLOOR + .18, mid, .5, .52, 1.2, look.marble);
      m.box(ax, FLOOR + .7, mid, .54, .06, 1.26, look.gold);
      labels.push({ name: "Scarsella Altar", at: [ax, 1.1, mid] });
    }
    return [{ faces: m.faces, labels }];
  }

  // Basilica / Cathedral nave: pietra serena piers, vault ribs & timber trusses, choir, sanctuary & high altar.
  const east = Math.cos(frame.yaw) >= 0 ? 1 : -1;
  const entranceX = east > 0 ? r0 : r1, altarEnd = east > 0 ? r1 : r0;
  const spring = Math.min(height * .58, 6.2), crown = Math.min(height - .25, spring + (opts.pillars ?? 2) * .85);
  const bay = opts.bay ?? 3.2, pillars = opts.pillars ?? 0;
  const xs = pillars > 0 ? along(Math.min(entranceX, altarEnd) + 1.4, Math.max(entranceX, altarEnd) - 2.2, bay) : [];

  for (const x of xs) {
    for (const side of [-1, 1]) {
      const z = mid + side * pillars;
      if (!fits(x, z, .42)) continue;
      m.box(x, FLOOR, z, .76, .28, .76, look.trim);
      m.box(x, FLOOR + .28, z, .58, spring - .5, .58, look.trim);
      m.box(x, spring - .22, z, .78, .22, .78, look.marble);
    }
    if (fits(x, mid - pillars, .42) && fits(x, mid + pillars, .42)) {
      rib(m, x, mid, pillars, spring, crown, look.vault);
      m.box(x, spring - .12, mid, .18, .18, pillars * 2, look.timber);
    }
  }
  if (xs.length >= 2) {
    const lo = Math.min(...xs), hi = Math.max(...xs);
    if (fits((lo + hi) / 2, mid, .2)) m.box((lo + hi) / 2, crown, mid, hi - lo, .12, .2, look.timber);
  }

  // Wooden benches & choir enclosure facing the sanctuary.
  const choirX = altarEnd - east * Math.min(4.2, Math.abs(r1 - r0) * .22);
  const seatsFrom = entranceX + east * 1.8, seatsTo = choirX - east * 1.2;
  const reach = Math.min(pillars ? pillars - .6 : (z1 - z0) / 2 - .7, 3.2);
  for (const x of along(seatsFrom, seatsTo, .72)) {
    for (const side of [-1, 1]) {
      const len = reach - .55, bz = mid + side * (.55 + len / 2);
      if (len < .35 || !fits(x, bz, .22, len / 2)) continue;
      m.box(x, FLOOR, bz, .3, .22, len, look.timber);
      m.box(x - east * .13, FLOOR + .22, bz, .06, .26, len, look.door);
    }
  }
  if (xs.length || Math.abs(seatsTo - seatsFrom) > 1) labels.push({ name: "Nave", at: [(seatsFrom + seatsTo) / 2, .7, mid] });

  // Choir enclosure stalls & raised sanctuary dais with high altar.
  const choirSpan = Math.min(2.4, (z1 - z0) * .35);
  for (const side of [-1, 1]) {
    const cz = mid + side * choirSpan;
    if (fits(choirX, cz, .4, .4)) m.box(choirX, FLOOR, cz, .16, 1.15, 1.1, look.timber);
    for (const x of along(choirX + east * .4, altarEnd - east * 1.8, .85)) {
      if (fits(x, mid + side * 1.35, .36, .26)) m.box(x, FLOOR, mid + side * 1.35, .68, .55, .44, look.timber);
    }
  }
  const altarX = altarEnd - east * 1.4;
  if (fits(altarX, mid, .8, 1.4)) {
    m.box(altarX, FLOOR, mid, 1.4, .18, 2.5, look.marble);
    m.box(altarX, FLOOR + .18, mid, .72, .56, 1.65, look.marble);
    m.box(altarX, FLOOR + .74, mid, .78, .06, 1.72, look.gold);
    for (const side of [-1, 1]) m.box(altarX, FLOOR + .8, mid + side * .62, .08, .28, .08, look.gold);
    labels.push({ name: "High Altar", at: [altarX, 1.25, mid] });
  }
  if (fits(choirX, mid, .5)) labels.push({ name: "Choir", at: [choirX, .9, mid] });

  // Monumental marble wall tombs along the side aisle walls (Santa Croce).
  if (opts.tombs) {
    let placed = false;
    for (const x of along(Math.min(entranceX, altarEnd) + 2, Math.max(entranceX, altarEnd) - 2.5, 4.2)) {
      for (const side of [-1, 1]) {
        const tz = mid + side * ((z1 - z0) / 2 - .32);
        if (!fits(x, tz, .65, .28)) continue;
        m.box(x, FLOOR, tz, 1.2, .35, .38, look.marble);
        m.box(x, FLOOR + .35, tz, .95, .95, .26, look.serpentine);
        m.box(x, FLOOR + 1.3, tz, 1.15, .18, .32, look.marble);
        m.box(x, FLOOR + 1.48, tz, .6, .22, .22, look.gold);
        placed = true;
      }
    }
    if (placed) labels.push({ name: "Monumental Tombs", at: [(seatsFrom + seatsTo) / 2, 1.6, z0 + .6] });
  }
  return [{ faces: m.faces, labels }];
}
