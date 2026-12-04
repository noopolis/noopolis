// Amsterdam canal-belt (Grachtengordel) visual skin: narrow gabled canal houses
// (stepped trapgevel and bell klokgevel with hoisting beams), brick-arched bridges,
// moored houseboats (woonboten) and canal sloops, and red clinker bike-lane accents.
import { illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { framedDoor, framedWindow } from "./facade-openings.ts";
import { pavingGround } from "./street-paving.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { Point3, StreetLamp } from "./street-path-types.ts";
import type { StreetBuilding } from "./street-scene.ts";

export const AMSTERDAM_ROAD = "#8a7568";
export const AMSTERDAM_WATER = "#3b6e6b";
export const AMSTERDAM_WATER_LIGHT = "#508682";
export const AMSTERDAM_WATER_DEEP = "#325f5c";
export const AMSTERDAM_WALK = "#b89681";
export const AMSTERDAM_CROSSING = "#f5f1e6";
export const AMSTERDAM_CURB = "#9b978e";
export const AMSTERDAM_GVB_BLUE = "#005ca9";
export const AMSTERDAM_GVB_WHITE = "#f4f6f9";

const elmFoliage = ["#4a714c", "#587f53", "#3e6448", "#618655", "#476d50"] as const;
const brickWalls = ["#8e3d32", "#6b2c2b", "#2b4739", "#3d3837", "#7c4935"] as const;
const doorColors = ["#234235", "#5a2224", "#24384c", "#1f332c"] as const;
const roofSlates = ["#363a40", "#4a3833", "#2f353b", "#7a3b2e"] as const;
const boatCabins = ["#2f5343", "#efe7d6", "#3a5568", "#9c4b3c"] as const;

const TRIM_WHITE = "#f6f2e8";
const SANDSTONE = "#e8e0cf";
const BLUESTONE = "#888b86";
const BLUESTONE_DARK = "#626561";
const IRON_BLACK = "#262a2d";
const BIKE_RED = "#b45141";
const BIKE_STRIPE = "#ece7dc";

function seed(id: string): number {
  let n = 2166136261;
  for (const ch of id) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
}

export const isAmsterdamArt = (dressing?: StreetDressing, fallback = false): boolean =>
  dressing?.architecture ? dressing.architecture === "amsterdam" : fallback;

export const amsterdamElmColor = (variant: number): string =>
  elmFoliage[variant % elmFoliage.length] ?? elmFoliage[0];

/** Classic dark cast-iron Amsterdam canal lantern with fluted post and warm globe head. */
export function amsterdamLantern(mesh: CitySolids, lamp: StreetLamp, scale: number, nx: number, nz: number): void {
  const [x, y, z] = lamp.base;
  const box = (height: number, offset: number, w: number, h: number, d: number, ink: Material) =>
    mesh.box(x + offset * scale * nx, y + height * scale, z + offset * scale * nz,
      (nx ? d : w) * scale, h * scale, (nx ? w : d) * scale, ink);
  // Cast-iron octagonal plinth and slender dark green-black fluted post.
  box(0, 0, 0.24, 0.34, 0.24, "#232a28");
  box(0.32, 0, 0.16, 0.14, 0.16, "#2c3532");
  box(0.44, 0, 0.095, 1.98, 0.095, "#252c2a");
  // Decorative cast-iron collar and warm hexagonal Dutch lantern globe.
  box(2.38, 0, 0.18, 0.08, 0.18, "#2c3532");
  box(2.46, 0, 0.28, 0.34, 0.28, illuminated("#f8e2ad"));
  // Dark iron crown cap and finial spire.
  box(2.80, 0, 0.34, 0.07, 0.34, "#232a28");
  box(2.87, 0, 0.16, 0.11, 0.16, "#232a28");
}

// Stepped gable (trapgevel): four ascending brick tiers topped with bright sandstone coping.
function steppedGable(
  m: CitySolids,
  x: number,
  eave: number,
  gz: number,
  w: number,
  rise: number,
  brick: string,
): void {
  const tiers = 4;
  const tierH = rise / tiers;
  for (let i = 0; i < tiers; i++) {
    const frac = 1 - i * 0.22;
    const tw = w * frac;
    const ty = eave + i * tierH;
    m.box(x, ty, gz, tw, tierH + 0.02, 0.22, brick);
    m.box(x, ty + tierH, gz, tw + 0.08, 0.075, 0.27, SANDSTONE);
  }
  // Small finial capstone at apex.
  m.box(x, eave + rise + 0.07, gz, w * 0.22, 0.14, 0.24, SANDSTONE);
}

// Bell gable (klokgevel): wide lower shoulders, sculpted waist, rounded sandstone-rimmed crown.
function bellGable(
  m: CitySolids,
  x: number,
  eave: number,
  gz: number,
  w: number,
  rise: number,
  brick: string,
): void {
  // Lower shoulder block + sandstone scroll ledges.
  m.box(x, eave, gz, w * 0.96, rise * 0.34, 0.22, brick);
  m.box(x, eave + rise * 0.34, gz, w * 1.02, 0.07, 0.26, SANDSTONE);
  // Swept concave waist.
  m.box(x, eave + rise * 0.34, gz, w * 0.66, rise * 0.38, 0.22, brick);
  for (const side of [-1, 1] as const) {
    m.box(x + side * w * 0.38, eave + rise * 0.42, gz, w * 0.14, 0.12, 0.25, SANDSTONE);
  }
  // Rounded bell crown with pale sandstone coping crest.
  m.box(x, eave + rise * 0.72, gz, w * 0.44, rise * 0.28, 0.22, brick);
  m.box(x, eave + rise, gz, w * 0.5, 0.085, 0.27, SANDSTONE);
  m.box(x, eave + rise + 0.08, gz, w * 0.26, 0.11, 0.25, SANDSTONE);
}

// Projecting timber/iron hoisting beam (hijsbalk) and pulley hook beneath the gable apex.
function hoistingBeam(m: CitySolids, x: number, y: number, gz: number, front: number): void {
  const beamLen = 0.54;
  m.box(x, y, gz + front * (beamLen / 2), 0.1, 0.1, beamLen, IRON_BLACK);
  m.box(x, y - 0.12, gz + front * (beamLen - 0.06), 0.06, 0.14, 0.06, "#4a433f");
}

// Steep pitched canal-house roof tucked behind the front and rear gable walls.
function canalRoof(
  m: CitySolids,
  x: number,
  eave: number,
  z: number,
  w: number,
  d: number,
  rise: number,
  roof: string,
  leftBound?: number,
  rightBound?: number,
): void {
  const left = leftBound ?? x - w / 2 - 0.06;
  const right = rightBound ?? x + w / 2 + 0.06;
  const far = z - d / 2 + 0.08;
  const near = z + d / 2 - 0.08;
  m.face(
    [[left, eave, far], [x, eave + rise * 0.92, far], [x, eave + rise * 0.92, near], [left, eave, near]],
    roof,
    0.88,
  );
  m.face(
    [[right, eave, far], [x, eave + rise * 0.92, far], [x, eave + rise * 0.92, near], [right, eave, near]],
    roof,
  );
  m.box(x, eave + rise * 0.9, z, 0.12, 0.08, d - 0.14, roof);
}

/** Draws a narrow tall Amsterdam canal house (grachtenpand) with stepped or bell gable, white mullions, and hoisting beam. */
export function amsterdamHouse(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id), x = p.x, z = p.z, front = -p.side;
  const n = p.plan.bedrooms ?? 0, townhouse = k % 6 < 2;
  const rowHouse = p.lotWidth !== undefined;
  const attL = !!p.attachedLeft, attR = !!p.attachedRight;
  const eps = 0.002;
  const w = p.lotWidth ?? (townhouse ? 2.65 : 2.75 + Math.min(n, 5) * 0.18);
  const d = rowHouse ? 3.46 : (townhouse ? 3.89 : 2.94 + (k % 3) * 0.22);
  const h = 2.55 + Math.min(2, Math.floor(n / 2)) * 0.62 + (townhouse ? 0.55 : (k % 2) * 0.3);
  const y = 0.33;
  const base = y + 0.18;
  const brick = brickWalls[k % brickWalls.length] ?? brickWalls[0];
  const doorCol = doorColors[(k >>> 3) % doorColors.length] ?? doorColors[0];
  const roof = roofSlates[(k >>> 5) % roofSlates.length] ?? roofSlates[0];
  const useBellGable = k % 2 === 1;
  const out: 1 | -1 = front > 0 ? 1 : -1;
  const wallZ = z + front * (d / 2);
  const faceZ = z + front * (d / 2 + 0.018);

  const leftX = x - w / 2 + (attL ? eps : 0);
  const rightX = x + w / 2 - (attR ? eps : 0);
  const bodyW = rightX - leftX;
  const bodyX = (leftX + rightX) / 2;
  const plinthL = attL ? leftX : x - w / 2 - 0.06;
  const plinthR = attR ? rightX : x + w / 2 + 0.06;
  const plinthW = plinthR - plinthL;
  const plinthX = (plinthL + plinthR) / 2;
  const capL = attL ? leftX : x - w / 2 - 0.075;
  const capR = attR ? rightX : x + w / 2 + 0.075;

  p.shell = { width: w, depth: d, base, height: h, first: m.vertexCount, end: 0 };
  m.tag(p.id);

  // Subtle shadow and clinker entry apron.
  m.ground(x, z + front * (rowHouse ? 1.94 : 2.04), Math.min(0.92, bodyW), rowHouse ? 0.92 : 1.38, y + 0.022, "#b58b73");
  // Belgian bluestone plinth (plint), flush on attached party-wall sides.
  m.box(plinthX, y, z, plinthW, 0.18, d + 0.12, BLUESTONE_DARK);
  m.box((capL + capR) / 2, y + 0.16, z, capR - capL, 0.04, d + 0.15, BLUESTONE);
  // Main tall brick canal-house body with independent inner half-walls strictly inside this parcel's span.
  const halfWallT = 0.06;
  if (attL) m.box(leftX + halfWallT / 2, base, z, halfWallT, h, d, brick);
  if (attR) m.box(rightX - halfWallT / 2, base, z, halfWallT, h, d, brick);
  const coreL = leftX + (attL ? halfWallT : 0);
  const coreR = rightX - (attR ? halfWallT : 0);
  m.box((coreL + coreR) / 2, base, z, coreR - coreL, h, d, brick);
  // Crisp white wooden cornice band below the gable, clamped on attached sides.
  const eave = base + h;
  m.box(plinthX, eave - 0.06, z, plinthW, 0.1, d + 0.12, TRIM_WHITE);

  // Front and rear gables (trapgevel or klokgevel) + pitched roof behind them, clamped inside parcel bounds.
  const gableRise = 1.18 + (k % 3) * 0.12;
  const gableW = attL || attR ? bodyW - 0.08 : w;
  const frontGableZ = wallZ - front * 0.06;
  const rearGableZ = z - front * (d / 2 - 0.06);
  if (useBellGable) {
    bellGable(m, bodyX, eave, frontGableZ, gableW, gableRise, brick);
    bellGable(m, bodyX, eave, rearGableZ, gableW, gableRise, brick);
  } else {
    steppedGable(m, bodyX, eave, frontGableZ, gableW, gableRise, brick);
    steppedGable(m, bodyX, eave, rearGableZ, gableW, gableRise, brick);
  }
  canalRoof(m, bodyX, eave, z, bodyW, d, gableRise, roof, plinthL, plinthR);
  hoistingBeam(m, bodyX, eave + gableRise * 0.78, wallZ, front);

  // Attic loading shutter window centered in the gable beneath the hoisting beam.
  framedWindow(m, {
    axis: "z", wallPos: wallZ, out, along: x, y: eave + 0.2,
    width: 0.44, height: 0.52, frame: TRIM_WHITE, sill: SANDSTONE, glass: "#3f5761", mullion: TRIM_WHITE,
  });

  // Raised bluestone stoop (stoep) with slim iron handrail and tall canal-house door.
  const doorX = x + w * 0.2;
  p.entrance = [doorX, base, faceZ];
  m.box(doorX, y, wallZ + front * 0.28, 0.88, 0.22, 0.56, BLUESTONE);
  m.box(doorX, y, wallZ + front * 0.62, 0.88, 0.11, 0.24, BLUESTONE_DARK);
  m.box(doorX - 0.4, y + 0.22, wallZ + front * 0.34, 0.035, 0.42, 0.56, IRON_BLACK);
  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along: doorX, y: base, width: 0.58, height: 1.06,
    style: "residential", leaf: doorCol, frame: TRIM_WHITE, threshold: BLUESTONE, glass: "#7fa4aa", lit: k % 2 === 0,
  });
  // White decorative door pediment / lintel.
  m.box(doorX, base + 1.12, wallZ + front * 0.06, 0.74, 0.09, 0.14, TRIM_WHITE);

  // Tall white-mullioned ground-floor windows beside the stoop.
  for (const wx of [-w * 0.28, -w * 0.02]) {
    framedWindow(m, {
      axis: "z", wallPos: wallZ, out, along: x + wx, y: base + 0.36,
      width: 0.52, height: 0.86, frame: TRIM_WHITE, sill: SANDSTONE, glass: "#4c6a73",
      lit: (k + (wx < 0 ? 1 : 0)) % 3 === 0, mullion: TRIM_WHITE,
    });
  }

  // Upper-story rows of tall narrow Dutch windows across three bays.
  const upperRows = h > 3.1 ? [base + 1.44, base + 2.32] : [base + 1.46];
  for (const [rowIdx, wy] of upperRows.entries()) {
    if (wy + 0.72 > eave - 0.1) continue;
    for (const [bayIdx, bx] of [-w * 0.31, 0, w * 0.31].entries()) {
      framedWindow(m, {
        axis: "z", wallPos: wallZ, out, along: x + bx, y: wy,
        width: 0.48, height: 0.72, frame: TRIM_WHITE, sill: SANDSTONE, glass: "#46636c",
        lit: (k + rowIdx + bayIdx) % 4 === 0, mullion: TRIM_WHITE,
      });
    }
  }

  // Side windows only on exposed end-of-row or alley flanks (never on attached party walls).
  for (const side of [-1, 1] as const) {
    if ((side === -1 && attL) || (side === 1 && attR)) continue;
    for (const wz of [-0.82, 0.78]) {
      framedWindow(m, {
        axis: "x", wallPos: x + side * (w / 2), out: side, along: z + wz, y: base + 0.48,
        width: 0.46, height: 0.72, frame: TRIM_WHITE, sill: SANDSTONE, glass: "#506e76",
        lit: false, mullion: TRIM_WHITE,
      });
    }
  }

  // Classic brick chimney stack near the ridge.
  m.box(x - w * 0.26, eave + gableRise * 0.55, z - front * 0.55, 0.34, 0.72, 0.36, brick);
  m.box(x - w * 0.26, eave + gableRise * 0.55 + 0.7, z - front * 0.55, 0.42, 0.08, 0.44, SANDSTONE);

  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, eave + gableRise + 0.55, z];
}

