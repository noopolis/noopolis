// Real Berlin Friedrichstraße platform 5/6 center-spine furniture and signage:
// twin-post station sign frames, slatted DB benches, 4-compartment recycling bins,
// backlit timetable and poster vitrines, glass stair wind-screens and exit signs.
import type { MapCover } from "../layout/city-map-data.ts";
import { pointInRing } from "../layout/city-map-plane.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { rgb, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { block } from "./city-detail-parts.ts";
import { metres, stationPoint, stationYaw } from "./berlin-friedrichstrasse.ts";
import { analyzePlatformHole, localHolePoint } from "./city-platform-openings.ts";

const STEEL = rgb("#9ea5a8"), STEEL_DARK = rgb("#3f464a"), IRON = rgb("#282e31");
const DB_BLUE = rgb("#0d2856");
const SIGN_GLOW: Rgb = [0.92, 0.94, -1.96];
const TIMETABLE_BG: Rgb = [0.95, 0.90, -1.62];
const PAPER_WHITE: Rgb = [0.94, 0.94, -1.90];
const BENCH_SLAT = rgb("#b7bcc0"), BENCH_BACK = rgb("#a6acb0");
const BIN_YELLOW = rgb("#d8b030"), BIN_BLUE = rgb("#225ea8"), BIN_GREEN = rgb("#2e7d47"), BIN_GREY = rgb("#64696c");
const POSTER_TEAL = rgb("#246874"), POSTER_CORAL = rgb("#c45842"), POSTER_SAND = rgb("#dfd2b8");
const GLASS_TINT = rgb("#687c8a");
const U_TEAL = rgb("#1c8d7a"), BUS_PURPLE = rgb("#9b2d86"), TRAM_ORANGE = rgb("#d45324");

/** Station-axis u positions of the twin-post backlit Berlin Friedrichstraße signs. */
export const TWIN_POST_SIGN_US = [-34.5, 28.5, 47.5] as const;
/** Station-axis u positions of the overhead Ausgang directional signs right outside stairwell lips. */
export const EXIT_SIGN_US = [-43.8, -15.8, 24.4] as const;
/** Platform (u, v) positions of the curved slatted DB benches (shared with waiting bench sitters). */
export const PLATFORM_BENCH_SPOTS: readonly (readonly [number, number])[] = [
  [-40.5, 6.75], [-29.8, 6.75], [-21.5, 9.15], [26.8, 6.75], [36.5, 6.75],
];
export const SPINE_V = 6.75;

function platPoint(u: number, v: number, platY: number, hMetres = 0): Point3 {
  const [x, , z] = stationPoint(u, v, 0);
  return [x, platY + metres(hMetres), z];
}

function isClearDeck(cover: MapCover, u: number, v: number, margin = 1.0): boolean {
  const [outer, ...wells] = cover.rings;
  for (const du of [-margin, 0, margin]) {
    for (const dv of [-0.55, 0, 0.55]) {
      const [x, , z] = stationPoint(u + du, v + dv, 0);
      const pt: Point2 = [x, z];
      if (!pointInRing(pt, outer!)) return false;
      if (wells.some((w) => pointInRing(pt, w))) return false;
    }
  }
  return true;
}

// Iconic twin-post backlit DB "Berlin Friedrichstraße" sign frame (crisp typography added in station-departure-board.ts).
function twinPostSign(sink: BackdropSink, u: number, v: number, platY: number): void {
  const postH = 2.25, boardW = 2.48, boardH = 0.44, boardD = 0.14;
  for (const du of [-0.14, 0.14]) {
    const [px, py, pz] = platPoint(u + du, v, platY, 0);
    block(sink, px, py, pz, metres(0.065), metres(postH), metres(0.065), STEEL, stationYaw);
  }
  const [bx, by, bz] = platPoint(u, v, platY, postH);
  block(sink, bx, by, bz, metres(boardW), metres(boardH), metres(boardD), DB_BLUE, stationYaw);
  for (const side of [-1, 1] as const) {
    const dv = side * (boardD / 2 + 0.005);
    sink.quad(
      platPoint(u - boardW * 0.46, v + dv, platY, postH + 0.36), platPoint(u + boardW * 0.46, v + dv, platY, postH + 0.36),
      platPoint(u + boardW * 0.46, v + dv, platY, postH + 0.39), platPoint(u - boardW * 0.46, v + dv, platY, postH + 0.39), SIGN_GLOW,
    );
  }
}

