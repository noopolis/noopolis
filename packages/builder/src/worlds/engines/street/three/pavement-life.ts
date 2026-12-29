// What cafés, restaurants and bars put on the pavement (scripts/city-map-bake-pavement-life.ts), in the Detailed look near
// the eye: a table with two chairs, a menu board and an awning, one model of each kind shared by every place and painted
// by the place. Models are in metres; +x runs along the wall and +z away from it.
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { WALK_Y } from "../layout/city-map-levels.ts";
import type { SurveyObject } from "../layout/city-map-survey.ts";
import { AWNING_REACH, unpackAwning, unpackSeats } from "../layout/pavement-life.ts";
import { AWNING_CLOTHS, AWNING_FALL, type Point3 } from "../../../shared/layout/index.ts";
import { BackdropSink, rgb, type Rgb } from "./city-backdrop-sink.ts";
import { beam, block } from "./city-detail-parts.ts";

/** A red below 0 takes the paint of the place; the rest are the same everywhere. */
const PAINT: Rgb = [-1, 0, 0], SHADED: Rgb = [-.62, 0, 0];
const METAL = rgb("#3a3b3c"), TOP = rgb("#8d6f50"), STONE = rgb("#b9b4a8"), SLATE = rgb("#25282a"), WOOD = rgb("#7a5a3c"), CHALK = rgb("#b9bab2"), PALE = rgb("#c9c2b0");
/** The chairs' paints: black, beech, wicker, dark green, grey, wine red, pale and walnut. */
const CHAIRS = ["#2b2c2d", "#a07a52", "#8a6b47", "#2f443a", "#6d7072", "#6b2a28", "#b9ac92", "#5a3d29"].map(rgb);
const FRAMES = ["#6b4c30", "#26282a", "#8a6a48", "#4a2f22"].map(rgb);

function round(sink: BackdropSink, y: number, h: number, r: number, color: Rgb, sides: number): void {
  const at = (k: number, up: number): Point3 => [r * Math.cos(k * 2 * Math.PI / sides), up, r * Math.sin(k * 2 * Math.PI / sides)];
  for (let k = 0; k < sides; k++) {
    sink.quad(at(k, y), at(k + 1, y), at(k + 1, y + h), at(k, y + h), color, .8 + .12 * Math.sin((k + .5) * 2 * Math.PI / sides));
    sink.triangle([0, y + h, 0], at(k, y + h), at(k + 1, y + h), color);
  }
}

/** A chair at `x` that looks along x to the table: thin legs, a seat and a back of slats, or a woven shell with arms. */
function chair(sink: BackdropSink, x: number, woven: boolean, near: boolean): void {
  const back = Math.sign(x), leg = .19, seat = woven ? .44 : .4;
  if (near) for (const u of [-leg, leg]) for (const v of [-leg, leg]) block(sink, x + u, 0, v, .03, .44, .03, woven ? METAL : PAINT);
  block(sink, x, .43, 0, seat, .035, seat, PAINT);
  if (woven) {
    block(sink, x + back * .2, .46, 0, .04, .4, .44, PAINT);
    for (const v of [-.21, .21]) block(sink, x, .64, v, .4, .035, .035, PAINT);
    if (near) for (const y of [.54, .64, .74]) block(sink, x + back * .178, y, 0, .006, .03, .36, SHADED);
  } else if (near) {
    for (const v of [-leg, leg]) block(sink, x + back * leg, .44, v, .03, .42, .03, PAINT);
    for (const y of [.58, .68, .78]) block(sink, x + back * leg, y, 0, .02, .06, .37, PAINT);
  } else block(sink, x + back * leg, .57, 0, .03, .28, .4, PAINT);
}

function table(sink: BackdropSink, woven: boolean, near: boolean): void {
  if (woven) block(sink, 0, .71, 0, .66, .035, .66, TOP);
  else round(sink, .715, .03, .31, STONE, near ? 14 : 6);
  block(sink, 0, .02, 0, .05, .7, .05, METAL);
  if (near) {
    for (const turn of [Math.PI / 4, -Math.PI / 4]) block(sink, 0, 0, 0, .52, .03, .05, METAL, turn);
    // A card of the day and a small lamp or vase.
    block(sink, .06, .745, .1, .1, .13, .02, PALE, .5);
    block(sink, -.08, .745, -.06, .055, .09, .055, METAL);
  }
  for (const x of [-.6, .6]) chair(sink, x, woven, near);
}

