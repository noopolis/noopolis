// The hall of Bir-Hakeim seen from afar (Detailed look only): one closed body in the sizes and mean colours of the authored
// hall, drawn with the city's own light and haze wherever the hall itself is too far off to load, or not in yet.
import { cityMesh, type CityMesh, type TrafficItem } from "../../../shared/three/index.ts";
import type { Point } from "../../../shared/layout/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { BIR_HAKEIM_PLAN } from "../layout/paris-bir-hakeim-plan.ts";
import { birHakeimHall, type BirHakeimFrame } from "./station-place-paris.ts";

const BRICK = "#9c8d81", STEEL = "#8f9396", GIRDER = "#7f8386", ZINC = "#7e838b", GLASS = "#d5d8d6", STONE = "#99968f", IRON = "#8a8984", DARK = "#403e3d";
const YELLOW = "#c9a22c", BLUE = "#1d3560";

// Sizes in metres: the street arches, the levels from the platform and the roof's line across the hall.
const { half: HALF, flight: { street: STREET } } = BIR_HAKEIM_PLAN, SPANS = 5, SPAN = 2 * HALF / SPANS, WALL = 7.6, GIRDER_OUT = 7.72;
const DECK = -1.16, SILL = 1.12, CORNICE = 4.76, EAVE = [7.8, 4.98] as const, JOINT = [3.5, 5.48] as const, RIDGE = 6.95;
// The galleries down to the street: [along the hall, floor], between `in` and `out` across it.
const GALLERY = { in: 5.2, out: 7.3, sill: 0.55, eaves: 2.62, under: -0.5, floor: [[HALF, 0], [43.15, -1.15], [44, -1.15], [48.6, -4.05], [54.1, -4.05]] } as const;

type Local = readonly [s: number, t: number, h: number];

