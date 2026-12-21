// The Tiber through Imperial Rome: the channel traced from the Regione Lazio 5 m DTM (ground under 9 m a.s.l.
// between the 1876-1926 embankment walls, simplified to 6 m), the Insula Tiberina left as a hole, the fairway and the
// bridge landings. The walls narrowed and straightened the river, so the banks are the modern line kept as a proxy:
// docs/cities/rome/terrain.md ("Tiber") gives the method, the checks and what stays unknown.
import type { CityProjection } from "@noopolis/model";
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { pointInPolygon, type P } from "./city-map-geometry.ts";
import { ccw } from "./city-map-bake-rome-monuments.ts";

type LatLon = readonly [lat: number, lon: number];

/** The Emporium / Testaccio reach of the channel, traced from the Regione Lazio 5 m DTM element 374102 (h < 9.5 m a.s.l.). */
const CHANNEL_SOUTH: readonly LatLon[] = [
  [41.8782, 12.4704], [41.8772, 12.4704], [41.8760, 12.4709], [41.8748, 12.4712],
  [41.8736, 12.4717], [41.8724, 12.4722], [41.8715, 12.4728],
  [41.8715, 12.4716], [41.8724, 12.4713], [41.8736, 12.4707], [41.8748, 12.4701],
  [41.8760, 12.4697], [41.8772, 12.4694], [41.8782, 12.4693],
  [41.8795, 12.4698], [41.8805, 12.4704], [41.8815, 12.4717],
];
/** The same run as it stood before the Aventine reach was traced (the control build with the Aventine hidden). */
const CHANNEL_SOUTH_BASE: readonly LatLon[] = [
  [41.8782, 12.4705], [41.8782, 12.4694], [41.8795, 12.4698], [41.8805, 12.4704], [41.8815, 12.4717],
];

/** Outer channel, upstream (north Campus Martius bend) down the left bank to the south edge and back up the right bank. */
const CHANNEL_NORTH: readonly LatLon[] = [
  // Northern Campus Martius left bank (traced from Regione Lazio 5 m DTM element 374062, h < 9.5 m a.s.l.).
  [41.9125, 12.4720], [41.9112, 12.4724], [41.9096, 12.4731], [41.9080, 12.4744], [41.9064, 12.4748],
  [41.9048, 12.4748], [41.9036, 12.4741], [41.9026, 12.4725], [41.9020, 12.4700], [41.9017, 12.4680],
  [41.9015, 12.4660], [41.9010, 12.4648], [41.9000, 12.4641], [41.8984, 12.4648], [41.8968, 12.4660],
  [41.8952, 12.4681], [41.8936, 12.4701],
  // Core Rome left bank (element 374101).
  [41.89228, 12.4718], [41.89188, 12.47243], [41.89156, 12.47358], [41.89152, 12.47493], [41.8917, 12.47648],
  [41.89167, 12.47744], [41.89142, 12.47841], [41.89016, 12.47985], [41.88954, 12.48019], [41.88889, 12.48038],
  [41.88778, 12.48038], [41.88713, 12.48019], [41.88591, 12.47937], [41.88522, 12.4787], [41.88418, 12.4773],
  [41.88335, 12.47638], [41.88299, 12.4759], [41.88292, 12.47561], [41.88216, 12.4744], [41.88176, 12.47402],
  [41.8815, 12.4733], [41.8805, 12.4719], [41.8795, 12.4709],
];

/** Closing run of the left bank, up the right-hand channel past the island. */
const CHANNEL_TAIL: readonly LatLon[] = [
  [41.8818, 12.47243], [41.88288, 12.47397], [41.88288, 12.47412], [41.88335, 12.47465],
  [41.88335, 12.47479], [41.88421, 12.4759], [41.88439, 12.476], [41.88465, 12.47648], [41.88493, 12.47667],
  [41.88547, 12.47749], [41.88695, 12.47889], [41.88753, 12.47918], [41.8881, 12.47923], [41.88889, 12.47884],
  [41.88947, 12.47807], [41.88997, 12.47672], [41.89001, 12.47638], [41.89052, 12.47479], [41.8907, 12.47315],
  [41.89113, 12.47185],
  // Northern right bank (Vatican / Prati bend back north to map edge).
  [41.8920, 12.4706], [41.8936, 12.4685], [41.8952, 12.4665], [41.8968, 12.4647], [41.8984, 12.4635],
  [41.9000, 12.4629], [41.9012, 12.4634], [41.9020, 12.4644], [41.9026, 12.4660], [41.9028, 12.4688],
  [41.9032, 12.4710], [41.9040, 12.4729], [41.9056, 12.4738], [41.9072, 12.4736], [41.9088, 12.4724],
  [41.9104, 12.4716], [41.9125, 12.4706],
];