/** Draws a Dutch canal-belt merchant warehouse (pakhuis) or brick office with twin stepped gables and hoisting beam. */
export function amsterdamWorkplace(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id), x = p.x, z = p.z, front = -p.side, school = p.kind === "school";
  const w = school ? 6.15 : p.use === "depot" ? 6.3 : 5.3, d = school ? 3.59 : 3.92, y = 0.31;
  const floors = p.plan.floors.length, story = 1.43, h = 1.78 + (floors - 1) * story;
  const base = y + 0.21;
  const wallZ = z + front * (d / 2);
  const out: 1 | -1 = front > 0 ? 1 : -1;
  const brick = school ? "#7e4434" : (brickWalls[k % brickWalls.length] ?? "#6b2c2b");
  const roof = roofSlates[(k >>> 3) % roofSlates.length] ?? roofSlates[0];

  p.shell = { width: w, depth: d, base, height: h, first: m.vertexCount, end: 0 };
  p.entrance = [x, y + 0.22, z + front * (d / 2 + 0.063)];
  m.tag(p.id);

  // Bluestone base plinth + brick main body.
  m.box(x, y, z, w + 0.26, 0.21, d + 0.26, BLUESTONE_DARK);
  m.box(x, base, z, w, h, d, brick);

  // White sandstone stringcourses and tall white-mullioned windows on each floor.
  for (let f = 0; f < floors; f++) {
    const wy = base + 0.42 + f * story;
    for (let col = 0; col < 5; col++) {
      if (f === 0 && col === 2) continue;
      framedWindow(m, {
        axis: "z", wallPos: wallZ, out, along: x + ((col - 2) * (w - 0.9)) / 4, y: wy,
        width: 0.62, height: 0.78, frame: TRIM_WHITE, sill: SANDSTONE, glass: "#4c6a73",
        lit: (col + f + k) % 3 === 0, mullion: TRIM_WHITE,
      });
    }
    const band = base + (f + 1) * story - 0.06;
    m.box(x, band, z, w + 0.14, 0.09, d + 0.14, SANDSTONE);
  }

  // Twin stepped gables facing the street, pitched roof behind, and central hoisting beam.
  const eave = base + h;
  const gableRise = 1.12;
  const halfW = w * 0.48;
  for (const gx of [x - w * 0.25, x + w * 0.25]) {
    steppedGable(m, gx, eave, wallZ - front * 0.06, halfW, gableRise, brick);
    steppedGable(m, gx, eave, z - front * (d / 2 - 0.06), halfW, gableRise, brick);
    canalRoof(m, gx, eave, z, halfW, d, gableRise, roof);
    hoistingBeam(m, gx, eave + gableRise * 0.76, wallZ, front);
  }

  // Stately Dutch commercial entrance with white surround and dark green double doors.
  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along: x, y: base,
    width: 1.14, height: 1.08, style: "commercial", leaf: "#234235", frame: TRIM_WHITE,
    threshold: BLUESTONE, glass: "#7fa4aa", lit: true,
  });
  m.box(x, base + 1.12, wallZ + front * 0.16, 1.54, 0.12, 0.42, SANDSTONE);
  m.box(x, y, wallZ + front * 0.36, 1.66, 0.14, 0.66, BLUESTONE);

  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, eave + gableRise + 0.65, z];
}

