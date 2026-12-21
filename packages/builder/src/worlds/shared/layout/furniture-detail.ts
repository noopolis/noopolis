// Furniture with its make showing, for every interior seen up close: tables on four legs under an apron, chairs with
// posts and rails, lamps whose shades light after dusk, potted plants, patterned rugs, rows of books and framed
// pictures. Same coordinates as furniture.ts: the interior's metres, the floor's top at FLOOR, +z toward the door side,
// a back wall facing +z. Looks only; where a piece stands is decided by its caller.
import { anchorsOnly, illuminated, type MeshSink } from "./city-solids.ts";
import { fitFixture, kitAt, kitChair, kitTable } from "./kit-furnish.ts";

const FLOOR = .14, BRASS = "#a8894f", IRON = "#3b3632";
const BOOKS = ["#8f5f4b", "#6d7d6a", "#b8935f", "#3f5a66", "#a34e3c", "#d8c9a3", "#4c4a5e", "#7a8f5a"];
const GREENS = ["#5f8f63", "#74a080", "#4d7a55"];

/** The way a desk's seat faces: +z (toward the door side) is π / 2. */
export const deskHeading = Math.PI / 2;

type Box = MeshSink["box"];
/** The boxes of a seat turned from facing +z to `heading` about (x, z). */
export function seatBoxes(m: MeshSink, x: number, z: number, heading: number): Box {
  if (heading === deskHeading || m === anchorsOnly) return m.box;
  const yaw = heading - deskHeading, c = Math.cos(yaw), s = Math.sin(yaw);
  return (px, y, pz, w, h, d, color): void => m.box(
    x + c * (px - x) - s * (pz - z), y, z + s * (px - x) + c * (pz - z), w, h, d, color, yaw,
  );
}

/** A colour darker (f below 1) or lighter (f above 1), each channel scaled and kept in range. */
export function tint(hex: string, f: number): string {
  const n = Number.parseInt(hex.slice(1), 16), ch = (s: number): string => Math.round(Math.min(255, ((n >> s) & 255) * f)).toString(16).padStart(2, "0");
  return "#" + ch(16) + ch(8) + ch(0);
}

/** A round solid from y up `h`, radius r0 at its foot and r1 at its top, capped on top unless `open`. */
export function frustum(m: MeshSink, x: number, y: number, z: number, r0: number, r1: number, h: number, color: Parameters<MeshSink["box"]>[6],
  sides = 10, open = false): void {
  const at = (i: number, r: number, dy: number): [number, number, number] => {
    const a = i / sides * Math.PI * 2;
    return [x + Math.cos(a) * r, y + dy, z + Math.sin(a) * r];
  };
  for (let i = 0; i < sides; i++) {
    const a = (i + .5) / sides * Math.PI * 2;
    m.face([at(i, r0, 0), at(i + 1, r0, 0), at(i + 1, r1, h), at(i, r1, h)], color, .72 + .2 * Math.cos(a - .9));
  }
  if (!open) m.oval(x, y + h, z, r1, r1, color, sides);
}

/** Four square legs `t` thick from y up `h`, at the corners of a w by d top, set in by `inset`. */
export function legs(m: MeshSink, x: number, z: number, w: number, d: number, y: number, h: number, t: number, color: string, inset = .04): void {
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(x + sx * (w / 2 - inset - t / 2), y, z + sz * (d / 2 - inset - t / 2), t, h, t, color);
}

/** A table whose top is at `top`: the board, the apron under its edge and four legs. */
export function table(m: MeshSink, x: number, z: number, w: number, d: number, top: number, wood: string, leg = tint(wood, .72)): void {
  if (kitTable(m, top < .6 ? "coffee-table" : "dining-table", x, z, w, d, top, wood)) return;
  m.box(x, top - .04, z, w, .04, d, wood);
  m.box(x, top - .13, z, w - .12, .09, d - .12, leg);
  legs(m, x, z, w - .08, d - .08, FLOOR, top - .04 - FLOOR, .055, leg);
}

