// The four roofs over the tracks of Amsterdam Centraal in the detailed look, over their whole mapped length: dark
// lattice arches, a band of frosted glass low on each side, grey boards above it and a raised light along the ridge.
import { renderLook } from "../../../core/index.ts";
import { illuminated, type MeshSink } from "../../../shared/three/index.ts";
import type { Point } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { GROUND_Y } from "../layout/city-map-levels.ts";
import { ribStations, shedColumns, shedLamps, type ShedFrame } from "../layout/city-map-sheds.ts";

type P3 = readonly [number, number, number];
const metres = (m: number): number => m / CITY_UNIT;

const STEEL = "#3b403f", STEEL_LIGHT = "#4c5150", BOARD = "#85867f", LOW_BOARD = "#77766f", ROOF = "#747c7e", LOUVRE = "#a9b1b3";
const GLASS = "#dfe5e6", BAR = "#6b7070", LAMP = "#fff1d6";
/** How much of the frosted panes one sees: thicker than the plain sheds' clear glass. */
export const HALL_GLASS_ALPHA = 0.55;

// The arch by its angle from the eaves (0) to the ridge (90 degrees): boards, glass, boards, then the raised light.
const DEG = Math.PI / 180, LOW = 9 * DEG, GLASS_TOP = 31 * DEG, RIDGE = 73 * DEG, STEPS = [0, 9, 20, 31, 42, 52, 63, 73, 82, 90].map((d) => d * DEG);
const DEEP = metres(1.05), RAISED = metres(0.75), CHORD = metres(0.22), WEB = metres(0.09), PANE = metres(1);

/** True where Centraal's own roofs stand in for the general glass sheds: the detailed look only. */
export const amsterdamHall = (map: CityMap | undefined): boolean => map?.city === "amsterdam" && renderLook() === "detailed";

interface Arch { at(a: number, side: 1 | -1, angle: number, over?: number): Point; from: number; to: number }

function archOf(frame: ShedFrame, origin: P3): Arch {
  const rise = frame.crown - frame.eave;
  return {
    from: frame.from, to: frame.to,
    // `over` stands off the roof's skin, outward when positive.
    at(a, side, angle, over = 0) {
      const b = frame.mid + side * Math.cos(angle) * (frame.half + over), y = frame.eave + Math.sin(angle) * (rise + over);
      return [frame.u[0] * a + frame.v[0] * b - origin[0], y, frame.u[1] * a + frame.v[1] * b - origin[2]];
    },
  };
}

// A square bar between two points: its four long faces.
function bar(m: MeshSink, a: Point, b: Point, size: number, color: string): void {
  const d = [b[0]! - a[0]!, b[1]! - a[1]!, b[2]! - a[2]!] as const, length = Math.hypot(...d) || 1;
  let side: P3 = [-d[2], 0, d[0]];
  const flat = Math.hypot(...side);
  side = flat < 1e-6 ? [1, 0, 0] : [side[0] / flat, 0, side[2] / flat];
  const up: P3 = [(d[1] * side[2] - d[2] * side[1]) / length, (d[2] * side[0] - d[0] * side[2]) / length, (d[0] * side[1] - d[1] * side[0]) / length];
  const corner = (p: Point, i: number, j: number): Point => [0, 1, 2].map((k) => p[k]! + (side[k]! * i + up[k]! * j) * size / 2) as unknown as Point;
  const ring = [[1, 1], [-1, 1], [-1, -1], [1, -1]] as const;
  ring.forEach(([i, j], k) => {
    const [n, o] = ring[(k + 1) % 4]!;
    m.face([corner(a, i, j), corner(a, n, o), corner(b, n, o), corner(b, i, j)], color, [0.95, 0.82, 0.7, 0.86][k]!);
  });
}

/** One roof: its steel, boards and lamps into `m`, its panes into `pane`. */
export function amsterdamHallShed(m: MeshSink, pane: MeshSink, map: CityMap, frame: ShedFrame, origin: P3): void {
  const arch = archOf(frame, origin), ribs = ribStations(frame), { at, from, to } = arch;
  ribs.forEach((a, k) => k % 2 ? lightRib(m, arch, a) : lattice(m, arch, a));
  for (const side of [1, -1] as const) {
    for (let k = 0; k + 1 < ribs.length; k++) {
      const a0 = ribs[k]!, a1 = ribs[k + 1]!;
      for (let i = 0; i + 1 < STEPS.length; i++) {
        const low = STEPS[i]!, high = STEPS[i + 1]!, ridge = low >= RIDGE - 1e-6;
        const sheet = (over: number): Point[] => [at(a0, side, low, over), at(a1, side, low, over), at(a1, side, high, over), at(a0, side, high, over)];
        if (ridge || (low >= LOW - 1e-6 && high <= GLASS_TOP + 1e-6)) pane.face(sheet(ridge ? RAISED : 0), illuminated(GLASS), 0.95);
        else {
          m.face(sheet(metres(0.07)), ROOF, side > 0 ? 0.95 : 0.88);
          m.face(sheet(-metres(0.07)), low < LOW ? LOW_BOARD : BOARD, 0.82);
        }
      }
      // The standing side of the raised light.
      m.face([at(a0, side, RIDGE), at(a1, side, RIDGE), at(a1, side, RIDGE, RAISED), at(a0, side, RIDGE, RAISED)], LOUVRE, 0.9);
      glazingBars(m, arch, side, a0, a1);
    }
    for (const [angle, over, size] of [[0, 0, 0.45], [LOW, -0.1, 0.16], [GLASS_TOP, -0.1, 0.2], [52 * DEG, -0.25, 0.16], [RIDGE, -0.1, 0.24]] as const) {
      bar(m, at(from, side, angle, metres(over)), at(to, side, angle, metres(over)), metres(size), STEEL);
    }
    for (const [a, out] of [[from, -1], [to, 1]] as const) screen(m, pane, arch, side, a, out);
  }
  bar(m, at(from, 1, 90 * DEG, RAISED), at(to, 1, 90 * DEG, RAISED), metres(0.14), STEEL_LIGHT);
  const yaw = Math.atan2(frame.u[1], frame.u[0]);
  for (const [x, z] of shedColumns(map, frame)) m.box(x - origin[0], GROUND_Y, z - origin[2], metres(0.42), frame.eave - GROUND_Y, metres(0.42), STEEL, yaw);
  for (const { at: [x, z], y } of shedLamps(map, frame)) {
    m.box(x - origin[0], y + metres(0.14), z - origin[2], metres(0.05), frame.eave - y, metres(0.05), STEEL, yaw);
    m.box(x - origin[0], y, z - origin[2], metres(2.6), metres(0.12), metres(0.2), illuminated(LAMP), yaw);
  }
}

