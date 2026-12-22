// Real Berlin Friedrichstraße platform 5/6 center-spine anchor positions,
// overhead Ausgang directional signs and stair wind-screens. Sculpted benches,
// bins, vitrines, ad boards, track signs and round-pole station name signs live in berlin-platform-props.ts.
import type { MapCover } from "../layout/city-map-data.ts";
import { rgb, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { block } from "./city-detail-parts.ts";
import { metres, stationPoint, stationYaw } from "./berlin-friedrichstrasse.ts";
import { analyzePlatformHole, localHolePoint } from "./city-platform-openings.ts";

const STEEL_DARK = rgb("#3f464a"), IRON = rgb("#282e31");
const DB_BLUE = rgb("#17325c");
const SIGN_GLOW: Rgb = [0.92, 0.94, -1.96];
const GLASS_TINT = rgb("#687c8a");
const U_TEAL = rgb("#1c8d7a"), BUS_PURPLE = rgb("#9b2d86"), TRAM_ORANGE = rgb("#d45324");

/** Station-axis u positions of the large round-pole dark-blue Berlin Friedrichstraße name signs. */
export const TWIN_POST_SIGN_US = [-22.5, 16.5, 34.5] as const;
/** Station-axis u positions of the overhead Ausgang directional signs right outside stairwell lips. */
export const EXIT_SIGN_US = [-43.8, -15.8, 24.4] as const;
export const SPINE_V = 6.75;
/** Platform (u, v) positions of the steel wire-mesh DB benches (shared with waiting bench sitters and sculpted props). */
export const PLATFORM_BENCH_SPOTS: readonly (readonly [number, number])[] = [
  [-40.5, 6.75], [-29.8, 6.75], [-21.5, 9.15], [26.8, 6.75], [36.5, 6.75],
];
/** Platform (u, v) positions of the curved-lid stainless DB bins. */
export const PLATFORM_BIN_SPOTS: readonly (readonly [number, number])[] = [
  [-37.0, SPINE_V], [-28.0, SPINE_V], [-18.2, 9.15], [25.2, SPINE_V], [39.5, SPINE_V],
];
/** Platform (u, v) positions of the grey-steel Information cases. */
export const PLATFORM_VITRINE_SPOTS: readonly (readonly [number, number])[] = [
  [-32.0, SPINE_V], [-15.8, 9.15], [33.0, SPINE_V],
];

function platPoint(u: number, v: number, platY: number, hMetres = 0): Point3 {
  const [x, , z] = stationPoint(u, v, 0);
  return [x, platY + metres(hMetres), z];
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

/** Draws authentic Berlin Friedrichstraße overhead Ausgang signs and stair wind-screens (sculpted furniture and round-pole signs are instanced props). */
export function drawFriedrichstrasseFurniture(sink: BackdropSink, cover: MapCover, platY: number): void {
  // Keep the main foreground boarding corridor (x in -315..-307) completely clear.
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
