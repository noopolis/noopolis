// The roof of Friedrichstraße station as one sees it from above, laid closely over the hall's own shell: pale ribbed
// metal, long stepped rows of roof lights from end to end, and a flat pale rim at both slanted ends. Metres in the
// station's frame; measured on the city's aerial survey.
import { rgb, wallLight, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { seedAt } from "./city-detail-parts.ts";
import { stationPoint, stationYaw } from "./berlin-friedrichstrasse.ts";
import { CHORD, FRAMES, SILL, overHall, shedBends, shedFrame, shedHeight, shedLines } from "./berlin-station-shed.ts";

const METAL = rgb("#929a8e"), CREAM = rgb("#9ea293"), GUTTER = rgb("#7c7f76"), SEAM = rgb("#81877e"), FLASHING = rgb("#b2b5ac");
const BAR = rgb("#3b403f"), PANE = rgb("#90958c"), FASCIA = rgb("#59605f"), SHADE = rgb("#4d5253");
const OUTER_GLASS = rgb("#5f6b70"), FRAME = rgb("#333a3e");

// Where the roof and its rows of lights end, as [v, u] along each line from the north eaves to the south ones.
type Line = readonly (readonly [number, number])[];
const ending = (i: number, by: number): Line => shedFrame(i).map(([u, v]) => [v, u + by] as const);
const WEST_END = ending(0, -0.3), EAST_END = ending(FRAMES - 1, 0.3);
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

// The glazing as the street sees it: dark by day, in iron frames, just outside the panes that light the hall.
function outerGlass(sink: BackdropSink, regional: boolean): void {
  const k = regional ? 2 : 0, out = regional ? 0.1 : -0.1, foot = regional ? -0.5 : 0.4;
  const light = wallLight(-Math.sin(stationYaw) * Math.sign(out), Math.cos(stationYaw) * Math.sign(out));
  for (let i = 0; i < FRAMES - 1; i++) {
    const [u0, v0] = shedFrame(i)[k]!, [u1, v1] = shedFrame(i + 1)[k]!;
    const pane = (t0: number, t1: number, h0: number, h1: number, off: number, color: Rgb): void => {
      const at = (t: number, h: number): Point3 => stationPoint(u0 + (u1 - u0) * t, v0 + (v1 - v0) * t + out + off, h);
      sink.quad(at(t0, h0), at(t1, h0), at(t1, h1), at(t0, h1), color, light);
    };
    pane(0, 1, foot, SILL, 0, OUTER_GLASS);
    for (let j = 0; j < 6; j++) pane(j / 6, j / 6 + 0.01, foot, SILL, out / 4, FRAME);
    for (const h of [foot, 2.58, 5.4]) pane(0, 1, h, h + 0.09, out / 4, FRAME);
  }
  for (const [i, way] of [[0, -1], [FRAMES - 1, 1]] as const) {
    const cols = regional ? 24 : 14, side = (s: number): number => 1 - Math.abs(2 * s - 1);
    const at = (s: number, h: number, off: number): Point3 => {
      const [u, v] = overHall(regional, s > 0.5, i, 0, side(s));
      return stationPoint(u + way * off, v, h);
    };
    const topAt = (s: number): number => shedHeight(side(s), regional) - 0.06;
    for (let c = 0; c < cols; c++) {
      const s0 = c / cols, s1 = (c + 1) / cols;
      sink.quad(at(s0, CHORD, 0.14), at(s1, CHORD, 0.14), at(s1, topAt(s1), 0.14), at(s0, topAt(s0), 0.14), OUTER_GLASS, 0.85);
      sink.quad(at(s0, CHORD, 0.17), at(s0 + 0.004, CHORD, 0.17), at(s0 + 0.004, topAt(s0), 0.17), at(s0, topAt(s0), 0.17), FRAME);
      for (let h = CHORD + 2.2; h < Math.min(topAt(s0), topAt(s1)); h += 2.2) sink.quad(at(s0, h, 0.17), at(s1, h, 0.17), at(s1, h + 0.07, 0.17), at(s0, h + 0.07, 0.17), FRAME);
    }
  }
}

/** Draws one hall's outer roof: the northern one of the S-Bahn or the wider southern one. */
export function stationRoof(sink: BackdropSink, regional: boolean): void {
  const n = regional ? 1 : 0, hall = HALLS[n]!, bends = [0, 0.07, ...shedBends(regional).slice(1)];
  outerGlass(sink, regional);
  for (const slope of [0, 1] as const) {
    const light = hall.light[slope];
    // A point of the slope: `t` from the western line to the eastern one, `f` from the eaves to the ridge.
    const at = (west: Line, east: Line, t: number, f: number, over: number): Point3 => {
      let u = 0, v = 0;
      for (let pass = 0; pass < 3; pass++) {
        const lines = shedLines(u), eaves = lines[n + slope]!;
        v = eaves + ((lines[n]! + lines[n + 1]!) / 2 - eaves) * f;
        u = along(west, v) + (along(east, v) - along(west, v)) * t;
      }
      return stationPoint(u, v, shedHeight(f, regional) + over);
    };
    const sheet = (west: Line, east: Line, t0: number, t1: number, f0: number, f1: number, o0: number, o1: number, color: Rgb, shade = light): void =>
      sink.quad(at(west, east, t0, f0, o0), at(west, east, t1, f0, o0), at(west, east, t1, f1, o1), at(west, east, t0, f1, o1), color, shade);
    for (let k = 0; k < SPANS; k++) {
      const t0 = k / SPANS, t1 = (k + 1) / SPANS;
      for (let i = 1; i < bends.length; i++) {
        sheet(WEST_END, EAST_END, t0, t1, bends[i - 1]!, bends[i]!, SKIN, SKIN, i === 1 ? GUTTER : slope ? CREAM : METAL);
      }
      for (const { from, to, color } of hall.rows[slope]) {
        // Each row stands up at its lower edge and lies down to the roof at its upper one.
        sheet(WEST_LIGHTS, EAST_LIGHTS, t0, t1, from, from, SKIN, STEP_LOW, SHADE);
        sheet(WEST_LIGHTS, EAST_LIGHTS, t0, t1, from, from + 0.025, STEP_LOW, STEP_LOW, FLASHING);
        const over = (f: number): number => STEP_LOW + (STEP_HIGH - STEP_LOW) * (f - from) / (to - from);
        const cuts = [from + 0.025, ...bends.filter((f) => f > from + 0.03 && f < to), to], parts = cuts.slice(1).map((f, j) => [cuts[j]!, f] as const);
        for (const [a, b] of parts) sheet(WEST_LIGHTS, EAST_LIGHTS, t0, t1, a, b, over(a), over(b), color);
        for (let j = 0; j < 3; j++) {
          const t = t0 + (t1 - t0) * j / 3;
          for (const [a, b] of parts) sheet(WEST_LIGHTS, EAST_LIGHTS, t, t + 0.0009, a, b, over(a) + 0.03, over(b) + 0.03, BAR);
        }
        // Here and there a newer, clearer pane.
        if (seedAt(k + slope * 40, from * 100, n) % 6 === 0) {
          const [a, b] = parts[0]!, t = t0 + (t1 - t0) * 0.3;
          sheet(WEST_LIGHTS, EAST_LIGHTS, t, t + 0.007, a, b, over(a) + 0.02, over(b) + 0.02, PANE);
        }
      }
      for (let j = 0; j < 2; j++) {
        const t = t0 + (t1 - t0) * j / 2;
        const seam = [0.02, ...bends.filter((f) => f > 0.03 && f < hall.rows[slope][0].from - 0.03), hall.rows[slope][0].from - 0.02];
        for (let i = 1; i < seam.length; i++) sheet(WEST_LIGHTS, EAST_LIGHTS, t, t + 0.0012, seam[i - 1]!, seam[i]!, SKIN + 0.03, SKIN + 0.03, SEAM);
      }
    }
    for (const { from, to } of hall.rows[slope]) for (const t of [0, 1]) {
      sink.quad(at(WEST_LIGHTS, EAST_LIGHTS, t, from, SKIN), at(WEST_LIGHTS, EAST_LIGHTS, t, to, SKIN),
        at(WEST_LIGHTS, EAST_LIGHTS, t, to, STEP_HIGH), at(WEST_LIGHTS, EAST_LIGHTS, t, from, STEP_LOW), SHADE);
    }
    for (const t of [0, 1]) for (let i = 1; i < bends.length; i++) {
      sink.quad(at(WEST_END, EAST_END, t, bends[i - 1]!, SKIN), at(WEST_END, EAST_END, t, bends[i]!, SKIN),
        at(WEST_END, EAST_END, t, bends[i]!, -0.55), at(WEST_END, EAST_END, t, bends[i - 1]!, -0.55), FASCIA);
    }
  }
}