// Curved silver-grey slatted DB platform bench with dark divider armrests.
function platformBench(sink: BackdropSink, u: number, v: number, platY: number): void {
  const len = 2.15, depth = 0.52;
  const [cx, cy, cz] = platPoint(u, v, platY, 0);
  for (const du of [-0.74, 0.74]) {
    const [lx, , lz] = platPoint(u + du, v, platY, 0);
    block(sink, lx, cy, lz, metres(0.075), metres(0.44), metres(depth * 0.8), STEEL_DARK, stationYaw);
  }
  block(sink, cx, cy + metres(0.44), cz, metres(len), metres(0.045), metres(depth), BENCH_SLAT, stationYaw);
  const [bx, , bz] = platPoint(u, v + 0.22, platY, 0);
  block(sink, bx, cy + metres(0.48), bz, metres(len), metres(0.40), metres(0.045), BENCH_BACK, stationYaw);
  for (const du of [-1.02, 0, 1.02]) {
    sink.quad(
      platPoint(u + du, v - 0.22, platY, 0.48), platPoint(u + du, v + 0.22, platY, 0.48),
      platPoint(u + du, v + 0.22, platY, 0.66), platPoint(u + du, v - 0.22, platY, 0.66), IRON,
    );
  }
}

// DB 4-compartment stainless-steel recycling bin with color-coded chute headers.
function recyclingBin(sink: BackdropSink, u: number, v: number, platY: number): void {
  const w = 1.04, h = 1.04, d = 0.44;
  const [cx, cy, cz] = platPoint(u, v, platY, 0);
  block(sink, cx, cy, cz, metres(w), metres(h), metres(d), STEEL, stationYaw);
  const colors: readonly Rgb[] = [BIN_YELLOW, BIN_BLUE, BIN_GREY, BIN_GREEN];
  for (const side of [-1, 1] as const) {
    const dv = side * (d / 2 + 0.008);
    for (let i = 0; i < 4; i++) {
      const u0 = -w * 0.48 + i * (w * 0.24), u1 = u0 + w * 0.21;
      sink.quad(platPoint(u + u0, v + dv, platY, 0.84), platPoint(u + u1, v + dv, platY, 0.84),
        platPoint(u + u1, v + dv, platY, 0.96), platPoint(u + u0, v + dv, platY, 0.96), colors[i]!);
      sink.quad(platPoint(u + u0 + 0.02, v + dv, platY, 0.66), platPoint(u + u1 - 0.02, v + dv, platY, 0.66),
        platPoint(u + u1 - 0.02, v + dv, platY, 0.80), platPoint(u + u0 + 0.02, v + dv, platY, 0.80), IRON);
    }
  }
}

// Backlit freestanding stainless timetable vitrine (Fahrplan) and poster display case.
function infoVitrine(sink: BackdropSink, u: number, v: number, platY: number): void {
  const w = 1.62, h = 1.82, base = 0.36, d = 0.16;
  for (const du of [-0.68, 0.68]) {
    const [px, py, pz] = platPoint(u + du, v, platY, 0);
    block(sink, px, py, pz, metres(0.065), metres(base), metres(0.065), STEEL_DARK, stationYaw);
  }
  const [cx, cy, cz] = platPoint(u, v, platY, base);
  block(sink, cx, cy, cz, metres(w), metres(h), metres(d), STEEL_DARK, stationYaw);
  const q = (u0: number, u1: number, h0: number, h1: number, dv: number, col: Rgb) => {
    sink.quad(
      platPoint(u + u0, v + dv, platY, base + h0), platPoint(u + u1, v + dv, platY, base + h0),
      platPoint(u + u1, v + dv, platY, base + h1), platPoint(u + u0, v + dv, platY, base + h1), col,
    );
  };
  const fn = -(d / 2 + 0.008), fs = d / 2 + 0.008;
  // North face (-v): backlit yellow/white DB Fahrplan timetable columns.
  q(-0.74, 0.74, 0.08, 1.74, fn, PAPER_WHITE);
  q(-0.68, -0.04, 0.16, 1.56, fn - 0.003, TIMETABLE_BG);
  q(0.04, 0.68, 0.16, 1.56, fn - 0.003, TIMETABLE_BG);
  q(-0.72, 0.72, 1.60, 1.72, fn - 0.003, DB_BLUE);
  // South face (+v): geometric color-block poster panel (no commercial logos).
  q(-0.74, 0.74, 0.08, 1.74, fs, POSTER_SAND);
  q(-0.66, 0.66, 0.92, 1.64, fs + 0.003, POSTER_TEAL);
  q(-0.66, 0.18, 0.20, 0.86, fs + 0.003, POSTER_CORAL);
  q(0.24, 0.66, 0.20, 0.86, fs + 0.003, DB_BLUE);
}