/** Draws a brick-arched Amsterdam canal bridge (grachtenbrug) with sandstone keystone, slim iron railings, and red bike strips. */
export function amsterdamArchedBridge(
  m: CitySolids,
  ch: number,
  z: number,
  b: number,
  channelWidth: number,
  road: string,
): void {
  const span = channelWidth + 1.38;
  const half = channelWidth / 2;
  const northHalf = Math.min(1.8, z - b - 0.03);
  const southHalf = 1.8;
  const totalZ = northHalf + southHalf;
  const cz = z + (southHalf - northHalf) / 2;

  // Brick abutments at both canal banks.
  for (const side of [-1, 1] as const) {
    m.box(ch + side * (half + 0.22), -0.32, cz, 0.62, 0.66, totalZ + 0.06, "#7b3d30");
    m.box(ch + side * (half + 0.22), 0.34, cz, 0.68, 0.07, totalZ + 0.1, BLUESTONE);
  }

  // Warm Dutch red-brown brick bridge spandrel and deck.
  m.box(ch, 0.06, cz, span, 0.29, totalZ, "#8c4a3b");
  pavingGround(m, ch, z, span + 0.04, 2.16, 0.355, road);
  // Red clinker bike-lane strips flanking the roadway across the bridge.
  for (const bz of [z - 1.24, z + 1.24]) {
    pavingGround(m, ch, bz, span - 0.08, 0.34, 0.357, BIKE_RED);
  }

  // Gentle brick arch vault and sandstone keystone visible on both canal faces.
  const archR = Math.min(half * 0.62, 1.95);
  for (const fz of [z - northHalf - 0.01, z + southHalf + 0.01]) {
    m.face(
      Array.from({ length: 10 }, (_, i): Point3 => {
        const a = (Math.PI * i) / 9;
        return [ch + archR * Math.cos(a), -0.14 + archR * 0.26 * Math.sin(a), fz];
      }),
      "#2d2422",
      0.85,
    );
    // Pale sandstone arch keystone at crown.
    m.box(ch, 0.26, fz, 0.28, 0.14, 0.08, SANDSTONE);
  }

  // Belgian bluestone deck curb + slim black wrought-iron Amsterdam railings with corner globe posts.
  const railSpan = span - 0.14;
  const posts = Math.max(6, Math.round(railSpan / 1.05));
  for (const rz of [z - northHalf + 0.07, z + southHalf - 0.07]) {
    m.box(ch, 0.35, rz, railSpan, 0.065, 0.11, BLUESTONE);
    m.box(ch, 0.78, rz, railSpan, 0.036, 0.038, IRON_BLACK);
    m.box(ch, 0.56, rz, railSpan, 0.022, 0.022, "#383e42");
    for (let i = 0; i <= posts; i++) {
      const px = ch - railSpan / 2 + (i * railSpan) / posts;
      const end = i === 0 || i === posts;
      m.box(px, 0.41, rz, end ? 0.085 : 0.03, end ? 0.44 : 0.38, end ? 0.085 : 0.03, IRON_BLACK);
      if (end) {
        m.box(px, 0.85, rz, 0.11, 0.11, 0.11, "#f7e7b8");
      }
    }
  }
}

