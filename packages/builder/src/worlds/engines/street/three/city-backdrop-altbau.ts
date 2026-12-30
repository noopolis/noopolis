// Berlin's fronts in the round, as its streetscape asks (city.json `streetscape.altbauFronts`), over the stucco the
// facade shader paints: a Gruenderzeit Altbau's projecting main cornice and its balconies stacked in one or two window
// columns from the first floor up, each a stone slab on two consoles behind a dark iron railing; a WBS 70 Plattenbau's
// loggias stacked up the slab in concrete parapet panels. Which a building is comes from the city's typologies.
import { cityById } from "../layout/city-registry.ts";
import type { MapBuilding } from "../layout/city-map-data.ts";
import { typologyOf } from "../layout/city-map-homes.ts";
import { Front, frontOf, hasPart, Pane, paneOf, SHADER_GRID, Stucco, type FrontGrid } from "../layout/surveyed-fronts.ts";
import { drawPassageArches } from "./city-backdrop-arch.ts";
import { facadeWall } from "./city-backdrop-facades.ts";
import { at, columns, frameOf, ledge, type Frame } from "./city-backdrop-front-frame.ts";
import { drawOpenFront, isOpenFront } from "./city-backdrop-open-front.ts";
import { drawPalaceFront } from "./city-backdrop-palace.ts";
import { drawParapets, hasParapet } from "./city-backdrop-parapets.ts";
import type { Point2 } from "../layout/street-path-types.ts";
import type { DressedShell } from "./city-backdrop-porteno.ts";
import { hashOf, rgb, wallLight, type BackdropSink, type FacadeSink, type Rgb } from "./city-backdrop-sink.ts";
import { piece, type WallShell } from "./city-backdrop-wall-pieces.ts";
import type { ExposedEdge } from "./city-backdrop-zakkyo.ts";

// A front's storeys: the facade shader's, or as a photo shows them.
type Rows = Readonly<Pick<FrontGrid, "ground" | "storey">>;
const SLAB = rgb("#d8d0bf"), CONSOLE = rgb("#c9c0ad"), RAIL = rgb("#2f3331"), RAIL_SCREEN = rgb("#4a4f4c");
const PANEL = rgb("#cfccc2"), PANEL_EDGE = rgb("#b9b6ad");

export type FrontKind = "altbau" | "platte";

/** Which Berlin front a building wears: a Gruenderzeit Altbau's, a Plattenbau's, or neither. */
export function frontKind(cityId: string, b: MapBuilding): FrontKind | undefined {
  if (b.use !== "house" && b.use !== "shop") return undefined;
  const id = typologyOf(cityById(cityId), b)?.id ?? "";
  return id.includes("altbau") ? "altbau" : id.includes("plattenbau") ? "platte" : undefined;
}

// Balconies in the columns `cols`: a slab on two consoles and its railing, on each storey from the first to the last
// that has a full storey over it.
function balconies(sink: BackdropSink, f: Frame, { ground, storey }: Rows, floor: number, eave: number, bay: number, cols: readonly number[], floors = 31): void {
  const w = bay * .62, depth = .4;
  for (let y = floor + ground, n = 0; y + storey < eave - .35 && n < 8; y += storey, n++)
    if (floors >> n & 1) for (const c of cols) {
      const mid = (c + .5) * bay, s0 = mid - w, s1 = mid + w;
      ledge(sink, f, s0, s1, depth, y - .07, y + .03, SLAB);
      for (const s of [s0 + .08, s1 - .14]) ledge(sink, f, s, s + .06, depth * .8, y - .3, y - .07, CONSOLE);
      sink.quad(at(f, s0, depth, y + .03), at(f, s1, depth, y + .03), at(f, s1, depth, y + .42), at(f, s0, depth, y + .42), RAIL_SCREEN, f.light * .9);
      sink.quad(at(f, s0, depth + .01, y + .42), at(f, s1, depth + .01, y + .42), at(f, s1, depth + .01, y + .47), at(f, s0, depth + .01, y + .47), RAIL, f.light);
    }
}

// Loggias up a slab: a concrete parapet panel and its side walls on each storey in the columns `cols`.
function loggias(sink: BackdropSink, f: Frame, { ground, storey }: Rows, floor: number, eave: number, bay: number, cols: readonly number[], wide: number, panel: Rgb): void {
  const depth = .34;
  for (let y = floor + ground, n = 0; y + storey < eave - .2 && n < 16; y += storey, n++)
    for (const c of cols) {
      const s0 = c * bay + .04, s1 = (c + wide) * bay - .04;
      sink.quad(at(f, s0, depth, y - .05), at(f, s1, depth, y - .05), at(f, s1, depth, y + .5), at(f, s0, depth, y + .5), panel, f.light);
      sink.quad(at(f, s0, 0, y + .5), at(f, s1, 0, y + .5), at(f, s1, depth, y + .5), at(f, s0, depth, y + .5), PANEL_EDGE, 1);
      for (const s of [s0, s1]) sink.quad(at(f, s, 0, y - .05), at(f, s, depth, y - .05), at(f, s, depth, y + storey - .05), at(f, s, 0, y + storey - .05),
        PANEL_EDGE, f.light * .8);
    }
}

