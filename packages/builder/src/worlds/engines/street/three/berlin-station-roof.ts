// The roof of Friedrichstraße station as one sees it from above, laid closely over the hall's own shell: pale ribbed
// metal, long stepped rows of roof lights from end to end, and a flat pale rim at both slanted ends. Metres in the
// station's frame; measured on the city's aerial survey.
import { rgb, type BackdropSink, type Point3, type Rgb } from "./city-backdrop-sink.ts";
import { seedAt } from "./city-detail-parts.ts";
import { BAY, EAST, WEST, columns, stationPoint } from "./berlin-friedrichstrasse.ts";
import { archHeight, pier, windowBay } from "./berlin-station-hall.ts";

const METAL = rgb("#a2ab9e"), CREAM = rgb("#b0b4a3"), GUTTER = rgb("#7c7f76"), SEAM = rgb("#8f968c"), FLASHING = rgb("#b2b5ac");
const BAR = rgb("#3b403f"), PANE = rgb("#a0a69b"), FASCIA = rgb("#59605f"), SHADE = rgb("#4d5253");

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
  { light: [0.88, 1], rows: [[row(0.4, 0.61, "#4b5453"), row(0.66, 0.92, "#464e4d")], [row(0.44, 0.63, "#6b726e"), row(0.68, 0.97, "#818479")]] },
  { light: [0.88, 1], rows: [[row(0.46, 0.66, "#544a45"), row(0.7, 0.93, "#57554e")], [row(0.49, 0.66, "#79695f"), row(0.68, 0.95, "#877e74")]] },
] as const;

const SKIN = 0.16, STEP_LOW = 0.6, STEP_HIGH = 0.22, SPANS = 24;
// The shell bends at these fractions of its slope.
const BENDS = [0, 0.07, 0.18, 0.32, 0.4, 0.78, 1];

/** Draws one hall's outer roof: the northern one of the S-Bahn or the wider southern one. */
export function stationRoof(sink: BackdropSink, regional: boolean): void {
  const n = regional ? 1 : 0, hall = HALLS[n]!;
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