/** A board of two slates in wooden frames that lean on each other; lines of chalk too small to read. */
function board(sink: BackdropSink, near: boolean): void {
  const high = 1.02, spread = .25, at = (x: number, t: number, side: number, off = 0): Point3 => [x, high * t + .02 * off, side * (spread * (1 - t) + .015 + off * .02)];
  for (const side of [1, -1]) {
    const face = (x0: number, x1: number, t0: number, t1: number, color: Rgb, off: number): void => {
      const lie = side > 0 ? 1 : .88;
      sink.quad(at(x0 * side, t0, side, off), at(x1 * side, t0, side, off), at(x1 * side, t1, side, off), at(x0 * side, t1, side, off), color, lie);
    };
    face(-.31, .31, 0, 1, PAINT, 0);
    face(-.27, .27, .14, .95, SLATE, .3);
    // Its back, seen from the side between the two.
    sink.quad(at(.31 * side, 0, side, -.6), at(-.31 * side, 0, side, -.6), at(-.31 * side, 1, side, -.6), at(.31 * side, 1, side, -.6), WOOD, .6);
    if (!near) continue;
    face(-.16, .14, .83, .89, CHALK, .5);
    [.7, .62, .54, .46, .38, .3, .22].forEach((t, i) => {
      face(-.22, -.22 + [.26, .3, .2, .28, .24, .31, .18][i]!, t, t + .022, CHALK, .5);
      if (i % 3 !== 2) face(.14, .21, t, t + .022, CHALK, .5);
    });
  }
}

/** About how wide one piece of an awning is, in metres: a wide one has several side by side, each with its two arms. */
const PIECE = 3;
/** A piece of an awning one metre wide, hung at its case on the wall: its cloth seen from both sides, a hem in front, two arms. */
function awning(sink: BackdropSink, striped: boolean, near: boolean): void {
  const out = AWNING_REACH, drop = out * AWNING_FALL, bands = striped ? 13 : 1, hem = .2;
  for (let i = 0; i < bands; i++) {
    const x0 = i / bands - .5, x1 = (i + 1) / bands - .5, color = i % 2 ? PALE : PAINT, under: Rgb = i % 2 ? PALE : SHADED;
    sink.quad([x0, -.06, 0], [x1, -.06, 0], [x1, -.06 - drop, out], [x0, -.06 - drop, out], color);
    sink.quad([x1, -.075, 0], [x0, -.075, 0], [x0, -.075 - drop, out], [x1, -.075 - drop, out], under, .75);
    sink.quad([x0, -.06 - drop - hem, out], [x1, -.06 - drop - hem, out], [x1, -.06 - drop, out], [x0, -.06 - drop, out], color, .92);
    sink.quad([x1, -.06 - drop - hem, out - .01], [x0, -.06 - drop - hem, out - .01], [x0, -.06 - drop, out - .01], [x1, -.06 - drop, out - .01], under, .8);
  }
  block(sink, 0, -.14, .06, 1, .13, .12, METAL);
  block(sink, 0, -.1 - drop, out - .03, 1, .04, .04, METAL);
  if (near) for (const x of [-.44, .44]) beam(sink, [x, -.4, .03], [x, -.13 - drop, out - .06], .03, METAL);
}

const models = new Map<string, readonly [near: Float32Array, far: Float32Array]>();
function modelOf(name: string, build: (sink: BackdropSink, near: boolean) => void): readonly [near: Float32Array, far: Float32Array] {
  let pair = models.get(name);
  if (!pair) {
    const make = (near: boolean): Float32Array => {
      const sink = new BackdropSink(1 << 12, "berlin");
      build(sink, near);
      return sink.result();
    };
    models.set(name, (pair = [make(true), make(false)]));
  }
  return pair;
}

/** Stands a table, a board or an awning of a survey tile on the pavement. */
export function drawPavementLife(sink: BackdropSink, { kind, at: [x, z], yaw, detail }: SurveyObject): void {
  const place = { scale: 1 / CITY_UNIT, yaw, look: "detailed", rigid: true } as const;
  if (kind === "awning") {
    const { cloth, striped, wide, high } = unpackAwning(detail), [near, far] = modelOf("awning" + striped, (own, close) => awning(own, striped, close)), [, r = 0, g = 0, b = 0] = AWNING_CLOTHS[cloth] ?? AWNING_CLOTHS[0];
    const pieces = Math.max(1, Math.round(wide / PIECE)), step = wide / pieces;
    for (let i = 0; i < pieces; i++) {
      const along = (i + .5 - pieces / 2) * step / CITY_UNIT;
      sink.props.push({ ...place, near, mid: near, far, at: [x + Math.cos(yaw) * along, WALK_Y + high / CITY_UNIT, z + Math.sin(yaw) * along], ink: [r, g, b], widthScale: step });
    }
    return;
  }
  const { look, closes } = unpackSeats(detail), woven = look % 2 === 1, menu = kind === "menu";
  const [near, far] = menu ? modelOf("board", board) : modelOf("table" + woven, (own, close) => table(own, woven, close));
  sink.props.push({ ...place, near, far, at: [x, WALK_Y, z], ink: (menu ? FRAMES[look % FRAMES.length] : CHAIRS[look]) ?? METAL, closes });
}