/** Draws moored Amsterdam houseboats (woonboten) with roof gardens and open canal sloops clear of bridges and docks. */
export function amsterdamCanalBoats(
  m: CitySolids,
  ch: number,
  half: number,
  b: number,
  t: number,
  crossZ: readonly number[],
  dockZs: readonly number[],
): void {
  let idx = 0;
  for (let z = b + 4.4; z < t - 4.4; z += 5.4) {
    if (crossZ.some((bz) => Math.abs(z - bz) < 3.45)) continue;
    if (dockZs.some((dz) => Math.abs(z - dz) < 2.25)) continue;
    const side: -1 | 1 = idx % 2 === 0 ? -1 : 1;
    const bx = ch + side * (half - 1.18);
    if (idx % 3 === 2) {
      // Small open Dutch canal sloop (sloep).
      m.box(bx, -0.18, z, 0.86, 0.24, 2.55, "#3a2921");
      m.box(bx, 0.05, z, 0.74, 0.06, 2.25, "#c9a472");
      m.box(bx, 0.11, z - 0.55, 0.7, 0.07, 0.28, "#b08959");
      m.box(bx, 0.11, z + 0.45, 0.7, 0.07, 0.28, "#b08959");
    } else {
      // Classic moored Amsterdam houseboat (woonboot).
      const cabin = boatCabins[idx % boatCabins.length] ?? boatCabins[0];
      m.box(bx, -0.24, z, 1.24, 0.32, 4.15, "#2b2a29");
      m.box(bx, 0.07, z, 1.16, 0.08, 3.92, "#9c7c56");
      m.box(bx, 0.15, z - 0.08, 1.06, 0.66, 3.05, cabin);
      m.box(bx, 0.81, z - 0.08, 1.14, 0.08, 3.16, "#414548");
      // White-framed canal-side windows on both flanks.
      for (const flank of [-1, 1] as const) {
        for (const wz of [-0.95, -0.12, 0.7]) {
          m.box(bx + flank * 0.54, 0.42, z + wz, 0.03, 0.28, 0.52, TRIM_WHITE);
          m.box(bx + flank * 0.55, 0.45, z + wz, 0.02, 0.21, 0.42, "#7aa8ae");
        }
      }
      // Roof deck planter box with lush Dutch greenery.
      m.box(bx, 0.89, z + 0.35, 0.62, 0.14, 0.92, "#7c583c");
      m.box(bx, 1.02, z + 0.35, 0.56, 0.18, 0.84, "#4e7c4d");
      // Timber gangplank connecting houseboat to quay.
      m.box(bx + side * 0.72, 0.26, z + 1.32, 0.56, 0.05, 0.36, "#9c7a54");
    }
    idx++;
  }
}