/** A round table on a turned pedestal and a cross foot, its top at `top`. */
export function roundTable(m: MeshSink, x: number, z: number, r: number, top: number, wood: string, leg = tint(wood, .72)): void {
  if (fitFixture(m, "cafe-table", x, FLOOR, z, r * 2, top - FLOOR, r * 2, deskHeading, { marble: wood, "metal-dark": leg })) return;
  m.box(x, FLOOR, z, r * 1.1, .04, .07, leg);
  m.box(x, FLOOR, z, .07, .04, r * 1.1, leg);
  frustum(m, x, FLOOR + .04, z, .045, .035, top - FLOOR - .08, leg, 8, true);
  frustum(m, x, top - .04, z, r, r, .04, wood, 16);
}

/** A dining chair facing `heading` (+z is π / 2), its seat at `top`: four legs, a padded seat, the back's posts and
 * rails behind. */
export function diningChair(m: MeshSink, x: number, z: number, heading: number, frame: string, pad: string, top = .52): void {
  if (kitChair(m, "dining-chair", x, z, heading, top, { wood: frame, cushion: pad, upholstery: pad, seat: pad })) return;
  const box = seatBoxes(m, x, z, heading);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) box(x + sx * .18, FLOOR, z + sz * .18, .04, top - .06 - FLOOR, .04, frame);
  box(x, top - .06, z, .44, .06, .44, pad);
  for (const sx of [-1, 1]) box(x + sx * .18, top, z - .2, .04, .5, .04, frame);
  box(x, top + .4, z - .2, .4, .09, .03, frame);
  box(x, top + .2, z - .2, .36, .04, .025, frame);
}

/** A floor lamp: a weighted foot, a pole and a cloth shade that lights after dusk. */
export function floorLamp(m: MeshSink, x: number, z: number, h = 1.55, shade = "#f0dcb0"): void {
  if (kitAt(m, "floor-lamp", x, z, Math.PI / 2, { scale: [1, h / 1.58, 1], colors: { lampshade: shade } })) return;
  frustum(m, x, FLOOR, z, .15, .13, .03, IRON);
  m.box(x, FLOOR + .03, z, .03, h - .3, .03, IRON);
  frustum(m, x, FLOOR + h - .3, z, .21, .13, .27, illuminated(shade), 12);
}

/** A table lamp standing at y: a ceramic foot and its shade, lit after dusk. */
export function tableLamp(m: MeshSink, x: number, y: number, z: number, foot = "#c8b48a", shade = "#f3e2bb"): void {
  if (kitAt(m, "table-lamp", x, z, Math.PI / 2, { colors: { lampshade: shade, ceramic: foot } }, y - .14)) return;
  frustum(m, x, y, z, .07, .05, .2, foot, 8);
  m.box(x, y + .2, z, .015, .05, .015, BRASS);
  frustum(m, x, y + .24, z, .14, .09, .17, illuminated(shade), 10);
}

/** A potted plant on y: a tapered pot with its rim and soil, and leaves in two or three greens. */
export function pottedPlant(m: MeshSink, x: number, z: number, y = 0, size = 1, pot = "#c48c6e"): void {
  const s = size, base = y + (y ? 0 : FLOOR);
  if (kitAt(m, "plant", x, z, deskHeading, { scale: [size, size, size], colors: { pot } }, base - FLOOR)) return;
  frustum(m, x, base, z, .15 * s, .2 * s, .32 * s, pot, 12, true);
  frustum(m, x, base + .32 * s, z, .22 * s, .22 * s, .04 * s, tint(pot, .85), 12, true);
  m.oval(x, base + .34 * s, z, .19 * s, .19 * s, "#4a3626", 12);
  m.crown(x, base + .3 * s, z, .34 * s, .62 * s, GREENS[0]!);
  m.crown(x + .1 * s, base + .48 * s, z - .06 * s, .24 * s, .55 * s, GREENS[1]!);
  m.crown(x - .09 * s, base + .42 * s, z + .07 * s, .2 * s, .5 * s, GREENS[2]!);
}

