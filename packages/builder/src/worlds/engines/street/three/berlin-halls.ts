// The train halls of Alexanderplatz and Hackescher Markt in the detailed look: an iron vault on two glazed walls over
// the mapped outline, open at both ends above the trains. Heights are metres over the rails, from the city's height survey;
// Alexanderplatz has the sizes of its near model.
import { renderLook } from "../../../core/index.ts";
import type { CityMap, MapCover } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { VIADUCT_TRACK_Y } from "../layout/city-map-levels.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { rgb, wallLight, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { lerp2 } from "./city-detail-parts.ts";

const metres = (m: number): number => m / CITY_UNIT;
const glaze = (hex: string): Rgb => { const [r, g, b] = rgb(hex); return [r, -1 - g, b]; };
const IRON = rgb("#3b4346"), LINING = rgb("#c3beb0"), BOARD = rgb("#a59f91"), PANE = glaze("#dfe3e4"), DARK_PANE = rgb("#4e5753");
const FLASHING = rgb("#8f9691"), PLINTH = rgb("#77716a"), OUTER_GLASS = rgb("#5f6b70");

interface Hall {
  /** A platform inside the hall: whoever draws it draws the hall. */
  platform: string;
  near: Point2;
  /** Both long walls, from one end of the hall to the other. */
  walls: readonly [readonly Point2[], readonly Point2[]];
  /** The vault: heights at fractions of the way from a wall to the ridge. */
  vault: readonly (readonly [number, number])[];
  metal: readonly [Rgb, Rgb];
  bays: number;
  /** Glass along the ridge, from this fraction up, or lights across the vault in every bay between two fractions. */
  ridge?: number;
  across?: readonly [number, number];
}

export const BERLIN_HALLS: readonly Hall[] = [
  { platform: "Alexanderplatz", near: [365, -140], bays: 19, ridge: 0.82, metal: [rgb("#5e6e6d"), rgb("#787d73")],
    walls: [[[350, -164.4], [373.9, -139.8], [397.8, -115.3]], [[338.4, -153.1], [362.3, -128.6], [386.2, -104.1]]],
    vault: [[0, 10.1], [0.12, 10.1], [0.2, 12.7], [0.3, 14.8], [0.45, 16.9], [0.65, 18.6], [0.82, 19.5], [1, 19.7]] },
  { platform: "Hackescher Markt", near: [105, -187], bays: 11, across: [0.24, 0.94], metal: [rgb("#707873"), rgb("#828a83")],
    walls: [[[94.3, -185.9], [108.6, -190.3], [122.5, -195.1], [134.8, -200]], [[96.1, -178.5], [111, -183], [125.5, -188.4], [137.8, -193.2]]],
    vault: [[0, 5.2], [0.14, 6.2], [0.32, 7.1], [0.55, 7.9], [0.78, 8.4], [1, 8.6]] },
];

const SKIN = 0.12, WALL_FROM = 1.3;

function heightAt(hall: Hall, f: number): number {
  const i = Math.max(1, hall.vault.findIndex(([at]) => at >= f)), [f0, h0] = hall.vault[i - 1]!, [f1, h1] = hall.vault[i]!;
  return h0 + (h1 - h0) * (f - f0) / (f1 - f0);
}

/** The hall a platform stands in, once a hall and only in the detailed look. */
export function drawBerlinHall(sink: BackdropSink, map: CityMap, cover: MapCover): void {
  if (map.city !== "berlin" || renderLook() !== "detailed") return;
  const hall = BERLIN_HALLS.find(({ platform, near: [x, z] }) => cover.name === platform &&
    cover.box[0] < x && cover.box[1] > x && cover.box[2] < z && cover.box[3] > z);
  if (hall) drawHall(sink, hall);
}

