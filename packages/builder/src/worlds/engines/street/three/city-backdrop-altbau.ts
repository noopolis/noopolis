// Berlin's fronts in the round, as its streetscape asks (city.json `streetscape.altbauFronts`), over the stucco the
// facade shader paints: a Gruenderzeit Altbau's projecting main cornice and its balconies stacked in one or two window
// columns from the first floor up, each a stone slab on two consoles behind a dark iron railing; a WBS 70 Plattenbau's
// loggias stacked up the slab in concrete parapet panels. Which a building is comes from the city's typologies.
import { cityById } from "../layout/city-registry.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { typologyOf } from "../layout/city-map-homes.ts";
import { facadeStyle, facadeWall } from "./city-backdrop-facades.ts";
import type { DressedShell } from "./city-backdrop-porteno.ts";
import { hashOf, rgb, wallLight, type BackdropSink, type Rgb } from "./city-backdrop-sink.ts";
import type { ExposedEdge } from "./city-backdrop-zakkyo.ts";

// The facade shader's storeys (shared/three/facade-shader.ts): a taller ground floor, then even storeys.
const GROUND = 1.65, STOREY = 1.3;
const SLAB = rgb("#d8d0bf"), CONSOLE = rgb("#c9c0ad"), RAIL = rgb("#2f3331"), RAIL_SCREEN = rgb("#4a4f4c");
const PANEL = rgb("#cfccc2"), PANEL_EDGE = rgb("#b9b6ad");

export type FrontKind = "altbau" | "platte";

/** Which Berlin front a building wears: a Gruenderzeit Altbau's, a Plattenbau's, or neither. */
export function frontKind(cityId: string, b: MapBuilding): FrontKind | undefined {
  if (b.use !== "house" && b.use !== "shop") return undefined;
  const id = typologyOf(cityById(cityId), b)?.id ?? "";
  return id.includes("altbau") ? "altbau" : id.includes("plattenbau") ? "platte" : undefined;
}

interface Frame { a: readonly [number, number]; ux: number; uz: number; nx: number; nz: number; light: number }
const frameOf = (e: ExposedEdge): Frame => {
  const ux = (e.b[0] - e.a[0]) / e.length, uz = (e.b[1] - e.a[1]) / e.length;
  return { a: e.a, ux, uz, nx: uz, nz: -ux, light: wallLight(uz, -ux) };
};
const at = (f: Frame, s: number, out: number, y: number): [number, number, number] =>
  [f.a[0] + f.ux * s + f.nx * out, y, f.a[1] + f.uz * s + f.nz * out];

// A box proud of the wall from s0 to s1 along it, `depth` out, from y0 to y1: top, front, underside and both ends.
function ledge(sink: BackdropSink, f: Frame, s0: number, s1: number, depth: number, y0: number, y1: number, color: Rgb): void {
  sink.quad(at(f, s0, 0, y1), at(f, s1, 0, y1), at(f, s1, depth, y1), at(f, s0, depth, y1), color, 1);
  sink.quad(at(f, s0, depth, y0), at(f, s1, depth, y0), at(f, s1, depth, y1), at(f, s0, depth, y1), color, f.light);
  sink.quad(at(f, s1, 0, y0), at(f, s0, 0, y0), at(f, s0, depth, y0), at(f, s1, depth, y0), color, .62);
  sink.quad(at(f, s0, 0, y0), at(f, s0, depth, y0), at(f, s0, depth, y1), at(f, s0, 0, y1), color, f.light * .86);
  sink.quad(at(f, s1, depth, y0), at(f, s1, 0, y0), at(f, s1, 0, y1), at(f, s1, depth, y1), color, f.light * .86);
}

// The window columns of a front as the shader lays them out: the bay width and how many.
function columns(shell: DressedShell, e: ExposedEdge): { bay: number; count: number } {
  const { bay } = facadeWall(facadeStyle(shell.building), shell.seed, e.length, shell.area, 1, false);
  const count = Math.max(1, Math.round(e.length / bay));
  return { bay: e.length / count, count };
}

