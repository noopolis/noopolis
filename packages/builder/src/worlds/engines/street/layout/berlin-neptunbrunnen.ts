// Begas' Neptunbrunnen (1891) on the Rathausforum: a red granite basin 18 m across, the four river women (Rhine,
// Elbe, Oder, Vistula) on its rim, and on a rock in the middle four tritons carrying the shell where Neptune sits
// with his trident, about 10 m to its tip, jets playing into the basin. Solids in metres times `scale`, standing on
// `base`, Neptune facing `yaw` (radians from +x toward +z; the real one looks west, toward the Schloss).
import type { CitySolids, Point } from "../../../shared/layout/index.ts";
import { drum, dome } from "./civic-parts.ts";

const GRANITE = "#8a5048", GRANITE_LIP = "#9a5d52", WATER = "#5d8f9a", FOAM = "#a9cfd6", JET = "#dcecef";
const BRONZE = "#5a6850", BRONZE_LIT = "#76866a", ROCK = "#56564a";
const TAU = Math.PI * 2;

type Base = readonly [number, number, number];

/** Draws the Neptunbrunnen. */
export function drawNeptunbrunnen(m: CitySolids, base: Base, scale: number, yaw = Math.PI): void {
  const [x, y, z] = base, s = (v: number): number => v * scale, c = Math.cos(yaw), n = Math.sin(yaw);
  // A point `along` the way Neptune faces and `across` it, `up` metres high.
  const at = (along: number, across: number, up: number): [number, number, number] => [x + s(c * along - n * across), y + s(up), z + s(n * along + c * across)];
  const box = (along: number, across: number, up: number, w: number, h: number, d: number, color: string, turn = 0): void => {
    const [px, py, pz] = at(along, across, up);
    m.box(px, py, pz, s(w), s(h), s(d), color, yaw + turn);
  };
  // The basin: its granite wall and lip, the water filled to the brim, and the foam round the rock.
  drum(m, x, y, z, s(9), s(0.55), GRANITE, 36);
  drum(m, x, y + s(0.55), z, s(9.15), s(0.1), GRANITE_LIP, 36);
  m.oval(x, y + s(0.67), z, s(8.6), s(8.6), WATER, 36);
  m.oval(x, y + s(0.68), z, s(4.2), s(4.2), FOAM, 18);
  // The river women on the rim, each on a granite step, sitting with her attributes (net, sheaves, fur, logs).
  for (let k = 0; k < 4; k++) {
    const a = TAU * (k + 0.5) / 4, along = Math.cos(a) * 8.7, across = Math.sin(a) * 8.7, turn = -a;
    const r = (d: number): [number, number] => [along - Math.cos(a) * d, across - Math.sin(a) * d];
    box(along, across, 0.55, 2.4, 0.5, 1.3, GRANITE_LIP, turn);
    const [hx, hz] = r(0.1), [kx, kz] = r(0.9), [tx, tz] = r(-0.2);
    box(hx, hz, 1.05, 0.9, 0.45, 1.0, BRONZE, turn);
    box(kx, kz, 0.85, 0.6, 0.5, 0.9, BRONZE_LIT, turn);
    box(tx, tz, 1.5, 0.6, 1.0, 0.5, BRONZE, turn + 0.3);
    box(tx, tz, 2.5, 0.32, 0.36, 0.32, BRONZE_LIT, turn);
    const [ux, uz] = r(0.2), side = k % 2 ? 0.9 : -0.9;
    box(ux + Math.sin(a) * side, uz - Math.cos(a) * side, 1.05, 0.7, 0.6, 0.6, k < 2 ? BRONZE_LIT : ROCK, turn);
  }
  // The rock in the middle, stepped and rough, with the beasts at its foot.
  const [cx, cy, cz] = at(0, 0, 0.6);
  drum(m, cx, cy, cz, s(3.2), s(0.9), ROCK, 9);
  drum(m, cx, cy + s(0.9), cz, s(2.4), s(0.9), ROCK, 8, s(2.1));
  drum(m, cx, cy + s(1.8), cz, s(1.5), s(0.8), BRONZE, 7);
  box(2.4, 1.9, 1.4, 2.2, 0.4, 0.6, BRONZE, 0.7);
  box(-2.3, -1.8, 1.4, 1.6, 0.55, 0.8, BRONZE_LIT, -0.5);
  box(-1.2, 2.6, 1.4, 1.1, 0.7, 0.7, BRONZE, 1.2);
  box(1.4, -2.6, 1.4, 1.8, 0.3, 0.3, BRONZE_LIT, -1.1);
  // Four tritons heaving the shell up on their shoulders, each blowing a conch that jets into the basin.
  for (let k = 0; k < 4; k++) {
    const a = TAU * k / 4 + TAU / 8, along = Math.cos(a) * 1.7, across = Math.sin(a) * 1.7;
    box(along, across, 2.2, 0.6, 1.3, 0.55, BRONZE_LIT, -a);
    box(along * 1.05, across * 1.05, 3.5, 0.34, 0.36, 0.34, BRONZE, -a);
    jet(m, at(along * 1.3, across * 1.3, 3.2), at(Math.cos(a) * 6.2, Math.sin(a) * 6.2, 0.7), s(0.22));
  }
  // The shell, its scalloped rim, and Neptune enthroned on it with his trident.
  const [sx, sy, sz] = at(0, 0, 3.6);
  dome(m, sx, sy - s(0.5), sz, s(2.1), BRONZE, s(0.5), 12);
  drum(m, sx, sy, sz, s(2.0), s(0.18), BRONZE_LIT, 12);
  for (let k = 0; k < 12; k++) {
    const a = TAU * k / 12;
    box(Math.cos(a) * 2.05, Math.sin(a) * 2.05, 3.55, 0.36, 0.3, 0.2, BRONZE_LIT, -a);
  }
  box(0, 0, 3.78, 1.2, 0.65, 1.1, BRONZE);
  box(0.75, -0.25, 3.78, 0.9, 0.4, 0.38, BRONZE_LIT);
  box(0.75, 0.3, 3.78, 0.9, 0.4, 0.38, BRONZE_LIT);
  box(-0.05, 0, 4.43, 0.75, 1.35, 1.0, BRONZE_LIT);
  box(0.05, 0, 5.78, 0.5, 0.5, 0.45, BRONZE);
  box(0.25, 0, 5.62, 0.22, 0.32, 0.38, BRONZE);
  box(-0.05, -0.75, 4.75, 0.3, 0.9, 0.3, BRONZE, 0.3);
  // His right arm raised on the trident, shaft and three tines to about 10 m.
  box(0.2, 0.75, 5.4, 0.28, 0.28, 0.55, BRONZE);
  box(0.25, 1.05, 3.9, 0.12, 5.4, 0.12, BRONZE_LIT);
  box(0.25, 1.05, 9.25, 0.12, 0.08, 0.7, BRONZE_LIT);
  for (const t of [-0.3, 0, 0.3]) box(0.25, 1.05 + t, 9.33, 0.07, t ? 0.5 : 0.65, 0.07, BRONZE_LIT);
}