function drawHall(sink: BackdropSink, hall: Hall): void {
  const { walls, bays, vault, ridge, across, metal } = hall;
  const wallAt = (side: 0 | 1, t: number): Point2 => {
    const wall = walls[side], s = Math.min(wall.length - 1.0001, Math.max(0, t * (wall.length - 1))), i = Math.floor(s);
    return lerp2(wall[i]!, wall[i + 1]!, s - i);
  };
  // `t` along the hall, `f` from the wall of that side to the ridge, `h` metres over the rails.
  const at = (side: 0 | 1, t: number, f: number, h: number): Point3 => {
    const [x, z] = lerp2(wallAt(side, t), wallAt(side === 0 ? 1 : 0, t), f / 2);
    return [x, VIADUCT_TRACK_Y + metres(h), z];
  };
  const length = Math.hypot(walls[0].at(-1)![0] - walls[0][0]![0], walls[0].at(-1)![1] - walls[0][0]![1]) * CITY_UNIT;
  const bar = 0.12 / length, bends = [...new Set([...vault.map(([f]) => f), ...(across ?? [])])].sort((a, b) => a - b);
  for (const side of [0, 1] as const) {
    const [a, b] = [wallAt(side, 0), wallAt(side, 1)], len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, turn = side ? 1 : -1;
    const light = wallLight(-(b[1] - a[1]) / len * turn, (b[0] - a[0]) / len * turn), top = vault[0]![1];
    const sheet = (t0: number, t1: number, f0: number, f1: number, over: number, color: Rgb, shade = 1): void =>
      sink.quad(at(side, t0, f0, heightAt(hall, f0) + over), at(side, t1, f0, heightAt(hall, f0) + over),
        at(side, t1, f1, heightAt(hall, f1) + over), at(side, t0, f1, heightAt(hall, f1) + over), color, shade);
    const pane = (t0: number, t1: number, h0: number, h1: number, off: number, color: Rgb): void =>
      sink.quad(at(side, t0, off, h0), at(side, t1, off, h0), at(side, t1, off, h1), at(side, t0, off, h1), color, color === PANE ? 1 : light);
    for (let k = 0; k < bays; k++) {
      const t0 = k / bays, t1 = (k + 1) / bays, wide = t1 - t0;
      for (let i = 1; i < bends.length; i++) {
        const f0 = bends[i - 1]!, f1 = bends[i]!, glass = ridge !== undefined && f0 >= ridge && k > 0 && k < bays - 1;
        const lit = across && f0 >= across[0] && f1 <= across[1], m0 = t0 + wide * 0.38, m1 = t0 + wide * 0.62;
        for (const [a0, a1, isGlass] of lit ? [[t0, m0, false], [m0, m1, true], [m1, t1, false]] as const : [[t0, t1, glass]] as const) {
          sheet(a0, a1, f0, f1, SKIN, isGlass ? DARK_PANE : metal[side]);
          sheet(a0, a1, f0, f1, 0, isGlass ? PANE : i % 2 ? LINING : BOARD, isGlass ? 1 : 0.9);
        }
        sheet(t0, t0 + bar * 0.8, f0, f1, SKIN + 0.03, FLASHING, 0.95);
        // The rib at the head of the bay.
        const y0 = heightAt(hall, f0), y1 = heightAt(hall, f1), deep = 0.45;
        sink.quad(at(side, t0, f0, y0), at(side, t0, f1, y1), at(side, t0, f1, y1 - deep), at(side, t0, f0, y0 - deep), IRON);
        sink.quad(at(side, t0 - bar, f0, y0 - deep), at(side, t0 - bar, f1, y1 - deep), at(side, t0 + bar, f1, y1 - deep), at(side, t0 + bar, f0, y0 - deep), IRON, 0.8);
        if (glass) for (let j = 1; j < 6; j++) sheet(t0 + wide * j / 6, t0 + wide * j / 6 + bar, f0, f1, SKIN + 0.04, IRON);
        if (lit) for (const t of [m0, (m0 + m1) / 2, m1 - bar]) sheet(t, t + bar, f0, f1, SKIN + 0.04, IRON);
      }
      if (ridge !== undefined) for (const f of [0.1, ridge - 0.02]) sheet(t0, t1, f, f + 0.02, SKIN + 0.05, f > 0.5 ? FLASHING : IRON);
      // The wall: a plinth, tall panes between iron posts, two transoms.
      pane(t0, t1, -0.2, WALL_FROM, 0, PLINTH);
      pane(t0, t1, WALL_FROM, top, 0, PANE);
      // Dark by day as the street sees it.
      pane(t0, t1, WALL_FROM, top, -0.003, OUTER_GLASS);
      for (const out of [-0.006, 0.004]) {
        pane(t0, t0 + bar * 3, -0.2, top, out, IRON);
        for (const j of [1, 2, 3]) pane(t0 + wide * j / 4, t0 + wide * j / 4 + bar, WALL_FROM, top, out, IRON);
        for (const h of [WALL_FROM, (WALL_FROM + top) / 2, top - 0.25]) pane(t0, t1, h, h + 0.16, out, IRON);
      }
    }
    // Both ends: a glazed screen over the trains' clearance, hung from the last rib.
    const foot = Math.min(top, 6.2), posts = Math.ceil(length / bays / 1.2), rows = [foot, ...[2, 4.4, 7, 9.6, 12.2].map((h) => foot + h)];
    for (const [t, way] of [[0, -1], [1, 1]] as const) {
      const screen = (f0: number, f1: number, h0: number, h1: number, out: number, color: Rgb, h2 = h1): void =>
        sink.quad(at(side, t + way * out, f0, h0), at(side, t + way * out, f1, h0), at(side, t + way * out, f1, h2), at(side, t + way * out, f0, h1), color);
      for (let i = 1; i < bends.length; i++) {
        const f0 = bends[i - 1]!, f1 = bends[i]!, y0 = heightAt(hall, f0) + SKIN, y1 = heightAt(hall, f1) + SKIN;
        screen(f0, f1, foot, y0, 0, PANE, y1);
        screen(f0, f1, foot, y0, bar, OUTER_GLASS, y1);
        for (const out of [-bar, 2 * bar]) {
          sink.quad(at(side, t + way * out, f0, y0 - 0.5), at(side, t + way * out, f1, y1 - 0.5), at(side, t + way * out, f1, y1), at(side, t + way * out, f0, y0), IRON);
        }
      }
      for (let j = 0; j < posts; j++) for (const out of [-bar, 2 * bar]) {
        const f0 = j / posts, f1 = (j + 1) / posts, high = heightAt(hall, f0);
        screen(f1 - (j % 3 === 2 ? 0.008 : 0.004), f1, foot, heightAt(hall, f1), out, IRON);
        for (const h of rows) if (h === foot || h < high - 0.4) screen(f0, f1, h, h + (h === foot ? 0.3 : 0.08), out, IRON);
      }
    }
  }
}
