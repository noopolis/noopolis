// The train shed of Friedrichstraße as it really stands: seventeen frames, from the mapped slanted end in the west to the
// slanted one in the east. The columns between the halls stand 8.41 m apart, the southern wall's piers 9.77 m, so the
// southern ribs fan out. Metres in the station's frame, heights above the rail head.
import { rgb, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import type { Point2 } from "../../../shared/layout/index.ts";
import { BAY, BAYS, WEST, columns, stationPoint } from "./berlin-friedrichstrasse.ts";
import { gutter, islandFitting } from "./berlin-station-hall.ts";

const glaze = (hex: string): Rgb => { const [r, g, b] = rgb(hex); return [r, -1 - g, b]; };
const IRON = rgb("#24292e"), STEEL = rgb("#3b4147"), DUST = rgb("#4c5258"), LINING = rgb("#cfc7b0"), STONE = rgb("#7c7870"), LEDGE = rgb("#6b675f");
const ROOF_GLASS = glaze("#ebeae2"), STRIP_GLASS = glaze("#ebeae1"), SIDE_GLASS = glaze("#dfe3e4");

export const FRAMES = 17;
export const EAVES = 9.4, SILL = 8.5, CHORD = 5.7;
type Line = readonly Point2[];
// The mapped outlines, drawn in to the middle of the ironwork.
const NORTH: Line = [[-67.65, -3.47], [11.22, -3.68], [28.56, -3.96], [58.23, -4.28]];
const VALLEY: Line = [[-73.81, 15.21], [-36.23, 16.59], [-11.58, 16.27], [12.28, 15.25], [29.38, 13.9], [61.41, 11.1]];
const SOUTH: Line = [[-78.68, 48.7], [-55.47, 52.88], [-29.86, 55], [-5.08, 54.06], [24.78, 51.39], [39.86, 49.02], [50.23, 46.81], [70.19, 41.48]];

function acrossAt(line: Line, u: number): number {
  let i = 1;
  while (i < line.length - 1 && line[i]![0] < u) i++;
  const [u0, v0] = line[i - 1]!, [u1, v1] = line[i]!;
  return v0 + (v1 - v0) * (u - u0) / (u1 - u0);
}

/** The feet of one frame: its northern pier, its column and its southern pier. */
export function shedFrame(i: number): readonly [Point2, Point2, Point2] {
  const column = -73.4 + 8.412 * i, north = Math.max(-67.65, Math.min(58.23, column)), south = Math.min(70.19, -78.66 + 9.765 * i);
  return [[north, acrossAt(NORTH, north)], [column, acrossAt(VALLEY, column)], [south, acrossAt(SOUTH, south)]];
}

const BUILT = ([0, 1, 2] as const).map((k): Line => Array.from({ length: FRAMES }, (_, i) => shedFrame(i)[k]));
/** How far across the northern wall, the columns and the southern wall stand at one place along the station: straight from frame to frame. */
export const shedLines = (u: number): [number, number, number] => [acrossAt(BUILT[0]!, u), acrossAt(BUILT[1]!, u), acrossAt(BUILT[2]!, u)];

// Heights over the way from a hall's wall (0) to its ridge (1): the boards and lights above, the ribs' lower edge below.
type Profile = readonly (readonly [number, number])[];
interface Hall { skin: Profile; ribs: Profile; lights: readonly [number, number]; strip: number; purlins: readonly number[] }
const REGIONAL: Hall = {
  skin: [[0, EAVES], [0.53, 13.03], [1, 16.14]],
  ribs: [[0.06, 8.7], [0.18, 10], [0.34, 11.3], [0.53, 12.45], [1, 15.56]],
  lights: [0.53, 0.96], strip: 0.19, purlins: [0.1, 0.21, 0.32, 0.43, 0.53, 0.75, 0.96],
};
const ISLAND: Hall = {
  skin: [[0, EAVES], [0.13, 11.3], [0.27, 12.2], [0.57, 12.85], [1, 13.58]],
  ribs: [[0.12, 9.8], [0.16, 10.7], [0.3, 11.6], [0.57, 12.3], [1, 13.05]],
  lights: [0.36, 0.95], strip: 0.21, purlins: [0.12, 0.23, 0.36, 0.57, 0.76, 0.95],
};
const hallOf = (regional: boolean): Hall => regional ? REGIONAL : ISLAND;
// A pier's inner edge below the ribs: metres from the wall's line, height.
const FLARE: Profile = [[0.42, 0.6], [0.44, 4.2], [0.62, 6.2], [1.08, 7.7]];

function heightOn(profile: Profile, f: number): number {
  let i = 1;
  while (i < profile.length - 1 && profile[i]![0] < f) i++;
  const [f0, h0] = profile[i - 1]!, [f1, h1] = profile[i]!;
  return h0 + (h1 - h0) * (f - f0) / (f1 - f0);
}

/** The underside of the roof, from the wall or the column row (0) to the ridge (1). */
export const shedHeight = (f: number, regional: boolean): number => heightOn(hallOf(regional).skin, Math.max(0, Math.min(1, f)));

/** Where the roof bends between the two. */
export const shedBends = (regional: boolean): readonly number[] => hallOf(regional).skin.map(([f]) => f);

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A point over one hall: bay `i`, `t` of the way along it, `f` of the way from its northern or southern side to the ridge. */
export function overHall(regional: boolean, south: boolean, i: number, t: number, f: number): Point2 {
  const n = regional ? 1 : 0, a = shedFrame(i), b = shedFrame(Math.min(FRAMES - 1, i + 1));
  const foot = (k: number): Point2 => [mix(a[k]![0], b[k]![0], t), mix(a[k]![1], b[k]![1], t)];
  const from = foot(south ? n + 1 : n), to = foot(south ? n : n + 1);
  return [mix(from[0], to[0], f / 2), mix(from[1], to[1], f / 2)];
}

const up = ([u, v]: Point2, h: number, du = 0): Point3 => stationPoint(u + du, v, h);

// One half of a frame: a pier that opens into a deep rib, `half` a thickness to either side.
function halfFrame(sink: BackdropSink, regional: boolean, south: boolean, i: number, foot: number): void {
  const hall = hallOf(regional), n = regional ? 1 : 0, feet = shedFrame(i), a = feet[n]!, b = feet[n + 1]!;
  const span = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2, at = (f: number): Point2 => overHall(regional, south, i, 0, f);
  const inner: (readonly [number, number])[] = [[FLARE[0]![0] / span, foot], ...FLARE.slice(1).map(([d, h]) => [d / span, h] as const), ...hall.ribs];
  for (let k = 1; k < inner.length; k++) {
    const [f0, h0] = inner[k - 1]!, [f1, h1] = inner[k]!, pier = k < FLARE.length, half = pier ? 0.25 : 0.15, color = pier ? STEEL : DUST;
    for (const side of [-half, half]) {
      if (pier) sink.quad(up(at(0), h0, side), up(at(f0), h0, side), up(at(f1), h1, side), up(at(0), h1, side), color);
      else sink.quad(up(at(f0), h0, side), up(at(f1), h1, side), up(at(f1), heightOn(hall.skin, f1), side), up(at(f0), heightOn(hall.skin, f0), side), color);
    }
    sink.quad(up(at(f0), h0, -half - 0.03), up(at(f0), h0, half + 0.03), up(at(f1), h1, half + 0.03), up(at(f1), h1, -half - 0.03), IRON);
  }
  // The web between the pier's head and the roof.
  const [top, h] = inner[FLARE.length - 1]!;
  for (const side of [-0.15, 0.15]) sink.quad(up(at(0), h, side), up(at(top), h, side), up(at(top), heightOn(hall.skin, top), side), up(at(0), EAVES, side), STEEL);
}

// A steel bar along one bay under the roof.
function purlin(sink: BackdropSink, regional: boolean, south: boolean, i: number, f: number, drop: number, deep: number, half: number, color: Rgb): void {
  const h = shedHeight(f, regional) - drop, a = overHall(regional, south, i, 0, f), b = overHall(regional, south, i, 1, f);
  const at = ([u, v]: Point2, dv: number, y: number): Point3 => stationPoint(u, v + dv, y);
  for (const side of [-half, half]) sink.quad(at(a, side, h), at(b, side, h), at(b, side, h - deep), at(a, side, h - deep), color);
  sink.quad(at(a, -half, h - deep), at(b, -half, h - deep), at(b, half, h - deep), at(a, half, h - deep), color);
}

function roofBay(sink: BackdropSink, regional: boolean, south: boolean, i: number): void {
  // The rows of roof lights begin one bay from either end.
  const lit = i > 0 && i < FRAMES - 2;
  const hall = hallOf(regional), [from, to] = hall.lights;
  const at = (t: number, f: number, dy = 0): Point3 => up(overHall(regional, south, i, t, f), shedHeight(f, regional) + dy);
  const sheet = (f0: number, f1: number, color: Rgb): void => {
    const cuts = [f0, ...shedBends(regional).filter((f) => f > f0 && f < f1), f1];
    for (let k = 1; k < cuts.length; k++) sink.quad(at(0, cuts[k - 1]!), at(1, cuts[k - 1]!), at(1, cuts[k]!), at(0, cuts[k]!), color);
  };
  sheet(0, hall.strip - 0.018, LINING);
  sheet(hall.strip - 0.018, hall.strip + 0.018, STRIP_GLASS);
  sheet(hall.strip + 0.018, from, LINING);
  sheet(from, to, lit ? ROOF_GLASS : LINING);
  sheet(to, 1, STEEL);
  for (const f of hall.purlins) purlin(sink, regional, south, i, f, 0, 0.26, 0.07, IRON);
  // The glazing bars run up the slope, and a pipe hangs along the bay below the boards.
  for (let j = 1; lit && j < 13; j++) {
    const cuts = [from, ...shedBends(regional).filter((f) => f > from && f < to), to];
    for (let k = 1; k < cuts.length; k++) {
      sink.quad(at(j / 13, cuts[k - 1]!, -0.02), at(j / 13 + 0.006, cuts[k - 1]!, -0.02), at(j / 13 + 0.006, cuts[k]!, -0.02), at(j / 13, cuts[k]!, -0.02), IRON);
    }
  }
  purlin(sink, regional, south, i, 0.29, 0.75, 0.1, 0.05, DUST);
}

// The glazed wall between two piers: five tall lights in three rows, each with a net of small panes. The first and the last
// bar flank the piers.
const BARS = [0.06, 0.265, 0.475, 0.685, 0.89] as const;
function wallBay(sink: BackdropSink, regional: boolean, i: number): void {
  const k = regional ? 2 : 0, sill = regional ? -0.5 : 0.4, inward = regional ? -1 : 1, a = shedFrame(i)[k]!, b = shedFrame(i + 1)[k]!;
  const at = (t: number, h: number, dv = 0): Point3 => stationPoint(mix(a[0], b[0], t), mix(a[1], b[1], t) + inward * dv, h);
  const pane = (t0: number, t1: number, h0: number, h1: number, dv: number, color: Rgb): void => sink.quad(at(t0, h0, dv), at(t1, h0, dv), at(t1, h1, dv), at(t0, h1, dv), color);
  pane(0, 1, sill - 0.9, sill, 0.05, STONE);
  sink.quad(at(0, sill, 0.05), at(1, sill, 0.05), at(1, sill, -0.05), at(0, sill, -0.05), STONE);
  pane(0, 1, sill, SILL, -0.03, SIDE_GLASS);
  const rows = [sill, 2.58, 5.4, 7.8, SILL];
  for (let j = 1; j < 24; j++) if (BARS.every((bar) => Math.abs(bar - j / 24) > 0.02)) pane(j / 24 - 0.0012, j / 24 + 0.0012, sill, SILL, 0, STEEL);
  for (let r = 1; r < rows.length; r++) for (let q = 1; q < 5; q++) {
    const h = mix(rows[r - 1]!, rows[r]!, q / 5);
    if (r < 4 || q === 2) pane(0, 1, h - 0.012, h + 0.012, 0, STEEL);
  }
  for (const h of rows.slice(0, 4)) pane(0, 1, h - 0.06, h + 0.06, 0.02, IRON);
  for (const bar of BARS) for (const side of [-1, 1]) {
    const t = bar + side * 0.007;
    sink.quad(at(t, sill, 0), at(t, sill, 0.16), at(t, SILL, 0.16), at(t, SILL, 0), IRON);
    if (side > 0) pane(bar - 0.007, t, sill, SILL, 0.16, IRON);
  }
}

// A box girder from one frame to the next, along a wall or the row of columns.
function girder(sink: BackdropSink, i: number, k: 0 | 1 | 2, d0: number, d1: number, h0: number, h1: number, color: Rgb): void {
  const a = shedFrame(i)[k]!, b = shedFrame(i + 1)[k]!, at = ([u, v]: Point2, d: number, h: number): Point3 => stationPoint(u, v + d, h);
  for (const d of [d0, d1]) sink.quad(at(a, d, h0), at(b, d, h0), at(b, d, h1), at(a, d, h1), color);
  for (const h of [h0, h1]) sink.quad(at(a, d0, h), at(b, d0, h), at(b, d1, h), at(a, d1, h), color);
}

// The glazed screen that closes a hall's slanted end above the trains.
function endScreen(sink: BackdropSink, regional: boolean, i: 0 | 16): void {
  const at = (s: number, h: number, du = 0): Point3 => up(overHall(regional, s > 0.5, i, 0, 1 - Math.abs(2 * s - 1)), h, du);
  const top = (s: number): number => shedHeight(1 - Math.abs(2 * s - 1), regional), cols = regional ? 48 : 28, out = i ? 0.05 : -0.05;
  for (let c = 0; c < cols; c++) {
    const s0 = c / cols, s1 = (c + 1) / cols, wide = (c % 4 ? 0.02 : 0.07) / (regional ? 33 : 19);
    sink.quad(at(s0, CHORD, out), at(s1, CHORD, out), at(s1, top(s1), out), at(s0, top(s0), out), SIDE_GLASS);
    if (c) sink.quad(at(s0 - wide, CHORD), at(s0 + wide, CHORD), at(s0 + wide, top(s0)), at(s0 - wide, top(s0)), c % 4 ? STEEL : IRON);
    for (let h = CHORD + 0.55, r = 1; h < Math.min(top(s0), top(s1)); h += 0.55, r++) {
      const thick = r % 4 ? 0.015 : 0.06;
      sink.quad(at(s0, h - thick), at(s1, h - thick), at(s1, h + thick), at(s0, h + thick), r % 4 ? STEEL : IRON);
    }
  }
  for (const du of [-0.15, 0.15]) sink.quad(at(0, CHORD - 0.35, du), at(1, CHORD - 0.35, du), at(1, CHORD, du), at(0, CHORD, du), IRON);
  sink.quad(at(0, CHORD - 0.35, -0.15), at(1, CHORD - 0.35, -0.15), at(1, CHORD - 0.35, 0.15), at(0, CHORD - 0.35, 0.15), IRON);
}

/** Draws one of the two halls: the northern one over the S-Bahn island, or the wide southern one with the row of columns. */
export function stationShed(sink: BackdropSink, regional: boolean): void {
  for (let i = 0; i < FRAMES; i++) {
    for (const south of [false, true]) halfFrame(sink, regional, south, i, south === regional ? -0.5 : 0.7);
    if (regional) gutter(sink, ...shedFrame(i)[1]);
    if (i === 0 || i === FRAMES - 1) endScreen(sink, regional, i === 0 ? 0 : 16);
    if (i === FRAMES - 1) break;
    for (const south of [false, true]) roofBay(sink, regional, south, i);
    wallBay(sink, regional, i);
    if (!regional) { girder(sink, i, 0, 0, 0.4, 8.3, EAVES, STEEL); continue; }
    girder(sink, i, 2, -0.4, 0, 7.8, EAVES, STEEL);
    girder(sink, i, 1, -0.25, 0.25, 8.95, EAVES, STEEL);
    girder(sink, i, 1, -0.44, 1.5, -0.6, 0.71, STONE);
    girder(sink, i, 1, 1.5, 2.5, -0.6, 0.02, LEDGE);
  }
  if (!regional) for (let i = 0; i <= BAYS; i++) {
    const u = WEST + i * BAY, [north, middle] = columns(u);
    islandFitting(sink, i, u, (north + middle) / 2, 13.3);
  }
}
