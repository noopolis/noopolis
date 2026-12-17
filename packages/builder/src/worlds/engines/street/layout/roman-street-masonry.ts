// Roman masonry geometry for neighborhood homes (domus / insulae), workplaces, arched stone bridges
// and colonnaded park pavilions when the Rome skin dresses a city-engine layout.
import { parcelWalls } from "./parcel-walls.ts";
import type { CitySolids } from "../../../shared/layout/index.ts";
import { colonnade, dome, drum, streetGable } from "./civic-parts.ts";
import { arcade, roman, romanWindows, tiledRoof } from "./civic-roman-parts.ts";
import { framedDoor } from "./facade-openings.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { Point3 } from "./street-path-types.ts";
import type { StreetBuilding } from "./street-scene.ts";

function seed(id: string): number {
  let n = 2166136261;
  for (const ch of id) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
}

const walls = [roman.wall, roman.warm, roman.stone, roman.pale];
const TIMBER = "#6e4b30";
const SHUTTER = "#523622";

/** Projecting upper-storey timber maenianum balcony on travertine corbels, safely above street headroom. */
function insulaMaenianum(m: CitySolids, x: number, faceZ: number, front: number, y: number, w: number): void {
  const depth = 0.32;
  const bz = faceZ + front * (depth * 0.5);
  const rz = faceZ + front * (depth - 0.03);
  m.box(x, y, bz, w, 0.08, depth, TIMBER);
  m.box(x, y + 0.30, rz, w, 0.055, 0.045, SHUTTER);
  for (const frac of [-0.42, 0, 0.42]) {
    const px = x + w * frac;
    m.box(px, y + 0.08, rz, 0.05, 0.24, 0.05, TIMBER);
    m.box(px, y - 0.13, bz, 0.08, 0.13, depth * 0.85, roman.marble);
  }
}

/** Draws an Imperial Roman domus (austere masonry + travertine vestibulum portal) or brick insula (tabernae + maenianum). */
export function romanHouse(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id), x = p.x, z = p.z, front = -p.side;
  const insula = k % 5 < 2;
  const { width: w, depth: d, base, height: h } = p.shell;
  const [doorX, doorY, faceZ] = p.entrance;
  const y = .33, wall = walls[k % walls.length] ?? roman.wall;
  p.shell.first = m.vertexCount;
  m.tag(p.id);
  // Stepped travertine plinth and stone entry path.
  m.ground(x, z + front * 2.05, 0.9, 1.35, y + 0.025, roman.trim);
  m.box(x, y, z, w + 0.24, 0.16, d + 0.24, roman.stone);
  m.box(x, y + 0.16, z, w + 0.12, 0.1, d + 0.12, roman.marble);
  // Main masonry body + horizontal travertine marcapiano stringcourse.
  parcelWalls(m, p, base, h, wall);
  const bandY = insula ? base + Math.min(1.42, h * 0.48) : base + h * 0.56;
  m.box(x, bandY, z, w + 0.12, 0.09, d + 0.12, roman.marble);

  if (insula) {
    // Ground-floor tabernae arcade + pergula mezzanine slits + corbelled maenianum + upper cenacula + tiled roof.
    const tabH = Math.min(1.12, h * 0.40);
    arcade(m, x, faceZ, base, w - 0.22, 3, tabH, front, roman.stone, roman.dark);
    if (h > 2.0) {
      romanWindows(m, x, faceZ, front, base + tabH + 0.08, w - 0.5, 3, 0.24, k + 7);
      if (k % 3 !== 0) insulaMaenianum(m, x, faceZ, front, bandY + 0.06, Math.min(w - 0.45, w * 0.74));
      romanWindows(m, x, faceZ, front, base + h * 0.62, w - 0.5, 3, 0.50, k);
    }
    tiledRoof(m, x, base + h, z, w, d, 0.72, wall, k % 2 ? roman.tile : roman.tileDark);
  } else {
    // Imperial Roman domus: austere masonry street front, travertine vestibulum pilasters & cornice, high shuttered slits.
    const wallZ = z + front * (d / 2);
    const pilZ = wallZ + front * 0.07;
    for (const side of [-1, 1] as const) {
      m.box(doorX + side * 0.44, base, pilZ, 0.14, 1.24, 0.14, roman.marble);
    }
    m.box(doorX, base + 1.24, wallZ + front * 0.10, 1.12, 0.13, 0.22, roman.marble);
    if (h > 1.75) romanWindows(m, x, faceZ, front, base + h * 0.64, w - 0.7, 2, 0.36, k);
    tiledRoof(m, x, base + h, z, w, d, 0.62, wall, k % 2 ? roman.tile : roman.tileDark);
  }
  framedDoor(m, {
    axis: "z", wallPos: z + front * d / 2, out: front > 0 ? 1 : -1,
    along: doorX, y: doorY, width: .68, height: 1.08, style: "roman",
    leaf: roman.dark, frame: roman.marble, threshold: roman.stone, hardware: roman.bronze,
  });

  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, base + h + 0.9, z];
}