// Balconies in the columns `cols`: a slab on two consoles and its railing, on each storey from the first to the last
// that has a full storey over it.
function balconies(sink: BackdropSink, f: Frame, floor: number, eave: number, bay: number, cols: readonly number[]): void {
  const w = bay * .62, depth = .4;
  for (let y = floor + GROUND, n = 0; y + STOREY < eave - .35 && n < 5; y += STOREY, n++)
    for (const c of cols) {
      const mid = (c + .5) * bay, s0 = mid - w, s1 = mid + w;
      ledge(sink, f, s0, s1, depth, y - .07, y + .03, SLAB);
      for (const s of [s0 + .08, s1 - .14]) ledge(sink, f, s, s + .06, depth * .8, y - .3, y - .07, CONSOLE);
      sink.quad(at(f, s0, depth, y + .03), at(f, s1, depth, y + .03), at(f, s1, depth, y + .42), at(f, s0, depth, y + .42), RAIL_SCREEN, f.light * .9);
      sink.quad(at(f, s0, depth + .01, y + .42), at(f, s1, depth + .01, y + .42), at(f, s1, depth + .01, y + .47), at(f, s0, depth + .01, y + .47), RAIL, f.light);
    }
}

// Loggias up a slab: a concrete parapet panel and its side walls on each storey in the columns `cols`.
function loggias(sink: BackdropSink, f: Frame, floor: number, eave: number, bay: number, cols: readonly number[]): void {
  const depth = .34;
  for (let y = floor + GROUND, n = 0; y + STOREY < eave - .2 && n < 16; y += STOREY, n++)
    for (const c of cols) {
      const s0 = c * bay + .04, s1 = (c + 2) * bay - .04;
      sink.quad(at(f, s0, depth, y - .05), at(f, s1, depth, y - .05), at(f, s1, depth, y + .5), at(f, s0, depth, y + .5), PANEL, f.light);
      sink.quad(at(f, s0, 0, y + .5), at(f, s1, 0, y + .5), at(f, s1, depth, y + .5), at(f, s0, depth, y + .5), PANEL_EDGE, 1);
      for (const s of [s0, s1]) sink.quad(at(f, s, 0, y - .05), at(f, s, depth, y - .05), at(f, s, depth, y + STOREY - .05), at(f, s, 0, y + STOREY - .05),
        PANEL_EDGE, f.light * .8);
    }
}

/** Dresses one backdrop building's longest street front as an Altbau or a Plattenbau, under its eave (the walls' top,
 *  below a mansard); nothing for anything else. */
export function drawAltbauFront(sink: BackdropSink, cityId: string, shell: DressedShell, exposed: readonly ExposedEdge[], under: number | ((front: ExposedEdge) => number)): void {
  const kind = frontKind(cityId, shell.building);
  const front = [...exposed].filter((e) => e.length >= 2.4).sort((x, y) => y.length - x.length)[0];
  if (!kind || !front) return;
  const eave = typeof under === "number" ? under : under(front);
  if (eave - shell.floor < GROUND + 2 * STOREY) return;
  const f = frameOf(front), { bay, count } = columns(shell, front), h = hashOf(shell.seed + 5);
  if (kind === "altbau") {
    // The main cornice under the roof, a little proud over the stucco band the shader paints.
    if (!shell.gable) ledge(sink, f, 0, front.length, .16, eave - .2, eave - .04, SLAB);
    if (count < 3) return;
    const cols = count >= 6 && (h & 1) ? [1, count - 2] : [Math.floor(count / 2)];
    balconies(sink, f, shell.floor, eave, bay, cols);
    return;
  }
  if (count < 4) return;
  const cols: number[] = [];
  for (let c = 1 + (h % 2); c + 2 <= count; c += 4) cols.push(c);
  loggias(sink, f, shell.floor, eave, bay, cols);
}