function farMesh(f: BirHakeimFrame): CityMesh {
  const mesh = cityMesh(), sides = [1, -1] as const;
  const at = ([s, t, h]: Local): Point => [(f.ux * s + f.vx * t) / CITY_UNIT, h / CITY_UNIT, (f.uz * s + f.vz * t) / CITY_UNIT];
  const face = (colour: string, shade: number, ...points: Local[]): void => { mesh.face(points.map(at), colour, shade); };
  const wall = (colour: string, shade: number, t: number, a: number, b: number, low: number, high: number): void =>
    face(colour, shade, [a, t, low], [b, t, low], [b, t, high], [a, t, high]);
  const box = (colour: string, s0: number, s1: number, t0: number, t1: number, low: number, high: number): void => {
    for (const t of [t0, t1]) wall(colour, 0.92, t, s0, s1, low, high);
    for (const s of [s0, s1]) face(colour, 0.85, [s, t0, low], [s, t1, low], [s, t1, high], [s, t0, high]);
    for (const h of [low, high]) face(colour, h === high ? 1 : 0.6, [s0, t0, h], [s1, t0, h], [s1, t1, h], [s0, t1, h]);
  };
  for (const side of sides) {
    for (let i = 0; i < SPANS * 6; i++) {
      const foot = (k: number): number => -1.02 - 0.86 * Math.abs(k % 6 / 3 - 1) ** 2.4;
      const a = -HALF + SPAN * i / 6, b = a + SPAN / 6;
      face(GIRDER, 0.92, [a, side * GIRDER_OUT, foot(i)], [b, side * GIRDER_OUT, foot(i + 1)], [b, side * GIRDER_OUT, SILL], [a, side * GIRDER_OUT, SILL]);
    }
    wall(BRICK, 0.95, side * WALL, -HALF, HALF, SILL, CORNICE);
    box(DARK, -HALF, HALF, side * 7.3, side * EAVE[0], CORNICE, EAVE[1]);
    face(ZINC, 1, [-HALF, side * EAVE[0], EAVE[1]], [HALF, side * EAVE[0], EAVE[1]], [HALF, side * JOINT[0], JOINT[1]], [-HALF, side * JOINT[0], JOINT[1]]);
    face(GLASS, 1, [-HALF, side * JOINT[0], JOINT[1]], [HALF, side * JOINT[0], JOINT[1]], [HALF, 0, RIDGE], [-HALF, 0, RIDGE]);
    for (let i = 0; i <= SPANS; i++) {
      const s = -HALF + SPAN * i;
      box(IRON, s - 0.4, s + 0.4, side * 3.3, side * 4.1, STREET, DECK);
      if (i === 0 || i === SPANS) box(STONE, s - 1.45, s + 1.45, side * 7.38, side * 8.87, STREET, 6);
      else {
        box(STONE, s - 0.92, s + 0.92, side * 7.04, side * 8.74, STREET, -1.9);
        box(STEEL, s - 0.17, s + 0.17, side * WALL, side * (WALL + 0.2), -1.9, 5.16);
      }
    }
    const { in: inner, out: outer, sill, eaves, under, floor } = GALLERY, middle = (inner + outer) / 2;
    for (let i = 0; i + 1 < floor.length; i++) {
      const [a, fa] = floor[i]!, [b, fb] = floor[i + 1]!;
      for (const [colour, low, high] of [[STEEL, under, sill], [DARK, sill, eaves]] as const) for (const t of [inner, outer])
        face(colour, 0.92, [a, side * t, fa + low], [b, side * t, fb + low], [b, side * t, fb + high], [a, side * t, fa + high]);
      face(STEEL, 0.6, [a, side * inner, fa + under], [b, side * inner, fb + under], [b, side * outer, fb + under], [a, side * outer, fa + under]);
      for (const eave of [inner - 0.2, outer + 0.2])
        face(ZINC, 1, [a, side * eave, fa + eaves], [b, side * eave, fb + eaves], [b, side * middle, fb + eaves + 0.5], [a, side * middle, fa + eaves + 0.5]);
    }
    const [end, foot] = floor[floor.length - 1]!;
    face(DARK, 0.85, [end, side * inner, foot + under], [end, side * outer, foot + under], [end, side * outer, foot + eaves], [end, side * inner, foot + eaves]);
  }
  box(STONE, 51.7, 54.1, -GALLERY.in, GALLERY.in, STREET, -4.05);
  face(DARK, 0.6, [-HALF, -GIRDER_OUT, DECK], [HALF, -GIRDER_OUT, DECK], [HALF, GIRDER_OUT, DECK], [-HALF, GIRDER_OUT, DECK]);
  for (const end of sides) {
    const s = end * HALF;
    face(DARK, 0.85, [s, -GIRDER_OUT, DECK], [s, GIRDER_OUT, DECK], [s, GIRDER_OUT, SILL], [s, WALL, SILL], [s, WALL, EAVE[1]], [s, JOINT[0], JOINT[1]], [s, 0, RIDGE],
      [s, -JOINT[0], JOINT[1]], [s, -WALL, EAVE[1]], [s, -WALL, SILL], [s, -GIRDER_OUT, SILL]);
    const pane = s + end * 0.05;
    face(end > 0 ? BLUE : YELLOW, 0.95, [pane, -4.35, 3.62], [pane, 4.35, 3.62], [pane, 4.35, 5.1], [pane, 0, 6.8], [pane, -4.35, 5.1]);
  }
  mesh.radius = Math.hypot(GALLERY.floor[4][0], 9) / CITY_UNIT;
  return mesh;
}

let built: { readonly platY: number; readonly item: TrafficItem } | undefined;

/** The far body of the city's authored hall, or nothing in a city or look without one. */
export function hallFarBody(map: CityMap | undefined): readonly TrafficItem[] {
  const f = birHakeimHall(map);
  if (!f) return [];
  if (built?.platY !== f.platY) built = { platY: f.platY, item: { mesh: farMesh(f), at: [f.cx, f.platY, f.cz], scale: 1, turn: [1, 0], step: 0, ink: [1, 1, 1] } };
  return [built.item];
}