/** Draws a Roman basilica-style workplace or academy with ground arcade, front colonnade and tiled roof. */
export function romanWorkplace(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id), x = p.x, z = p.z, front = -p.side, school = p.kind === "school";
  const { width: w, depth: d, base, height: h } = p.shell;
  const [doorX, doorY] = p.entrance;
  const y = .31;
  const floors = p.plan.floors.length, story = 1.43;
  const faceZ = p.entrance[2];
  p.shell.first = m.vertexCount;
  m.tag(p.id);
  // Two-step travertine podium.
  m.box(x, y, z, w + 0.6, 0.16, d + 0.6, roman.stone);
  m.box(x, y + 0.16, z, w + 0.3, 0.16, d + 0.3, roman.marble);
  m.box(x, base, z, w, h, d, school ? roman.pale : roman.wall);
  // Ground-floor stone arcade across the facade.
  arcade(m, x, faceZ, base, w - 0.3, 5, 1.28, front, roman.marble, roman.dark);
  for (let f = 1; f < floors; f++) {
    const wy = base + 0.45 + f * story;
    m.box(x, base + f * story, z, w + 0.18, 0.12, d + 0.18, roman.marble);
    romanWindows(m, x, faceZ, front, wy, w - 0.7, 5, 0.62, k + f);
  }
  framedDoor(m, {
    axis: "z", wallPos: z + front * d / 2, out: front > 0 ? 1 : -1,
    along: doorX, y: doorY, width: 1.14, height: 1.08, style: "roman",
    leaf: roman.dark, frame: roman.marble, threshold: roman.stone,
  });
  // Projecting columned temple portico with pediment at the entrance.
  const porchZ = z + front * (d / 2 + 0.62), porchW = w * 0.54;
  m.box(x, y, porchZ, porchW + 0.3, 0.32, 0.95, roman.stone);
  colonnade(m, x - porchW / 2 + 0.15, x + porchW / 2 - 0.15, porchZ + front * 0.25, base, 1.65, 4, roman.marble, roman.pale, 0.22);
  m.box(x, base + 1.65, porchZ, porchW + 0.28, 0.2, 0.98, roman.marble);
  streetGable(m, x, base + 1.85, porchZ, porchW + 0.36, 0.68, 1.05, roman.tile, roman.marble);
  const top = tiledRoof(m, x, base + h, z, w, d, 0.98, roman.marble, roman.tile);

  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, top + 0.75, z];
}

/** Draws a Roman stone arched bridge across the canal with masonry piers, arch vaults and stone parapets. */
export function romanCanalBridge(m: CitySolids, ch: number, z: number, channelWidth: number, road: string): void {
  const span = channelWidth + 1.4, half = channelWidth / 2;
  // Masonry abutments and mid-stream stone piers.
  for (const px of [ch - half - 0.35, ch, ch + half + 0.35]) {
    m.box(px, -0.35, z, 0.7, 0.85, 3.6, roman.stone);
    m.box(px, 0.48, z, 0.84, 0.1, 3.74, roman.marble);
  }
  // Bridge deck and cobbled Roman roadway.
  m.box(ch, 0.16, z, span, 0.32, 3.55, roman.stone);
  m.ground(ch, z, span + 0.04, 2.16, 0.49, road);
  // Semicircular dark arch vaults visible on both canal-facing sides.
  const bayW = channelWidth / 2, r = bayW * 0.38;
  for (const side of [-1, 1]) {
    const fz = z + side * 1.79;
    for (const cx of [ch - bayW / 2, ch + bayW / 2]) {
      m.face(Array.from({ length: 8 }, (_, i): Point3 => {
        const a = Math.PI * i / 7;
        return [cx + r * Math.cos(a), -0.15 + r * 0.58 * Math.sin(a), fz];
      }), roman.shade, 0.85);
    }
    // Dressed stone parapets, coping and end marble bollards.
    m.box(ch, 0.48, z + side * 1.66, span - 0.16, 0.34, 0.14, roman.stone);
    m.box(ch, 0.82, z + side * 1.66, span, 0.07, 0.18, roman.marble);
    for (const ex of [ch - span / 2 + 0.16, ch, ch + span / 2 - 0.16]) {
      m.box(ex, 0.48, z + side * 1.66, 0.22, 0.48, 0.22, roman.marble);
    }
  }
}

/** Draws a classical Roman marble rotunda pavilion in an empty-block park. */
export function romanParkPavilion(m: CitySolids, gx: number, gz: number): void {
  drum(m, gx, 0.32, gz, 1.85, 0.22, roman.stone, 12);
  drum(m, gx, 0.54, gz, 1.65, 0.14, roman.marble, 12);
  for (let i = 0; i < 6; i++) {
    const a = (Math.PI * 2 * i) / 6;
    const cx = gx + 1.32 * Math.cos(a), cz = gz + 1.32 * Math.sin(a);
    m.box(cx, 0.68, cz, 0.22, 1.55, 0.22, roman.marble);
  }
  drum(m, gx, 2.23, gz, 1.6, 0.18, roman.marble, 12);
  dome(m, gx, 2.41, gz, 1.55, roman.tile, 0.85, 12);
}
