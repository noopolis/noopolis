// Draws garden sculpture and wall or hung pieces as low-poly marble forms (layout layer, zero three.js).
import type { CitySolids, Point3 } from "../../../shared/layout/index.ts";
import { course } from "./ancient-shop-kit.ts";
import type { Piece } from "./ancient-garden-types.ts";

const marble = "#e9e2d2", marbleDark = "#cbbfa6", bronze = "#6b5b3a", base = .063;

/** A vertical rectangle or disc outline in the plane through `p` whose normal is `n` (x, z). */
function upright(p: readonly [number, number], n: readonly [number, number], y: number, half: number, rise: number, sides: number): Point3[] {
  const tx = -n[1], tz = n[0];
  if (sides === 4) {
    return [[p[0] - tx * half, y - rise, p[1] - tz * half], [p[0] + tx * half, y - rise, p[1] + tz * half],
      [p[0] + tx * half, y + rise, p[1] + tz * half], [p[0] - tx * half, y + rise, p[1] - tz * half]];
  }
  return Array.from({ length: sides }, (_, i): Point3 => {
    const a = i * 2 * Math.PI / sides;
    return [p[0] + tx * half * Math.cos(a), y + rise * Math.sin(a), p[1] + tz * half * Math.cos(a)];
  });
}

/** Two faces, one each way, a hair apart, so a thin piece reads from both sides. */
function both(m: CitySolids, p: readonly [number, number], n: readonly [number, number], y: number, half: number, rise: number, sides: number, paint: string): void {
  const pts = upright(p, n, y, half, rise, sides), shift = (k: number): Point3[] => pts.map(([x, yy, z]) => [x + n[0] * k, yy, z + n[1] * k] as Point3);
  m.face(shift(.008), paint);
  m.face(shift(-.008).reverse(), paint);
}

function head(m: CitySolids, x: number, y: number, z: number, r: number): void {
  m.crown(x, y, z, r, r * 1.7, marble);
}

function animals(m: CitySolids, x: number, z: number, shape: string): void {
  m.box(x, base, z, .8, .4, .46, marbleDark);
  const prey = shape === "dog-boar" ? "#c9bfa8" : marble;
  m.box(x - .14, base + .4, z, .42, .2, .15, marble);
  m.box(x - .38, base + .5, z, .13, .13, .12, marble);
  m.box(x + .18, base + .4, z + .04, shape === "dog-boar" ? .34 : .2, shape === "dog-boar" ? .22 : .14, .16, prey);
  m.box(x + .38, base + .46, z + .04, .12, .12, .12, prey);
}

export function drawPiece(m: CitySolids, piece: Piece): void {
  const [x, z] = piece.at, [fx, fz] = piece.facing;
  switch (piece.kind) {
    case "oscillum":
      both(m, [x, z], [fx, fz], piece.height, .15, .15, 12, marble);
      both(m, [x + fx * .012, z + fz * .012], [fx, fz], piece.height, .09, .09, 10, marbleDark);
      break;
    case "mask":
      both(m, [x, z], [fx, fz], piece.height, .1, .15, 10, marble);
      both(m, [x + fx * .01, z + fz * .01], [fx, fz], piece.height + .03, .05, .04, 4, "#6f6657");
      break;
    case "pinax":
      both(m, [x + fx * .01, z + fz * .01], [fx, fz], piece.height, .34, .34, 4, "#6a5b4a");
      both(m, [x + fx * .02, z + fz * .02], [fx, fz], piece.height, .28, .28, 4, marble);
      both(m, [x + fx * .03, z + fz * .03], [fx, fz], piece.height, .17, .17, 4, marbleDark);
      break;
    case "statuette":
      if (piece.shape === "boy") {
        m.box(x, base, z, .38, .85, .38, marbleDark);
        m.box(x, base + .85, z, .46, .06, .46, marble);
        course(m, x, base + .91, z, .1, .06, .34, marble, 8);
        head(m, x, base + 1.22, z, .075);
      } else animals(m, x, z, piece.shape);
      break;
    case "herm":
      m.box(x, base, z, .34, .1, .34, marbleDark);
      m.box(x, base + .1, z, .26, 1.3, .22, marble);
      m.box(x, base + 1.4, z, .32, .1, .28, marble);
      head(m, x - fx * .055 - fz * .0, base + 1.5, z - fz * .055, .1);
      head(m, x + fx * .055, base + 1.5, z + fz * .055, .1);
      break;
    case "relief-post":
      m.box(x, base, z, .56, 1.1, .16, marble);
      m.box(x, base + .35, z, .4, .55, .17, marbleDark);
      break;
    case "bust":
      m.box(x, base, z, .32, 1.02, .32, marbleDark);
      m.box(x, base + 1.02, z, .38, .05, .38, marble);
      course(m, x, base + 1.07, z, .13, .09, .26, marble, 8);
      head(m, x, base + 1.31, z, .09);
      break;
    case "sundial":
      course(m, x, base, z, .2, .12, .78, marbleDark, 10);
      m.box(x, base + .78, z, .56, .08, .56, marble);
      m.face([[x - .05, base + .86, z], [x + .05, base + .86, z], [x, base + 1, z + .14]], bronze);
      break;
    case "table":
      m.box(x - .36, base, z, .16, .68, .44, marbleDark);
      m.box(x + .36, base, z, .16, .68, .44, marbleDark);
      m.box(x, base + .68, z, 1.08, .08, .58, marble);
      break;
    default:
      break;
  }
}
