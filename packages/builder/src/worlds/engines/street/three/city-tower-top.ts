// The upper part of a church tower as photos show it, in square stages one over the other: set-back stone storeys with
// louvres behind their columns, moulded cornices, a curved copper hood and lantern, and a gilt ball and vane.
import type { Point2 } from "../../../shared/layout/index.ts";
import { RoofCover } from "../../../shared/three/index.ts";
import type { TowerLevel } from "../layout/city-map-buildings.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { rgb, wallLight, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";

/** The light stone of such a tower's walls. */
export const TOWER_STONE = rgb("#b7aa92");
const PAINT: Readonly<Record<TowerLevel["made"], Rgb>> = { stone: TOWER_STONE, open: TOWER_STONE, copper: rgb("#7fb09b"), gilt: rgb("#cfa23c") };
const COLUMN = rgb("#6f665a"), LOUVRE = rgb("#35322e");
// A storey's columns stand on its outline, its wall behind them: shares of its half width.
const CORE = 0.84, COLUMNS = [-0.93, -0.47, 0.47, 0.93], COLUMN_HALF = 0.075, OPENING = 0.24;

/** The stages over (x, z), square to the unit direction `u`. */
export function drawTowerTop(sink: BackdropSink, x: number, z: number, [ux, uz]: Point2, levels: readonly TowerLevel[]): void {
  const at = (a: number, b: number, y: number): Point3 => [x + a * ux - b * uz, GROUND_Y + y, z + a * uz + b * ux];
  // One upright or sloping face on each of the four sides, from `low` to `high`, `out` of the middle and `from` to `to` along it.
  const sides = (low: number, high: number, out: readonly [number, number], from: readonly [number, number], to: readonly [number, number], color: Rgb, copper = false): void => {
    for (const [nx, nz] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) {
      const on = (o: number, along: number, y: number): Point3 => at(nx * o - nz * along, nz * o + nx * along, y);
      const wx = nx * ux - nz * uz, wz = nx * uz + nz * ux, run = out[0] - out[1], up = Math.abs(run) / Math.hypot(run, high - low || 1e-6);
      const steep = Math.min(6, (high - low) / Math.max(0.05, run));
      sink.quad(on(out[0], from[0], low), on(out[0], to[0], low), on(out[1], to[1], high), on(out[1], from[1], high), color,
        run < 0 ? 0.62 : up + (1 - up) * wallLight(wx, wz), copper ? { cover: RoofCover.zinc, gx: -wx * steep, gz: -wz * steep } : undefined);
    }
  };
  for (let i = 0; i + 1 < levels.length; i++) {
    const { height: low, half, made } = levels[i]!, { height: high, half: next } = levels[i + 1]!;
    if (made !== "open") { sides(low, high, [half, next], [-half, -next], [half, next], PAINT[made], made === "copper"); continue; }
    const core = half * CORE, wide = half * COLUMN_HALF, sill = low + (high - low) * 0.12, head = low + (high - low) * 0.8, open = half * OPENING;
    sides(low, high, [core, core], [-core, -core], [core, core], TOWER_STONE);
    sides(sill, head, [core + 0.02, core + 0.02], [-open, -open], [open, open], LOUVRE);
    for (const place of COLUMNS) {
      const [a, b] = [place * half - wide, place * half + wide];
      sides(low, high, [half, half], [a, a], [b, b], COLUMN);
      // Its two cheeks, back to the wall.
      for (const [nx, nz] of [[1, 0], [0, 1], [-1, 0], [0, -1]] as const) for (const [side, k] of [[a, -1], [b, 1]] as const) {
        const on = (o: number, y: number): Point3 => at(nx * o - nz * side, nz * o + nx * side, y), cheek = [on(core, low), on(half, low), on(half, high), on(core, high)] as const;
        const [p, q, r, s] = k > 0 ? [cheek[1], cheek[0], cheek[3], cheek[2]] : cheek;
        sink.quad(p, q, r, s, COLUMN, 0.8);
      }
    }
    // The floor its columns stand on, and the underside of the cornice over them.
    sides(low, low, [half, core], [-half, -core], [half, core], TOWER_STONE);
    sides(high, high, [core, next], [-core, -next], [core, next], TOWER_STONE);
  }
}