/** A rug: a border, a field in its colour with a lighter band and a medallion, and fringes at its short ends. */
export function patternedRug(m: MeshSink, x: number, z: number, w: number, d: number, col: string): void {
  const along = w >= d, fringe = "#e8dcc0";
  if (fitFixture(m, "rug", x, FLOOR, z, Math.max(w, d), .019, Math.min(w, d), along ? deskHeading : 0,
    { fabric: col, "wood-dark": tint(col, .7) })) return;
  if (along) for (const s of [-1, 1]) m.ground(x + s * (w / 2 + .025), z, .05, d - .06, .144, fringe);
  else for (const s of [-1, 1]) m.ground(x, z + s * (d / 2 + .025), w - .06, .05, .144, fringe);
  m.ground(x, z, w, d, .145, tint(col, .72));
  m.ground(x, z, w - .12, d - .12, .148, "#ead5ab");
  m.ground(x, z, w - .2, d - .2, .151, col);
  m.ground(x, z, w - .42, d - .42, .153, tint(col, 1.18));
  m.ground(x, z, w - .52, d - .52, .155, col);
  m.oval(x, .157, z, Math.min(w, d) * .22, Math.min(w, d) * .22, tint(col, .7), 12);
  m.oval(x, .159, z, Math.min(w, d) * .12, Math.min(w, d) * .12, "#ead5ab", 10);
}

/** A row of books standing on y along x from x0 to x1, `depth` deep and up to `height` tall, spines toward +z. */
export function books(m: MeshSink, x0: number, x1: number, y: number, z: number, depth: number, height: number, seed = 0): void {
  if (x1 > x0 && fitFixture(m, "books", (x0 + x1) / 2, y, z, x1 - x0, height, depth, deskHeading,
    { "book-a": BOOKS[Math.abs(seed) % BOOKS.length]! })) return;
  for (let x = x0, i = Math.abs(seed); x < x1 - .03; i++) {
    const w = .026 + (i * 7 % 5) * .007, h = height * (.72 + (i * 5 % 4) * .09);
    if (x + w > x1) break;
    m.box(x + w / 2, y, z, w * .94, h, depth * (.85 + (i % 3) * .05), BOOKS[(i * 3) % BOOKS.length]!);
    x += w + (i % 9 === 4 ? .05 : .002);
  }
}

/** A framed picture hung on the back wall at z, its middle at (x, y): a frame, a mount and a painting of a few
 * blocks of colour. */
export function picture(m: MeshSink, x: number, y: number, z: number, w: number, h: number, frame = "#6b4a32", seed = 0): void {
  if (fitFixture(m, "picture", x, y - h / 2, z + .022, w, h, .044, deskHeading,
    { "wood-dark": frame, sky: ["#e6b287", "#a9c5bc", "#a1bdd0"][Math.abs(seed) % 3]! })) return;
  m.box(x, y - h / 2, z + .015, w, h, .03, frame);
  m.box(x, y - h / 2 + .04, z + .032, w - .08, h - .08, .006, "#efe8d8");
  const colours = [["#c2794f", "#5b7a8c", "#e0c27a"], ["#4f6f5a", "#d8a46b", "#9c4a3a"], ["#7c8fb0", "#e6d3a8", "#5a4a3e"]][seed % 3]!;
  const iw = w - .2, ih = h - .2;
  m.box(x, y - ih / 2 + .01, z + .036, iw, ih, .004, colours[0]!);
  m.box(x - iw * .18, y - ih * .2, z + .039, iw * .5, ih * .55, .004, colours[1]!);
  m.box(x + iw * .22, y + ih * .05, z + .042, iw * .32, ih * .3, .004, colours[2]!);
}
