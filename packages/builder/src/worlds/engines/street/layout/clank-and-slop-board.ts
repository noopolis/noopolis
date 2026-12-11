// The Clank & Slop masthead as the paper sets it (clankandslop.com): "ALL THE SLOP THAT'S FIT TO PRINT" over a gold rule,
// the CLANK&SLOP wordmark under it in ink on newsprint, a correction-red mark in the corner. A board carries it on a
// wall, or two back to back on posts, so it reads from both sides.
import { illuminated, type CitySolids } from "../../../shared/layout/index.ts";
import { lettering, letteringWidth } from "./landmark-lettering.ts";
import type { Point2 } from "./street-path-types.ts";

export const CLANK_NAME = "CLANK&SLOP";
export const CLANK_MOTTO = "ALL THE SLOP THAT'S FIT TO PRINT";

// The paper's own colours: newsprint, ink, the gold rule and the red of a correction.
export const NEWSPRINT = "#f4eee0", INK = "#0f0f0f", INK_SOFT = "#2a2520", GOLD = "#d9a441", RED = "#a91d1d";

/** How tall a masthead is for its pixel, in units. */
export const mastheadHeight = (pixel: number): number => pixel * 13;
/** The pixel a masthead of `name` takes to be `width` wide. */
export const mastheadPixel = (width: number, name = CLANK_NAME): number => width / (letteringWidth(name) + 6);

// Letters read left to right for someone in the street facing a sign that looks out along `n`.
export const readingFrame = (n: Point2): Point2 => [n[1], -n[0]];

/** A masthead facing out along `n`, its foot at height `y` and centred at `at`: a newsprint panel in an ink frame, the
 *  motto over a gold rule, the name under it, the red mark in the top corner. Returns its top. */
export function masthead(m: CitySolids, at: Point2, y: number, n: Point2, pixel: number, lit: boolean, name = CLANK_NAME,
  motto = CLANK_MOTTO): number {
  const u = readingFrame(n), width = (letteringWidth(name) + 6) * pixel, height = mastheadHeight(pixel);
  const yaw = Math.atan2(u[1], u[0]);
  const place = (out: number): Point2 => [at[0] + n[0] * out, at[1] + n[1] * out];
  const [fx, fz] = place(0.06);
  m.box(fx, y - pixel * 0.6, fz, width + pixel * 1.2, height + pixel * 1.2, 0.12, INK, yaw);
  const [px, pz] = place(0.13);
  m.box(px, y, pz, width, height, 0.04, illuminated(NEWSPRINT, lit), yaw);
  lettering(m, name, place(0.15), y + pixel * 1.3, u, n, pixel, pixel * 0.6, INK);
  const [rx, rz] = place(0.16);
  m.box(rx, y + pixel * 9, rz, width - pixel * 3, pixel * 0.45, 0.05, GOLD, yaw);
  const small = Math.min(pixel * 0.34, (width - pixel * 5) / letteringWidth(motto));
  lettering(m, motto, place(0.15), y + pixel * 10.2, u, n, small, small * 0.5, INK_SOFT);
  const corner = width / 2 - pixel * 1.2;
  m.box(px + u[0] * corner, y + pixel * 10.6, pz + u[1] * corner, pixel * 1.1, pixel * 1.1, 0.07, RED, yaw);
  return y + height;
}

/** A billboard `width` wide standing at `at`, its foot at `y`: two mastheads back to back, one facing `n` and one facing
 *  away, so it reads from either side, on two ink posts down to `ground`. Returns its top. */
export function billboard(m: CitySolids, at: Point2, y: number, n: Point2, width: number, lit: boolean, ground = y): number {
  const pixel = mastheadPixel(width), u = readingFrame(n), back: Point2 = [-n[0], -n[1]];
  for (const side of [-1, 1]) {
    const [x, z] = [at[0] + u[0] * side * width * 0.36, at[1] + u[1] * side * width * 0.36];
    if (y - ground > 0.05) m.box(x, ground, z, pixel * 1.4, y - ground, pixel * 1.4, INK);
  }
  masthead(m, at, y, n, pixel, lit);
  return masthead(m, at, y, back, pixel, lit);
}
