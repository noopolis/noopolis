// A new house whose front is mostly wall, as a street photo shows it (layout/surveyed-fronts.ts): windows deep in the
// stone and loggias, open boxes with a glass rail, over a ground floor of narrow tall windows. The facade shader would
// draw one window a column, so this front is built: the wall round each opening, its sides, and the pane behind.
import { CITY_UNIT } from "@noopolis/model";
import { FacadeStyle, wallShade } from "../../../shared/three/index.ts";
import { NARROWEST } from "../layout/facade-bays.ts";
import { Front, frontOf, hasPart, SHADER_GRID } from "../layout/surveyed-fronts.ts";
import { quads, type Spot } from "./city-backdrop-arch.ts";
import { facadeWall } from "./city-backdrop-facades.ts";
import { at, frameOf, type Frame } from "./city-backdrop-front-frame.ts";
import { rgb, type BackdropSink, type FacadeSink } from "./city-backdrop-sink.ts";
import type { WallShell } from "./city-backdrop-wall-pieces.ts";
import type { ExposedEdge } from "./city-backdrop-zakkyo.ts";

const m = (metres: number): number => metres / CITY_UNIT;
// An upright solid part takes the colour of its house, unless it is very light or very dark
// (shared/three/house-color-chunks.ts applyHouseGableWall): the glass is light enough and its bar dark enough.
const RAIL = rgb("#94b5c6"), RAIL_TOP = rgb("#222526"), SLAB = rgb("#cfccc4");
const REVEAL = m(0.3), LOGGIA = m(1.4), RAIL_HEIGHT = m(1.05), BOW = m(0.9), BOW_STEPS = 6;

/** An opening of a window column: its two sides as shares of the column, and how far its foot and head stand from the
 *  floor under it and from the one over it. */
interface Opening { from: number; to: number; foot: number; head: number; box?: "straight" | "bow" }
interface Pattern { ground: readonly Opening[]; upper: readonly Opening[]; last?: readonly Opening[]; base?: number }
const window = (from: number, to: number, foot = m(0.25), head = m(0.65)): Opening => ({ from, to, foot, head });
const box = (from: number, to: number, kind: "straight" | "bow" = "straight"): Opening => ({ from, to, foot: m(0.3), head: m(0.5), box: kind });
/** Tall windows, and a loggia at the corner. */
const BOXES: Pattern = { ground: [window(0.24, 0.76, m(0.7), m(0.6))], upper: [window(0.19, 0.81, m(0.35), m(0.55))], last: [box(0.16, 0.84)] };
const BOWS: Pattern = { ground: [window(0.22, 0.35, m(0.05), m(0.35)), window(0.44, 0.78, m(0.05), m(0.7))], upper: [window(0.22, 0.35, m(0.1), m(0.35)), box(0.4, 0.86, "bow")] };
/** The long sides of the same house: tall narrow windows, four in a group. */
const FOURS: Pattern = { ground: [0.09, 0.31, 0.53, 0.75].map((s) => window(s, s + 0.13, m(0.1), m(0.8))), upper: [0.09, 0.31, 0.53, 0.75].map((s) => window(s, s + 0.13, m(0.15), m(0.8))) };
const ROWS: Pattern = { ground: [window(0.24, 0.76, m(0.1), m(0.9))], upper: [window(0.27, 0.73)], last: [box(0.08, 0.94)], base: 0.3 };

const patternOf = (front: number, length: number): Pattern => hasPart(front, Front.balconies) ? (length > m(30) ? FOURS : BOWS) : hasPart(front, Front.last) ? ROWS : BOXES;
/** Whether a house's open sides are built here, and not drawn by the facade shader. */
export const isOpenFront = (shell: { front?: number }): boolean => frontOf(shell.front ?? 0) === Front.open;

export function drawOpenFront(sink: BackdropSink, facades: FacadeSink, shell: WallShell, exposed: readonly ExposedEdge[], under: number | ((front: ExposedEdge) => number)): void {
  const { ground, storey } = shell.grid ?? SHADER_GRID, target = shell.grid?.bay ?? m(3.6);
  for (const e of exposed) {
    const pattern = patternOf(shell.front ?? 0, e.length);
    const f = frameOf(e), eave = typeof under === "number" ? under : under(e), count = Math.round(e.length / target), bay = e.length / Math.max(1, count);
    const wall = (a: Spot, b: Spot, c: Spot, d: Spot, light: number): void => quads(facades, shell, f, wallShade(light / f.light))(a, b, c, d, f.light), rows = Math.max(0, Math.floor((eave - shell.floor - ground - m(0.3)) / storey));
    const strip = (s0: number, s1: number, y0: number, y1: number, light = f.light): void => {
      if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) wall([s0, 0, y0], [s1, 0, y0], [s1, 0, y1], [s0, 0, y1], light);
    };
    let y = shell.floor;
    for (let row = 0; row <= rows && count > 0; row++) {
      const top = Math.min(eave, y + (row ? storey : ground)), light = f.light * (row ? 1 : pattern.base ?? 1);
      if (top - y < m(2.4)) break;
      let s = 0;
      for (let c = 0; c < count; c++) for (const o of row ? (c === count - 1 && pattern.last) || pattern.upper : pattern.ground) {
        const s0 = (c + o.from) * bay, s1 = (c + o.to) * bay, y0 = y + o.foot, y1 = top - o.head;
        strip(s, s0, y, top, light);
        strip(s0, s1, y, y0, light);
        strip(s0, s1, y1, top, light);
        opening({ sink, facades, shell, f, wall }, { s0, s1, y0, y1 }, o.box, light, c + row * 41 + e.index * 7);
        s = s1;
      }
      strip(s, e.length, y, top, light);
      y = top;
    }
    strip(0, e.length, y, eave);
  }
}

