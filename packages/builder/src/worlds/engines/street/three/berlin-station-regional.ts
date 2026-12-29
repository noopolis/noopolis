// What stands on the two long-distance platforms of Friedrichstraße, where the station's own pictures show it: catenary
// masts, the sign frames at the stairs, the clocks between two boards, the lifts and the name board. Metres in the
// station's frame, heights above the rail head.
import { PLATFORM_OVER_TRACK } from "../layout/city-map-levels.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { rgb, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { beam, block } from "./city-detail-parts.ts";
import { metres, stationFrame, stationPoint, stationYaw } from "./berlin-friedrichstrasse.ts";

const FLOOR = PLATFORM_OVER_TRACK * CITY_UNIT;
const MAST = rgb("#7d8286"), ALU = rgb("#9aa0a3"), DARK = rgb("#24292e"), CASE = rgb("#3b4147"), BLUE = rgb("#17325c"), GLASS = rgb("#687c8a"), CREAM = rgb("#e9e2bf");

interface Island { masts: readonly Point2[]; frame: { u: number; board: Point2; sides: readonly Point2[] }; clock: Point2; lift: readonly [u0: number, u1: number, v0: number, v1: number]; posts: readonly (readonly [u: number, v: number, top: number])[]; name?: Point2 }
/** Platforms 4/3 and 2/1. */
export const REGIONAL_ISLANDS: readonly [Island, Island] = [
  { masts: [[-38.7, 24.2], [-4.8, 23.95], [33, 22.6]], frame: { u: -8.2, board: [25.25, 28.6], sides: [[24, 24.95], [28.75, 29.85]] }, clock: [2.7, 26.5], lift: [-41.2, -38.9, 25.6, 27.5], posts: [[-30.8, 26.45, 4.7], [-7, 25.35, 4]], name: [-25.5, 26.95] },
  { masts: [[-45.6, 41.6], [-8.5, 43.6], [-9.7, 47.55], [24.9, 40]], frame: { u: -14.1, board: [42, 47.1], sides: [[40.4, 41.9], [47.2, 47.8]] }, clock: [-1.9, 45.1], lift: [-42, -39.7, 43.3, 45.3], posts: [[-14, 41.6, 4]] },
];

/** A box between two places along the station and two across it, standing from `h0` to `h1`. */
function box(sink: BackdropSink, [u0, u1]: Point2, [v0, v1]: Point2, h0: number, h1: number, color: Rgb): void {
  const [x, y, z] = stationPoint((u0 + u1) / 2, (v0 + v1) / 2, h0);
  block(sink, x, y, z, metres(u1 - u0), metres(h1 - h0), metres(v1 - v0), color, stationYaw);
  const at = (u: number, v: number): Point3 => stationPoint(u, v, h0);
  if (h0 > FLOOR + 0.5) sink.quad(at(u0, v0), at(u1, v0), at(u1, v1), at(u0, v1), color, 0.6);
}
const about = (at: number, half: number): Point2 => [at - half, at + half];
const post = (sink: BackdropSink, u: number, v: number, half: number, top: number, color: Rgb): void => box(sink, about(u, half), about(v, half), FLOOR, top, color);

/** The masts next to one track inside the hall: how far across they stand, by their place along it. */
export const mastsBy = (v: number): readonly Point2[] => REGIONAL_ISLANDS.flatMap(({ masts }) => masts.filter(([, at]) => Math.abs(at - v) < 9));

function signFrame(sink: BackdropSink, { u, board, sides }: Island["frame"]): void {
  for (const v of board) post(sink, u, v, 0.07, 3.94, ALU);
  box(sink, about(u, 0.09), [board[0] - 0.07, board[1] + 0.07], 3.8, 3.94, ALU);
  box(sink, about(u, 0.06), [board[0] + 0.08, board[1] - 0.08], 3.09, 3.79, BLUE);
  for (const [v0, v1] of sides) box(sink, about(u, 0.05), [v0, v1], 3.15, 3.7, BLUE);
}

function twinBoards(sink: BackdropSink, [u, v]: Point2): void {
  post(sink, u, v, 0.13, 4.05, MAST);
  for (const side of [-1, 1]) {
    const near = v + side * 0.66, far = v + side * 2.2;
    box(sink, about(u, 0.14), side < 0 ? [far, near] : [near, far], 3.09, 3.86, CASE);
    beam(sink, stationPoint(u, v, 3.95), stationPoint(u, far, 3.95), metres(0.08), MAST);
  }
  // The clock's drum.
  const at = (k: number, r: number, du: number): Point3 => stationPoint(u + du, v + r * Math.sin(k * Math.PI / 12), 4.49 + r * Math.cos(k * Math.PI / 12));
  for (let k = 0; k < 24; k++) {
    sink.quad(at(k, 0.45, -0.1), at(k + 1, 0.45, -0.1), at(k + 1, 0.45, 0.1), at(k, 0.45, 0.1), DARK);
    for (const du of [-0.1, 0.1]) sink.triangle(stationPoint(u + du, v, 4.49), at(k, 0.45, du), at(k + 1, 0.45, du), CREAM);
  }
}

function lift(sink: BackdropSink, [u0, u1, v0, v1]: Island["lift"]): void {
  box(sink, [u0 + 0.05, u1 - 0.05], [v0 + 0.05, v1 - 0.05], FLOOR, 3.14, GLASS);
  for (const u of [u0 + 0.06, u1 - 0.06]) for (const v of [v0 + 0.06, (v0 + v1) / 2, v1 - 0.06]) post(sink, u, v, 0.06, 3.14, DARK);
  box(sink, [u0, u1], [v0, v1], 3.14, 3.78, DARK);
}

/** Whether the stair around this place has the station's large name board beside it. */
export const hasNameBoard = (place: Point2): boolean => {
  const [u, v] = stationFrame(place);
  return REGIONAL_ISLANDS.some(({ name }) => name && Math.abs(name[0] - u) < 8 && Math.abs(name[1] - v) < 3);
};

/** Draws the masts, sign frames, clocks and lifts of both long-distance platforms that belong to one mapped platform. */
export function regionalIsland(sink: BackdropSink, { masts, frame, clock, lift: shaft, posts, name }: Island): void {
  for (const [u, v] of masts) {
    post(sink, u, v, 0.16, 9.6, MAST);
    post(sink, u - 0.1, v + 0.42, 0.07, 9.2, MAST);
  }
  for (const [u, v, top] of posts) post(sink, u, v, 0.08, top, MAST);
  signFrame(sink, frame);
  twinBoards(sink, clock);
  lift(sink, shaft);
  if (!name) return;
  post(sink, ...name, 0.1, 3.3, MAST);
  box(sink, [name[0] - 1.4, name[0] + 1.6], [name[1] - 0.26, name[1] - 0.12], 2.98, 3.42, BLUE);
}