// Bay windows in the columns `cols`, from the first floor to under the top one: a box of the wall with slanted sides, a
// window in its front on every storey, and a stone slab under and over it.
function bayWindows(sink: BackdropSink, facades: FacadeSink, f: Frame, { ground, storey }: Rows, shell: WallShell, eave: number, bay: number, cols: readonly number[]): void {
  const storeys = Math.floor((eave - shell.floor - ground - .5) / storey), y0 = shell.floor + ground - .1, y1 = shell.floor + ground + storeys * storey - .02;
  if (storeys < 2) return;
  const depth = .36, slant = .3, on = (s: number, out: number): Point2 => { const [x, , z] = at(f, s, out, 0); return [x, z]; };
  for (const c of cols) {
    const s0 = c * bay, s1 = s0 + bay, line = [on(s0 - slant, 0), on(s0, depth), on(s1, depth), on(s1 + slant, 0)];
    for (let i = 0; i < 3; i++) {
      const p = line[i]!, r = line[i + 1]!, length = Math.hypot(r[0] - p[0], r[1] - p[1]), shade = wallLight((r[1] - p[1]) / length, (p[0] - r[0]) / length);
      const wall = facadeWall(i === 1 ? shell.style : 0, shell.seed, length, shell.area, shade, true);
      piece(facades, shell, { a: p, wall, shade, roof: [y1 + .24, y1 + .24], color: shell.wall }, p, r, y0, y0, y1, y1);
    }
    for (const [lo, hi] of [[y0 - .08, y0], [y1, y1 + .08]] as const) ledge(sink, f, s0 - slant * .6, s1 + slant * .6, depth + .03, lo, hi, SLAB);
  }
}

/** Dresses one backdrop building's longest street front as an Altbau or a Plattenbau, under its eave (the walls' top,
 *  below a mansard); nothing for anything else. */
export function drawAltbauFront(sink: BackdropSink, cityId: string, shell: DressedShell & Partial<WallShell>, exposed: readonly ExposedEdge[], under: number | ((front: ExposedEdge) => number),
  facades?: FacadeSink): void {
  if (facades && shell.building.arch) drawPassageArches(facades, shell as WallShell, shell.building.arch, shell.building.stucco);
  if (facades && isOpenFront(shell)) return drawOpenFront(sink, facades, shell as WallShell, exposed, under);
  // A front a photo has shown has the parts of the photo, any other what its kind of house mostly has.
  if (frontOf(shell.front ?? 0) === Front.palace) return drawPalaceFront(sink, shell, exposed, under);
  const seen = shell.front ?? 0, { stucco } = shell, hung = shell.building.balconies, slab = frontOf(seen) === Front.slab, known = !!seen || stucco !== undefined || shell.building.front === Front.none;
  const old = stucco === undefined ? !known || frontOf(seen) === Front.old || hasPart(paneOf(seen), Pane.cornice) : hasPart(stucco, Stucco.cornice);
  const kind = known ? (slab ? "platte" : "altbau") : frontKind(cityId, shell.building);
  const rows: Rows = shell.grid ?? SHADER_GRID;
  if (hung) drawParapets(sink, shell, exposed, hung, rows, under);
  for (const { edge, columns: on, floors } of hung ?? []) {
    if (hasParapet(floors)) continue;
    const wall = exposed.find((e) => e.index === edge);
    if (!wall) continue;
    const { bay, count } = columns(shell, wall), cols = Array.from({ length: count }, (_, c) => c).filter((c) => on >> c & 1);
    balconies(sink, frameOf(wall), rows, shell.floor, typeof under === "number" ? under : under(wall), bay, cols, floors);
  }
  const front = [...exposed].filter((e) => e.length >= 2.4).sort((x, y) => y.length - x.length)[0];
  if (!kind || !front) return;
  const eave = typeof under === "number" ? under : under(front);
  if (eave - shell.floor < rows.ground + 2 * rows.storey) return;
  if (known && !slab && !old && !hasPart(seen, Front.balconies | Front.bays)) return;
  const f = frameOf(front), { bay, count } = columns(shell, front), h = hashOf(shell.seed + 5);
  if (kind === "altbau") {
    // The main cornice under the roof, a little proud over the stucco band the shader paints.
    if (!shell.gable && old) ledge(sink, f, 0, front.length, stucco === undefined ? .16 : .24, eave - .2, eave - .04, SLAB);
    if (count < 3) return;
    const cols = count >= 6 && (h & 1) ? [1, count - 2] : [Math.floor(count / 2)];
    if (facades && hasPart(seen, Front.bays)) bayWindows(sink, facades, f, rows, shell as WallShell, eave, bay, count >= 6 ? [1, count - 2] : [Math.floor(count / 2)]);
    if (!hung && (!known || hasPart(seen, Front.balconies))) balconies(sink, f, rows, shell.floor, eave, bay, cols);
    return;
  }
  if (count < 4 || (known && !hasPart(seen, Front.balconies))) return;
  const cols: number[] = [];
  // In a photo one column of each three has them, from the near or the far end of the front.
  if (known) for (let c = 0; c < count; c += 3) cols.push(hasPart(seen, Front.last) ? count - 1 - c : c);
  else for (let c = 1 + (h % 2); c + 2 <= count; c += 4) cols.push(c);
  loggias(sink, f, rows, shell.floor, eave, bay, cols, known ? 1 : 2, shell.building.paint ?? PANEL);
}