interface Tools { sink: BackdropSink; facades: FacadeSink; shell: WallShell; f: Frame; wall: (a: Spot, b: Spot, c: Spot, d: Spot, light: number) => void }
interface Hole { s0: number; s1: number; y0: number; y1: number }

function opening({ sink, facades, shell, f, wall }: Tools, { s0, s1, y0, y1 }: Hole, kind: Opening["box"], light: number, column: number): void {
  const back = kind ? -LOGGIA : -REVEAL, side = kind ? 0.62 : 0.82, door = kind ? s0 + (s1 - s0) * 0.42 : s0;
  for (const s of [s0, s1]) wall([s, 0, y0], [s, back, y0], [s, back, y1], [s, 0, y1], light * side);
  wall([s0, 0, y1], [s1, 0, y1], [s1, back, y1], [s0, back, y1], light * (kind ? 0.5 : 0.62));
  wall([s0, 0, y0], [s1, 0, y0], [s1, back, y0], [s0, back, y0], light * (kind ? 0.72 : 0.95));
  if (kind) wall([s0, back, y0], [door, back, y0], [door, back, y1], [s0, back, y1], light * 0.6);
  pane(facades, shell, f, { s0: door, s1, y0, y1 }, back, column);
  if (kind === "straight") {
    sink.quad(at(f, s0, -0.03, y0), at(f, s1, -0.03, y0), at(f, s1, -0.03, y0 + RAIL_HEIGHT), at(f, s0, -0.03, y0 + RAIL_HEIGHT), RAIL, 1);
    sink.quad(at(f, s0, -0.03, y0 + RAIL_HEIGHT), at(f, s1, -0.03, y0 + RAIL_HEIGHT), at(f, s1, -0.03, y0 + RAIL_HEIGHT + 0.02), at(f, s0, -0.03, y0 + RAIL_HEIGHT + 0.02), RAIL_TOP, 0.95);
  } else if (kind) bow(sink, f, s0, s1, y0);
}

/** A balcony that stands out in a flat curve: its slab and its glass rail. */
function bow(sink: BackdropSink, f: Frame, s0: number, s1: number, y: number): void {
  const half = (s1 - s0) / 2, mid = (s0 + s1) / 2;
  const point = (i: number): [number, number] => [mid - half * 1.06 * Math.cos(Math.PI * i / BOW_STEPS), BOW * Math.sin(Math.PI * i / BOW_STEPS)];
  for (let i = 0; i < BOW_STEPS; i++) {
    const [p, po] = point(i), [r, ro] = point(i + 1), light = f.light * (0.86 + 0.14 * Math.sin(Math.PI * (i + 0.5) / BOW_STEPS));
    sink.quad(at(f, p, 0, y), at(f, r, 0, y), at(f, r, ro, y), at(f, p, po, y), SLAB, 1);
    sink.quad(at(f, r, 0, y - m(0.2)), at(f, p, 0, y - m(0.2)), at(f, p, po, y - m(0.2)), at(f, r, ro, y - m(0.2)), SLAB, 0.6);
    sink.quad(at(f, p, po, y - m(0.2)), at(f, r, ro, y - m(0.2)), at(f, r, ro, y), at(f, p, po, y), SLAB, light);
    sink.quad(at(f, p, po, y), at(f, r, ro, y), at(f, r, ro, y + RAIL_HEIGHT), at(f, p, po, y + RAIL_HEIGHT), RAIL, 1);
    sink.quad(at(f, r, ro, y), at(f, p, po, y), at(f, p, po, y + RAIL_HEIGHT), at(f, r, ro, y + RAIL_HEIGHT), RAIL, 1);
  }
}

/** The glass of an opening: the middle of one tall window of the facade shader, with its room and its lamp at night. */
function pane(facades: FacadeSink, shell: WallShell, f: Frame, { s0, s1, y0, y1 }: Hole, out: number, column: number): void {
  const wide = Math.max(NARROWEST, (s1 - s0) / 0.84), { code } = facadeWall(FacadeStyle.curtain, shell.seed, wide, shell.area, f.light, false, wide);
  const u = (s: number): number => column + 0.5 + (s - (s0 + s1) / 2) / wide, foot = SHADER_GRID.ground + 0.24, tall = 0.8;
  const spots = [[s0, y0], [s1, y0], [s1, y1], [s0, y0], [s1, y1], [s0, y1]] as const;
  for (const [s, y] of spots) facades.vertex(...at(f, s, out, y), shell.wall, f.light * 0.8, u(s), foot + tall * (y - y0) / (y1 - y0), 40, code);
}
