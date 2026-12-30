// The small villas west of the courts have one portico turned to the footpath.
// Door centre, end of the landing and tie-in to the path, in metres from the fountain.
import { citySolids, illuminated, type Point2 } from "../../../shared/layout/index.ts";
import { Surface, surfaceOf, type FacadeStyleId } from "../../../shared/three/index.ts";
import { CITY_UNIT } from "../layout/city-map-format.ts";
import { WALK_Y } from "../layout/city-map-levels.ts";
import { WallStyle } from "../layout/facade-bays.ts";
import { rgb, type BackdropSink, type GroundSink, type Rgb } from "./city-backdrop-sink.ts";
import type { Gable } from "./city-backdrop-ridges.ts";
import type { PlatformRoof } from "./city-backdrop-roofs.ts";
import { appendFaces, block } from "./city-detail-parts.ts";
import { Layer } from "./city-ground-layers.ts";

export const VILLAS = [
  [61, [-187.08, 78.72], [-186.527, 77.521], [-185.892, 76.216]],
  [62, [-229.68, 48.96], [-230.27, 50.141], [-231.217, 51.592]],
  [63, [-211.2, 48.06], [-212.2, 49.907], [-222.002, 57.606]],
  [64, [-183.8, 28.16], [-183.251, 26.959], [-182.441, 25.423]],
  [65, [-195.72, 22.08], [-195.116, 20.906], [-194.223, 19.212]],
  [67, [-175.26, 52.14], [-175.857, 53.317], [-180, 65.04]],
] as const;
const plaster = ["#ffedcf", "#fff6e3", "#ffebca", "#fff1d2"].map(rgb);
const tile = ["#be6547", "#ae5339", "#ce7754"].map(rgb);
const white = rgb("#fffaf0"), limestone = rgb("#d6c6ae"), bronze = rgb("#503426"), teak = rgb("#685046");
const gardenGlass = rgb("#534f48"), brass = rgb("#c59852"), reveal = rgb("#443b31"), moulding = rgb("#937961");

// Curved cap tiles with a dark return under the eave, in the same batch as the pitch.
export function coping(sink: BackdropSink, a: Point2, b: Point2, y: number, ridge: boolean): void {
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  if (length < .03) return;
  const radius = (ridge ? .145 : .096) / CITY_UNIT;
  function point([x, z]: Point2, i: number): [number, number, number] {
    const phi = i * Math.PI / 4, side = radius * Math.cos(phi) / length;
    return [x - dz * side, y + radius * Math.sin(phi), z + dx * side];
  }
  for (let i = 0; i < 4; i++) {
    sink.quad(point(a, i), point(b, i), point(b, i + 1), point(a, i + 1), tile[0]!, [.64, 1.08, .93, .57][i]!);
  }
  sink.quad(point(a, 4), point(b, 4), point(b, 0), point(a, 0), tile[1]!, .46);
}

// Intersect the actual outline with the ridge so a cap stops at a courtyard.
function capGable(sink: BackdropSink, rings: readonly (readonly Point2[])[], g: Gable): void {
  const peaks: Point2[] = [];
  for (const ring of rings) {
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!;
      const da = -a[0] * g.uz + a[1] * g.ux - g.vc, db = -b[0] * g.uz + b[1] * g.ux - g.vc;
      if (Math.min(Math.abs(da), Math.abs(db)) > g.half - .02 && da * db > 0) coping(sink, a, b, g.eave, false);
      if ((da > 0) === (db > 0)) continue;
      const t = da / (da - db);
      peaks.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
    }
  }
  peaks.sort((a, b) => (a[0] - b[0]) * g.ux + (a[1] - b[1]) * g.uz);
  for (let i = 1; i < peaks.length; i += 2) coping(sink, peaks[i - 1]!, peaks[i]!, g.eave + g.rise, true);
}

interface VillaSurface {
  platform?: PlatformRoof;
  style: FacadeStyleId; seed: number; wall: Rgb; roof: Rgb; gable?: Gable; spire?: unknown;
}

export function villaFinish(shell: VillaSurface): void {
  if (shell.style === WallStyle.boat) return;
  shell.wall = plaster[shell.seed % plaster.length]!;
  shell.roof = shell.gable || shell.spire || shell.platform ? tile[shell.seed % tile.length]! : white;
  if (shell.platform) shell.platform = { ...shell.platform, deck: shell.roof, dormers: false, coping };
  if (shell.gable && (shell.gable.count ?? 1) === 1) shell.gable = { ...shell.gable, coping: capGable };
  if (shell.style === WallStyle.house) shell.style = WallStyle.block;
}