/** Insula Tiberina inside the modern walls (about 270 by 70 m). */
const ISLAND: readonly LatLon[] = [
  [41.89127, 12.47677], [41.89113, 12.476], [41.89095, 12.47566], [41.89055, 12.47691], [41.89059, 12.47701],
  [41.89052, 12.47701], [41.89012, 12.47826], [41.88987, 12.47889], [41.8899, 12.47908], [41.89019, 12.47903],
  [41.89066, 12.4785], [41.89106, 12.47778],
];

/** Mid-channel line for boats, down the Campus Martius bend and the wider left-hand channel past the island. */
const FAIRWAY: readonly LatLon[] = [
  [41.9120, 12.4713], [41.9090, 12.4729], [41.9060, 12.4743], [41.9038, 12.4734], [41.9024, 12.4700],
  [41.9020, 12.4664], [41.9008, 12.4638], [41.8984, 12.4641], [41.8952, 12.4673], [41.89200, 12.4722],
  [41.89160, 12.4745], [41.89150, 12.4768], [41.89100, 12.4790], [41.89000, 12.4797], [41.88880, 12.4798],
  [41.88760, 12.4797], [41.88620, 12.4787], [41.88480, 12.4772], [41.88360, 12.4760], [41.88220, 12.4740],
  [41.88150, 12.4725], [41.88050, 12.4711], [41.87950, 12.4703], [41.87840, 12.4699],
];
/** The fairway south of the old city edge, laid with the Aventine reach. */
const FAIRWAY_SOUTH: readonly LatLon[] = [
  [41.87720, 12.4699], [41.87600, 12.4703], [41.87480, 12.4706], [41.87360, 12.4712],
  [41.87240, 12.4717], [41.87180, 12.4721],
];

export interface RomeTiber {
  water: P[][][];
  canals: { name: string; points: P[] }[];
  island: P[];
}

/** `baseOnly` draws the river as it was before the Aventine reach (the control build with the Aventine hidden). */
export function buildTiber(proj: CityProjection, baseOnly = false): RomeTiber {
  const p = ([lat, lon]: LatLon): P => proj.project(lat, lon);
  const island = ccw(ISLAND.map(p), true);
  return {
    water: [[ccw([...CHANNEL_NORTH, ...(baseOnly ? CHANNEL_SOUTH_BASE : CHANNEL_SOUTH), ...CHANNEL_TAIL].map(p), true), ccw(ISLAND.map(p), false)]],
    canals: [{ name: "Tiberis", points: (baseOnly ? FAIRWAY : [...FAIRWAY, ...FAIRWAY_SOUTH]).map(p) }],
    island,
  };
}

/** Whether a scene point lies on the river (inside the channel and off the island). */
export function onRiver(tiber: RomeTiber, pt: P): boolean {
  const [outer, hole] = tiber.water[0]!;
  return pointInPolygon(pt, outer!) && !(hole && pointInPolygon(pt, hole));
}

/** The two landings of a bridge whose deck crosses `mid`: the shortest crossing over open water, each landing a few
 *  metres onto dry ground (the island counts as ground). Pleiades gives each bridge's mid point. */
export function bridgeLandings(proj: CityProjection, tiber: RomeTiber, mid: LatLon, onLandM = 4): [P, P] {
  const centre = proj.project(mid[0], mid[1]);
  if (!onRiver(tiber, centre)) throw Error(`Bridge mid point ${mid.join(", ")} is not on the Tiber.`);
  const stepU = 1 / CITY_UNIT;
  const reach = (dx: number, dz: number): number => {
    for (let s = stepU; s < 400 * stepU; s += stepU) if (!onRiver(tiber, [centre[0] + dx * s, centre[1] + dz * s])) return s;
    return Infinity;
  };
  let best: { span: number; a: P; b: P } | undefined;
  for (let deg = 0; deg < 180; deg += 2) {
    const dx = Math.cos((deg * Math.PI) / 180), dz = Math.sin((deg * Math.PI) / 180);
    const ra = reach(dx, dz), rb = reach(-dx, -dz);
    if (ra + rb >= (best?.span ?? Infinity)) continue;
    const extra = onLandM / CITY_UNIT;
    best = {
      span: ra + rb,
      a: [centre[0] + dx * (ra + extra), centre[1] + dz * (ra + extra)],
      b: [centre[0] - dx * (rb + extra), centre[1] - dz * (rb + extra)],
    };
  }
  if (!best) throw Error(`No crossing found for the bridge at ${mid.join(", ")}.`);
  return [best.a, best.b];
}
