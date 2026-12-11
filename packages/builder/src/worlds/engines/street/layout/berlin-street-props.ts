// Berlin's pavement furniture beyond lamps and bins: the Litfass advertising column at a corner and the U-Bahn
// entrance (a stairwell in the pavement, its railings and the blue U sign on its mast). Solids in metres times
// `scale`, standing on `base`, turned by `yaw` (radians from +x toward +z).
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/index.ts";
import { drum, dome } from "./civic-parts.ts";

const COLUMN_GREEN = "#2f4a3c", COLUMN_TRIM = "#3d5c4b";
const POSTERS = ["#d9cfb8", "#c0392b", "#f1c40f", "#2c3e50", "#e8e4da", "#1f7a8c", "#d35400", "#8e44ad", "#27ae60", "#ecf0f1"] as const;
const U_BLUE = "#1a5aa8", U_WHITE = "#f4f6f8", RAIL = "#3b4a44", STAIR = "#4a4c4e", STAIR_DARK = "#2c2e30", TILE = "#cfc6a8";
const TAU = Math.PI * 2;

type Base = readonly [number, number, number];

/** A Litfass column: a green plinth, a drum pasted round with posters in two rows, a moulded band and a domed cap
 *  with its finial, about 3.6 m tall. `seed` picks the posters. */
export function drawLitfassColumn(m: CitySolids, base: Base, scale: number, seed: number): void {
  const [x, y, z] = base, s = (v: number): number => v * scale, r = s(0.62), sides = 14;
  drum(m, x, y, z, s(0.7), s(0.32), COLUMN_GREEN, sides);
  drum(m, x, y + s(0.32), z, s(0.66), s(0.08), COLUMN_TRIM, sides);
  // Two rows of posters, each side its own sheet, the rows offset like pasted bills.
  for (let row = 0; row < 2; row++) {
    const y0 = y + s(0.4 + row * 1.1), y1 = y0 + s(1.1), turn = row * 0.5;
    for (let i = 0; i < sides; i++) {
      const a = (i + turn) * TAU / sides, b = (i + 1 + turn) * TAU / sides, light = .72 + .2 * Math.cos(a - .8);
      const pick = Math.imul(seed ^ (i * 40503 + row * 9973), 2654435761) >>> 27;
      const paint = POSTERS[pick % POSTERS.length]!;
      m.face([[x + r * Math.cos(a), y0, z + r * Math.sin(a)], [x + r * Math.cos(b), y0, z + r * Math.sin(b)],
        [x + r * Math.cos(b), y1, z + r * Math.sin(b)], [x + r * Math.cos(a), y1, z + r * Math.sin(a)]], paint, light);
    }
  }
  const top = y + s(2.6);
  drum(m, x, top, z, s(0.72), s(0.14), COLUMN_GREEN, sides);
  drum(m, x, top + s(0.14), z, s(0.66), s(0.22), COLUMN_TRIM, sides);
  dome(m, x, top + s(0.36), z, s(0.7), COLUMN_GREEN, s(0.42), sides);
  drum(m, x, top + s(0.74), z, s(0.08), s(0.2), COLUMN_TRIM, 6);
  m.box(x, top + s(0.94), z, s(0.16), s(0.1), s(0.16), COLUMN_TRIM);
}

/** A U-Bahn entrance: a stairwell 2.4 m wide and 6 m long running down along `yaw`, railings on its three closed
 *  sides, and at its head a mast with the lit blue U sign, about 3.2 m tall. */
export function drawUBahnEntrance(m: CitySolids, base: Base, scale: number, yaw: number): void {
  const [x, y, z] = base, s = (v: number): number => v * scale, c = Math.cos(yaw), n = Math.sin(yaw);
  const at = (along: number, across: number): [number, number] => [x + c * along - n * across, z + n * along + c * across];
  const half = 1.2, length = 6, steps = 10;
  // The steps, read from above as treads that darken as they sink.
  for (let k = 0; k < steps; k++) {
    const a0 = -length / 2 + k * length / steps, a1 = a0 + length / steps, shade = k / steps;
    const [p, q, r2, t] = [at(s(a0), s(-half)), at(s(a1), s(-half)), at(s(a1), s(half)), at(s(a0), s(half))];
    const yy = y + s(0.012);
    m.face([[p[0], yy, p[1]], [q[0], yy, q[1]], [r2[0], yy, r2[1]], [t[0], yy, t[1]]], k % 2 ? STAIR : mix(STAIR, STAIR_DARK, shade));
  }
  // The well's tiled side walls, seen over the railing.
  for (const side of [-1, 1]) {
    const [p, q] = [at(s(-length / 2), s(side * half)), at(s(length / 2), s(side * half))];
    m.face([[p[0], y, p[1]], [q[0], y, q[1]], [q[0], y + s(0.22), q[1]], [p[0], y + s(0.22), p[1]]], TILE, .9);
  }
  // Railings: posts and a top rail on both long sides and across the closed head.
  const rail = (along: number, across: number, w: number, d: number, h: number, y0 = y): void => {
    const [px, pz] = at(s(along), s(across));
    m.box(px, y0, pz, s(w), s(h), s(d), RAIL, yaw);
  };
  for (const side of [-1, 1]) {
    for (let k = 0; k <= 4; k++) rail(-length / 2 + k * length / 4, side * (half + 0.05), 0.06, 0.06, 1.05);
    rail(0, side * (half + 0.05), length + 0.06, 0.07, 0.06, y + s(1.02));
    rail(0, side * (half + 0.05), length, 0.03, 0.04, y + s(0.5));
  }
  rail(-length / 2 - 0.03, 0, 0.07, half * 2 + 0.16, 0.06, y + s(1.02));
  rail(-length / 2 - 0.03, 0, 0.03, half * 2 + 0.1, 0.04, y + s(0.5));
  // The mast at the open end with the square U sign facing both ways along the stair.
  const [mx, mz] = at(s(length / 2 + 0.35), s(half + 0.15));
  m.box(mx, y, mz, s(0.1), s(2.7), s(0.1), RAIL, yaw);
  m.box(mx, y + s(2.55), mz, s(0.12), s(0.62), s(0.62), U_BLUE, yaw);
  const glyph = (w: number, h: number, dx: number, dy: number): void => {
    for (const face of [-1, 1]) {
      const [gx, gz] = [mx + c * s(face * 0.065) - n * s(dx), mz + n * s(face * 0.065) + c * s(dx)];
      m.box(gx, y + s(2.55 + dy), gz, s(0.01), s(h), s(w), illuminated(U_WHITE), yaw);
    }
  };
  glyph(0.08, 0.36, -0.13, 0.15);
  glyph(0.08, 0.36, 0.13, 0.15);
  glyph(0.34, 0.08, 0, 0.12);
}

function mix(a: string, b: string, t: number): Material {
  const channel = (hex: string, i: number): number => parseInt(hex.slice(1 + i * 2, 3 + i * 2), 16);
  return "#" + [0, 1, 2].map((i) => Math.round(channel(a, i) + (channel(b, i) - channel(a, i)) * t).toString(16).padStart(2, "0")).join("");
}
