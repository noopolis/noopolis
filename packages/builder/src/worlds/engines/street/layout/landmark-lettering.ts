// Raised block lettering for landmark facades (the name over the New York Times Building's Eighth Avenue entrance):
// a five-by-seven capital font, with a masthead's ampersand, apostrophe, full stop and hyphen, drawn as one box per run
// of lit pixels, so it needs no fonts and lives in the layout.
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import type { Point2 } from "./street-path-types.ts";

// Each capital as seven rows of five bits, top row first, the leftmost pixel the highest bit.
export const LETTER_ROWS: Readonly<Record<string, readonly number[]>> = {
  A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14],
  D: [30, 17, 17, 17, 17, 17, 30], E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16],
  G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17], I: [14, 4, 4, 4, 4, 4, 14],
  J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
  M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14],
  P: [30, 17, 17, 30, 16, 16, 16], Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17],
  S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4], U: [17, 17, 17, 17, 17, 17, 14],
  V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
  Y: [17, 17, 10, 4, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
  "&": [12, 18, 20, 8, 21, 18, 13], "'": [4, 4, 8, 0, 0, 0, 0], ".": [0, 0, 0, 0, 0, 12, 12], "-": [0, 0, 0, 31, 0, 0, 0],
  "%": [25, 25, 2, 4, 8, 19, 19],
};

/** How many pixels wide a line of capitals is (five per letter, one between letters, three for a space). */
export const letteringWidth = (text: string): number =>
  [...text].reduce((width, char, i) => width + (char === " " ? 3 : 5) + (i ? 1 : 0), 0);

/** Letters `text` on a wall: centred at `at` along `u`, standing on height `y`, raised `depth` out along `n`, each
 *  pixel `pixel` units square. Characters without a glyph leave a space. */
export function lettering(m: CitySolids, text: string, at: Point2, y: number, u: Point2, n: Point2, pixel: number, depth: number,
  ink: Material): void {
  const yaw = Math.atan2(u[1], u[0]);
  let along = -letteringWidth(text) * pixel / 2;
  for (const char of text) {
    const rows = LETTER_ROWS[char];
    if (rows)
      rows.forEach((bits, row) => {
        for (let c = 0; c < 5;) {
          if (!(bits >> (4 - c) & 1)) { c++; continue; }
          let end = c;
          while (end < 5 && bits >> (4 - end) & 1) end++;
          const mid = along + (c + end) / 2 * pixel;
          m.box(at[0] + u[0] * mid + n[0] * depth / 2, y + (6 - row) * pixel, at[1] + u[1] * mid + n[1] * depth / 2,
            (end - c) * pixel, pixel, depth, ink, yaw);
          c = end;
        }
      });
    along += ((rows ? 5 : 3) + 1) * pixel;
  }
}