// Overhead blue "Ausgang" stair/exit directional sign frame with transit mode badges (vector lettering added in station-departure-board.ts).
function exitSign(sink: BackdropSink, u: number, v: number, platY: number): void {
  const h = 3.60, w = 2.02, bh = 0.44, bd = 0.13;
  const [bx, by, bz] = platPoint(u, v, platY, h);
  block(sink, bx, by, bz, metres(bd), metres(bh), metres(w), DB_BLUE, stationYaw);
  for (const dv of [-0.62, 0.62]) {
    sink.quad(
      platPoint(u - 0.014, v + dv, platY, h + bh), platPoint(u + 0.014, v + dv, platY, h + bh),
      platPoint(u + 0.014, v + dv, platY, h + bh + 2.2), platPoint(u - 0.014, v + dv, platY, h + bh + 2.2), IRON,
    );
  }
  for (const side of [-1, 1] as const) {
    const du = side * (bd / 2 + 0.006), s = -side;
    const q = (v0: number, v1: number, y0: number, y1: number, col: Rgb) => {
      sink.quad(
        platPoint(u + du, v + v0, platY, h + y0), platPoint(u + du, v + v1, platY, h + y0),
        platPoint(u + du, v + v1, platY, h + y1), platPoint(u + du, v + v0, platY, h + y1), col,
      );
    };
    // Right-hand white badge strip carrying U-Bahn, Bus and Tram icons (matches Friedrichstraße photo).
    q(s * 0.24, s * 0.94, 0.22, 0.38, SIGN_GLOW);
    q(s * 0.30, s * 0.47, 0.24, 0.36, U_TEAL);
    q(s * 0.51, s * 0.68, 0.24, 0.36, BUS_PURPLE);
    q(s * 0.72, s * 0.89, 0.24, 0.36, TRAM_ORANGE);
    // Clean white upward chevron arrow glyph on the left side.
    q(s * -0.82, s * -0.77, 0.09, 0.30, SIGN_GLOW);
    sink.quad(
      platPoint(u + du, v + s * -0.89, platY, h + 0.23), platPoint(u + du, v + s * -0.795, platY, h + 0.34),
      platPoint(u + du, v + s * -0.795, platY, h + 0.28), platPoint(u + du, v + s * -0.85, platY, h + 0.20), SIGN_GLOW,
    );
    sink.quad(
      platPoint(u + du, v + s * -0.70, platY, h + 0.23), platPoint(u + du, v + s * -0.74, platY, h + 0.20),
      platPoint(u + du, v + s * -0.795, platY, h + 0.28), platPoint(u + du, v + s * -0.795, platY, h + 0.34), SIGN_GLOW,
    );
  }
}

/** Draws authentic Berlin Friedrichstraße center-spine furniture, signs, vitrines and stair wind-screens. */
export function drawFriedrichstrasseFurniture(sink: BackdropSink, cover: MapCover, platY: number): void {
  // Keep the main foreground boarding corridor (x in -315..-307) completely clear.
  for (const u of TWIN_POST_SIGN_US) {
    if (isClearDeck(cover, u, SPINE_V)) twinPostSign(sink, u, SPINE_V, platY);
  }
  for (const [u, v] of PLATFORM_BENCH_SPOTS) {
    if (isClearDeck(cover, u, v, 0.85)) platformBench(sink, u, v, platY);
  }
  for (const [u, v] of [[-37.0, SPINE_V], [-28.0, SPINE_V], [-18.2, 9.15], [25.2, SPINE_V], [39.5, SPINE_V]] as const) {
    if (isClearDeck(cover, u, v, 0.55)) recyclingBin(sink, u, v, platY);
  }
  for (const [u, v] of [[-32.0, SPINE_V], [-15.8, 9.15], [33.0, SPINE_V]] as const) {
    if (isClearDeck(cover, u, v, 0.75)) infoVitrine(sink, u, v, platY);
  }
  // Overhead Ausgang directional signs mounted directly over stairwell entrances (h = 3.60 m).
  for (const u of EXIT_SIGN_US) {
    exitSign(sink, u, SPINE_V, platY);
  }
  // Tall stainless-framed glass wind-screen shields at the closed heads of the stairwells.
  for (const ring of cover.rings.slice(1)) {
    const frame = analyzePlatformHole(ring);
    if (!frame || frame.kind !== "stair" || frame.length < 3) continue;
    const uEnd = -frame.entrySign * (frame.length / 2 + 0.02);
    const yaw = Math.atan2(frame.n[1], frame.n[0]);
    const panelW = Math.min(frame.width * 0.88, metres(2.4));
    const [cx, , cz] = localHolePoint(frame, uEnd, 0, platY);
    if (cx > -315 && cx < -307) continue;
    block(sink, cx, platY + metres(1.06), cz, panelW, metres(1.04), metres(0.028), GLASS_TINT, yaw);
    block(sink, cx, platY + metres(2.10), cz, panelW + metres(0.04), metres(0.035), metres(0.042), STEEL_DARK, yaw);
  }
}