// A main arch: two curved chords a metre apart with a zigzag between them.
function lattice(m: MeshSink, { at }: Arch, a: number): void {
  for (const side of [1, -1] as const) for (let i = 0; i + 1 < STEPS.length; i++) {
    const low = STEPS[i]!, high = STEPS[i + 1]!, mid = (low + high) / 2, inner = -DEEP;
    bar(m, at(a, side, low, -CHORD), at(a, side, high, -CHORD), CHORD, STEEL);
    bar(m, at(a, side, low, inner), at(a, side, high, inner), CHORD, STEEL);
    bar(m, at(a, side, low, inner), at(a, side, mid, -CHORD), WEB, STEEL_LIGHT);
    bar(m, at(a, side, mid, -CHORD), at(a, side, high, inner), WEB, STEEL_LIGHT);
  }
}

function lightRib(m: MeshSink, { at }: Arch, a: number): void {
  for (const side of [1, -1] as const) for (let i = 0; i + 1 < STEPS.length; i++)
    bar(m, at(a, side, STEPS[i]!, -CHORD * 0.6), at(a, side, STEPS[i + 1]!, -CHORD * 0.6), CHORD * 0.7, STEEL);
}

// Fine bars between the panes, a metre apart, in the side glass and the ridge light.
function glazingBars(m: MeshSink, { at }: Arch, side: 1 | -1, a0: number, a1: number): void {
  const count = Math.max(1, Math.round((a1 - a0) / PANE)), half = metres(0.03);
  const strip = (a: number, low: number, high: number, over: number): void =>
    m.face([at(a - half, side, low, over), at(a + half, side, low, over), at(a + half, side, high, over), at(a - half, side, high, over)], BAR, 0.85);
  for (let k = 1; k < count; k++) {
    const a = a0 + (a1 - a0) * k / count;
    for (let i = 0; i + 1 < STEPS.length; i++) {
      if (STEPS[i]! >= RIDGE - 1e-6) strip(a, STEPS[i]!, STEPS[i + 1]!, RAISED - metres(0.03));
      else if (STEPS[i]! >= LOW - 1e-6 && STEPS[i + 1]! <= GLASS_TOP + 1e-6) strip(a, STEPS[i]!, STEPS[i + 1]!, -metres(0.03));
    }
  }
}

// The glazed end over the trains, from the eaves up, in a dark grid.
function screen(m: MeshSink, pane: MeshSink, { at }: Arch, side: 1 | -1, a: number, out: number): void {
  const foot = (angle: number): Point => { const p = at(a, side, angle); return [p[0]!, at(a, side, 0)[1]!, p[2]!]; };
  for (let i = 0; i + 1 < STEPS.length; i++) {
    const low = STEPS[i]!, high = STEPS[i + 1]!;
    pane.face([foot(low), foot(high), at(a, side, high), at(a, side, low)], illuminated(GLASS), 0.85);
    if (i) bar(m, foot(low), at(a, side, low), metres(0.14), STEEL);
    m.face([at(a, side, low, RAISED * 0.4), at(a, side, high, RAISED * 0.4), at(a + out * 0.01, side, high, -DEEP * 0.4), at(a + out * 0.01, side, low, -DEEP * 0.4)], STEEL, 0.9);
  }
  // Level bars where the arch is wide enough for them.
  const [ridge, eaves] = [at(a, side, 90 * DEG), at(a, side, 0)];
  for (const share of [0, 0.25, 0.5, 0.75]) {
    const edge = at(a, side, Math.asin(share)), y = eaves[1]! + (ridge[1]! - eaves[1]!) * share;
    bar(m, [ridge[0]!, y, ridge[2]!], [edge[0]!, y, edge[2]!], metres(share ? 0.12 : 0.4), STEEL);
  }
}