/** Paints red clinker bike-lane accents (fietspaden) along the street edges of an Amsterdam block. */
export function amsterdamBikeLanes(m: CitySolids, x: number, z: number, w: number, d: number): void {
  // Narrow red clinker cycle strips flanking the central street corridor of each block.
  for (const side of [-1, 1] as const) {
    pavingGround(m, x, z + side * 0.96, w - 0.12, 0.34, 0.294, BIKE_RED);
    m.ground(x, z + side * 0.79, w - 0.18, 0.045, 0.297, BIKE_STRIPE);
  }
  // Red clinker cycling strip along both outer north/south perimeter avenues.
  for (const side of [-1, 1] as const) {
    pavingGround(m, x, z + side * (d / 2 + 0.42), w + 0.12, 0.44, 0.082, BIKE_RED);
    m.ground(x, z + side * (d / 2 + 0.65), w + 0.06, 0.05, 0.085, BIKE_STRIPE);
  }
}

/** Paints red clinker fietspad borders along both canal-side avenues (grachtenkades). */
export function amsterdamQuayBikeStrips(
  m: CitySolids,
  ch: number,
  half: number,
  b: number,
  t: number,
): void {
  const cz = (b + t) / 2;
  const span = t - b - 0.2;
  for (const side of [-1, 1] as const) {
    const laneX = ch + side * (half + 0.88);
    pavingGround(m, laneX, cz, 0.48, span, 0.082, BIKE_RED);
    m.ground(laneX + side * 0.25, cz, 0.05, span, 0.085, BIKE_STRIPE);
  }
}