type PlanPoint = readonly [number, number];
export const villaPoint = ([x, z]: PlanPoint): Point2 => [x / CITY_UNIT - 151.5, z / CITY_UNIT - 13.5];

function direction(a: PlanPoint, b: PlanPoint): Point2 {
  const x = b[0] - a[0], z = b[1] - a[1], length = Math.hypot(x, z);
  return [x / length, z / length];
}

export function villaPaving([, door, step, path]: typeof VILLAS[number]): Point2[] {
  const [c, s] = direction(door, step), [u, v] = direction(step, path);
  // Mitre both edges where the walk meets the landing so there is no split in the paving.
  const cross = (p: PlanPoint, dx: number, dz: number, half: number): Point2[] =>
    [-half, half].map(k => villaPoint([p[0] - k * dz, p[1] + k * dx]));
  const start = cross(door, c, s, .76), bend = cross(step, c + u, s + v, .76 / (1 + c * u + s * v));
  const end = cross(path, u, v, .76);
  return [start[0]!, bend[0]!, end[0]!, end[1]!, bend[1]!, start[1]!];
}

export function villaPorch(sink: BackdropSink, ground: GroundSink, villa: typeof VILLAS[number]): void {
  const [id, door, step] = villa, [c, s] = direction(door, step);
  ground.polygon(Layer.sidewalk, [villaPaving(villa)], WALK_Y, limestone, surfaceOf(Surface.tiles, 0));

  const turn = Math.atan2(s, c);
  function piece(out: number, h: number, side: number, depth: number, height: number, width: number, color: Rgb): void {
    const [x, z] = villaPoint([door[0] + out * c - side * s, door[1] + out * s + side * c]);
    block(sink, x, WALK_Y + h / CITY_UNIT, z, depth / CITY_UNIT, height / CITY_UNIT, width / CITY_UNIT, color, turn);
  }
  // Coral stone surround, dark glazed transom and paired panelled doors.
  piece(.64, 0, 0, 1.28, .07, 2.12, limestone);
  piece(.44, .07, 0, .86, .075, 1.86, white);
  piece(.38, .145, 0, .38, .028, 1.62, reveal);
  piece(.075, .09, 0, .15, 3.25, 2.04, white);
  piece(.17, .09, 0, .09, 2.81, 1.68, bronze);
  piece(.29, 2.83, 0, .27, .09, 1.93, reveal);
  piece(.29, 2.92, 0, .32, .07, 2.04, limestone);
  piece(.22, 2.47, 0, .04, .35, 1.48, gardenGlass);
  for (const side of [-1, 1]) {
    piece(.3, .145, .87 * side, .3, 2.68, .15, limestone);
    piece(.455, .145, .87 * side, .045, 2.68, .19, white);
    piece(.23, .17, .39 * side, .05, 2.19, .745, teak);
    piece(.26, .27, .39 * side, .03, .52, .57, bronze);
    piece(.26, .94, .39 * side, .03, 1.28, .57, gardenGlass);
    for (const h of [.84, 1.58, 2.2]) piece(.292, h, .39 * side, .046, .044, .605, moulding);
    for (const offset of [.094, .686]) piece(.289, .91, offset * side, .04, 1.327, .039, moulding);
    piece(.297, 1, .12 * side, .057, .35, .038, brass);
    piece(1.02, .09, .91 * side, .19, 2.92, .19, white);
    for (const h of [.09, 2.8]) piece(1.02, h, .91 * side, .27, .22, .27, limestone);
  }
  const m = citySolids();
  const [x, z] = villaPoint([door[0] + .73 * c, door[1] + .73 * s]);
  m.box(x, WALK_Y + 2.96 / CITY_UNIT, z, .13, .02, .13, "#534533", turn);
  m.box(x, WALK_Y + 2.91 / CITY_UNIT, z, .097, .027, .097, illuminated("#ffdba8"), turn);
  appendFaces(sink, m.faces);
  piece(.66, 3, 0, 1.32, .22, 2.22, white);
  piece(.68, 3.22, 0, 1.36, .12, 2.26, tile[id % tile.length]!);
}