// A falling jet of water from a to b: two crossed ribbons, pale against the bronze.
function jet(m: CitySolids, a: Point, b: Point, w: number): void {
  const [ax, ay, az] = [a[0] ?? 0, a[1] ?? 0, a[2] ?? 0], [bx, by, bz] = [b[0] ?? 0, b[1] ?? 0, b[2] ?? 0];
  const mid: Point = [(ax + bx) / 2, Math.max(ay, by) + w * 2, (az + bz) / 2];
  const dx = bx - ax, dz = bz - az, l = Math.hypot(dx, dz) || 1, ox = -dz / l * w, oz = dx / l * w;
  for (const [p, q] of [[[ax, ay, az], mid], [mid, [bx, by, bz]]] as [Point, Point][]) {
    const [px, py, pz] = [p[0] ?? 0, p[1] ?? 0, p[2] ?? 0], [qx, qy, qz] = [q[0] ?? 0, q[1] ?? 0, q[2] ?? 0];
    m.face([[px - ox, py, pz - oz], [qx - ox, qy, qz - oz], [qx + ox, qy, qz + oz], [px + ox, py, pz + oz]], JET, 1);
    m.face([[px, py - w, pz], [qx, qy - w, qz], [qx, qy + w, qz], [px, py + w, pz]], JET, 1);
  }
}
