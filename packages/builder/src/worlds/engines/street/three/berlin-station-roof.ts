// The roof of Friedrichstraße station as one sees it from above, laid closely over the hall's own shell: pale ribbed
// metal, long stepped rows of roof lights from end to end, and a flat pale rim at both slanted ends. Metres in the
// station's frame; measured on the city's aerial survey.
import { rgb, wallLight, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { seedAt } from "./city-detail-parts.ts";
import { BAY, BAYS, EAST, WEST, columns, stationPoint, stationYaw } from "./berlin-friedrichstrasse.ts";
import { archHeight, pier, windowBay } from "./berlin-station-hall.ts";

const METAL = rgb("#929a8e"), CREAM = rgb("#9ea293"), GUTTER = rgb("#7c7f76"), SEAM = rgb("#81877e"), FLASHING = rgb("#b2b5ac");
const BAR = rgb("#3b403f"), PANE = rgb("#90958c"), FASCIA = rgb("#59605f"), SHADE = rgb("#4d5253");
const OUTER_GLASS = rgb("#5f6b70"), FRAME = rgb("#333a3e");

// Where the roof and its rows of lights end, as [v, u] along each line from the north eaves to the south ones.
type Line = readonly (readonly [number, number])[];
const WEST_END: Line = [[-2.8, -68.6], [15.4, -73], [49.7, -78.1]], EAST_END: Line = [[-3.4, 58.5], [11.4, 62.1], [42, 70.3]];
const WEST_LIGHTS: Line = [[-1.5, -63.9], [17, -64.4], [49, -68]], EAST_LIGHTS: Line = [[-2, 52.9], [14, 54.6], [42, 61.6]];

function along(line: Line, v: number): number {
  const i = v < line[1]![0] ? 1 : 2, [v0, u0] = line[i - 1]!, [v1, u1] = line[i]!;
  return u0 + (u1 - u0) * (v - v0) / (v1 - v0);
}

// Rows of roof lights on each slope: from and to as fractions of the way from the eaves to the ridge.
interface Row { from: number; to: number; color: Rgb }
const row = (from: number, to: number, hex: string): Row => ({ from, to, color: rgb(hex) });
const HALLS = [
  { light: [0.88, 1], rows: [[row(0.4, 0.61, "#444c4b"), row(0.66, 0.92, "#3f4645")], [row(0.44, 0.63, "#606763"), row(0.68, 0.97, "#74776d")]] },
  { light: [0.88, 1], rows: [[row(0.46, 0.66, "#4c433e"), row(0.7, 0.93, "#4e4c46")], [row(0.49, 0.66, "#6d5e56"), row(0.68, 0.95, "#7a7168")]] },
] as const;

const SKIN = 0.16, STEP_LOW = 0.6, STEP_HIGH = 0.22, SPANS = 24;
// The shell bends at these fractions of its slope.
const BENDS = [0, 0.07, 0.18, 0.32, 0.4, 0.78, 1];

// The glazing as the street sees it: dark by day, in iron frames, just outside the panes that light the hall.
function outerGlass(sink: BackdropSink, regional: boolean): void {
  const k = regional ? 2 : 0, out = regional ? 0.1 : -0.1, foot = regional ? 3 : 2.74, top = 7.36;
  const light = wallLight(-Math.sin(stationYaw) * Math.sign(out), Math.cos(stationYaw) * Math.sign(out));
  for (let i = regional ? -1 : 0; i < BAYS + (regional ? 1 : 0); i++) {
    const u = WEST + i * BAY, v0 = columns(u)[k]! + out, v1 = columns(u + BAY)[k]! + out;
    const pane = (t0: number, t1: number, h0: number, h1: number, off: number, color: Rgb): void => {
      const at = (t: number, h: number): Point3 => stationPoint(u + BAY * t, v0 + (v1 - v0) * t + off, h);
      sink.quad(at(t0, h0), at(t1, h0), at(t1, h1), at(t0, h1), color, light);
    };
    pane(0, 1, foot, top, 0, OUTER_GLASS);
    for (let j = 0; j < 6; j++) pane(j / 6, j / 6 + 0.01, foot, top, out / 4, FRAME);
    for (const h of [foot, 4.55, 6.05]) pane(0, 1, h, h + 0.09, out / 4, FRAME);
  }
  for (const [u, way] of [[WEST, -1], [EAST, 1]] as const) {
    const n = regional ? 1 : 0, left = columns(u)[n]!, right = columns(u)[n + 1]!, chord = regional ? 7.45 : 5.6, cols = regional ? 24 : 14;
    const topAt = (v: number): number => archHeight(1 - Math.abs(2 * v - left - right) / (right - left), regional) - 0.06;
    const at = (v: number, h: number, off: number): Point3 => stationPoint(u + way * off, v, h);
    for (let i = 0; i < cols; i++) {
      const v0 = left + (right - left) * i / cols, v1 = left + (right - left) * (i + 1) / cols;
      sink.quad(at(v0, chord, 0.14), at(v1, chord, 0.14), at(v1, Math.max(chord, topAt(v1)), 0.14), at(v0, Math.max(chord, topAt(v0)), 0.14), OUTER_GLASS, 0.85);
      sink.quad(at(v0, chord, 0.17), at(v0 + 0.09, chord, 0.17), at(v0 + 0.09, topAt(v0), 0.17), at(v0, topAt(v0), 0.17), FRAME);
      for (const h of regional ? [8.7, 10, 11.3] : [6.9, 8.2, 9.5, 10.8]) {
        if (Math.min(topAt(v0), topAt(v1)) > h) sink.quad(at(v0, h, 0.17), at(v1, h, 0.17), at(v1, h + 0.07, 0.17), at(v0, h + 0.07, 0.17), FRAME);
      }
    }
  }
}

/** Draws one hall's outer roof: the northern one of the S-Bahn or the wider southern one. */
export function stationRoof(sink: BackdropSink, regional: boolean): void {
  const n = regional ? 1 : 0, hall = HALLS[n]!;
  outerGlass(sink, regional);
  // The southern wall runs on under the slanted ends.
  if (regional) for (const [u, foot] of [[WEST - BAY, WEST - BAY], [EAST, EAST + BAY]] as const) {
    windowBay(sink, u, columns(u)[2], columns(u + BAY)[2], true);
    pier(sink, foot, columns(foot)[2], false);
  }
  for (const slope of [0, 1] as const) {
    const light = hall.light[slope];
    // A point of the slope: `t` from the western line to the eastern one, `f` from the eaves to the ridge.
    const at = (west: Line, east: Line, t: number, f: number, over: number): Point3 => {
      let u = 0, v = 0;
      for (let pass = 0; pass < 3; pass++) {
        const lines = columns(u), eaves = lines[n + slope]!;
        v = eaves + ((lines[n]! + lines[n + 1]!) / 2 - eaves) * f;
        u = along(west, v) + (along(east, v) - along(west, v)) * t;
      }
      return stationPoint(u, v, archHeight(f, regional) + over);
    };
    const sheet = (west: Line, east: Line, t0: number, t1: number, f0: number, f1: number, o0: number, o1: number, color: Rgb, shade = light): void =>
      sink.quad(at(west, east, t0, f0, o0), at(west, east, t1, f0, o0), at(west, east, t1, f1, o1), at(west, east, t0, f1, o1), color, shade);
    for (let k = 0; k < SPANS; k++) {
      const t0 = k / SPANS, t1 = (k + 1) / SPANS;
      for (let i = 1; i < BENDS.length; i++) {
        sheet(WEST_END, EAST_END, t0, t1, BENDS[i - 1]!, BENDS[i]!, SKIN, SKIN, i === 1 ? GUTTER : slope ? CREAM : METAL);
      }
      for (const { from, to, color } of hall.rows[slope]) {
        // Each row stands up at its lower edge and lies down to the roof at its upper one.
        sheet(WEST_LIGHTS, EAST_LIGHTS, t0, t1, from, from, SKIN, STEP_LOW, SHADE);
        sheet(WEST_LIGHTS, EAST_LIGHTS, t0, t1, from, from + 0.025, STEP_LOW, STEP_LOW, FLASHING);
        const bend = 0.78;
        const over = (f: number): number => STEP_LOW + (STEP_HIGH - STEP_LOW) * (f - from) / (to - from);
        const parts = from < bend && to > bend ? [[from + 0.025, bend], [bend, to]] as const : [[from + 0.025, to]] as const;
        for (const [a, b] of parts) sheet(WEST_LIGHTS, EAST_LIGHTS, t0, t1, a, b, over(a), over(b), color);
        for (let j = 0; j < 3; j++) {
          const t = t0 + (t1 - t0) * j / 3;
          for (const [a, b] of parts) sheet(WEST_LIGHTS, EAST_LIGHTS, t, t + 0.0009, a, b, over(a) + 0.03, over(b) + 0.03, BAR);
        }
        // Here and there a newer, clearer pane.
        if (seedAt(k + slope * 40, from * 100, n) % 6 === 0) {
          const [a, b] = parts[0], t = t0 + (t1 - t0) * 0.3;
          sheet(WEST_LIGHTS, EAST_LIGHTS, t, t + 0.007, a, b, over(a) + 0.02, over(b) + 0.02, PANE);
        }
      }
      for (let j = 0; j < 2; j++) {
        const t = t0 + (t1 - t0) * j / 2;
        const seam = [...BENDS.filter((f) => f > 0.02 && f < hall.rows[slope][0].from - 0.03), hall.rows[slope][0].from - 0.02];
        for (let i = 1; i < seam.length; i++) sheet(WEST_LIGHTS, EAST_LIGHTS, t, t + 0.0012, seam[i - 1]!, seam[i]!, SKIN + 0.03, SKIN + 0.03, SEAM);
      }
    }
    for (const { from, to } of hall.rows[slope]) for (const t of [0, 1]) {
      sink.quad(at(WEST_LIGHTS, EAST_LIGHTS, t, from, SKIN), at(WEST_LIGHTS, EAST_LIGHTS, t, to, SKIN),
        at(WEST_LIGHTS, EAST_LIGHTS, t, to, STEP_HIGH), at(WEST_LIGHTS, EAST_LIGHTS, t, from, STEP_LOW), SHADE);
    }
    for (const t of [0, 1]) for (let i = 1; i < BENDS.length; i++) {
      sink.quad(at(WEST_END, EAST_END, t, BENDS[i - 1]!, SKIN), at(WEST_END, EAST_END, t, BENDS[i]!, SKIN),
        at(WEST_END, EAST_END, t, BENDS[i]!, -0.55), at(WEST_END, EAST_END, t, BENDS[i - 1]!, -0.55), FASCIA);
    }
  }
}
