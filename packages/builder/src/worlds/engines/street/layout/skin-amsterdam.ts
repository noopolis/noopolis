// Amsterdam canal-belt (Grachtengordel) visual skin: narrow gabled canal houses
// (stepped trapgevel and bell klokgevel with hoisting beams), brick-arched bridges,
// moored houseboats (woonboten) and canal sloops, and red clinker bike-lane accents.
import { academicRoof, fanlight, shopAwning, warehouseShutter } from "./amsterdam-civic-art.ts";
import { parcelSeed as seed } from "../../../shared/layout/city-parcels.ts";
import { parkedFiets } from "./amsterdam-canal-life.ts";
import { parcelWalls } from "./parcel-walls.ts";
import { illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { framedDoor, framedWindow } from "./facade-openings.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { StreetLamp } from "./street-path-types.ts";
import type { StreetBuilding } from "./street-scene.ts";

export const AMSTERDAM_ROAD = "#8a7568";
export const AMSTERDAM_WATER = "#284c4b";
export const AMSTERDAM_WATER_LIGHT = "#3b6e6b";
export const AMSTERDAM_WATER_DEEP = "#335e5c";
export const AMSTERDAM_WALK = "#b89681";
export const AMSTERDAM_CROSSING = "#f5f1e6";
export const AMSTERDAM_CURB = "#9b978e";
export const AMSTERDAM_GVB_BLUE = "#005ca9";
export const AMSTERDAM_GVB_WHITE = "#f4f6f9";

const elmFoliage = ["#4a714c", "#587f53", "#3e6448", "#618655", "#476d50"] as const;
const brickWalls = ["#222426", "#6b2927", "#873c30", "#243d32", "#4e302c"] as const;
export const amsterdamBrick = (variant: number): string => brickWalls[variant % brickWalls.length]!;
const doorColors = ["#234235", "#5a2224", "#24384c", "#1f332c"] as const;
const roofSlates = ["#363a40", "#4a3833", "#2f353b", "#7a3b2e"] as const;

const TRIM_WHITE = "#f6f2e8";
const SANDSTONE = "#e8e0cf";
const BLUESTONE = "#888b86";
const BLUESTONE_DARK = "#626561";
const IRON_BLACK = "#262a2d";

export const isAmsterdamArt = (dressing?: StreetDressing): boolean =>
  dressing?.architecture === "amsterdam";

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
function neckGable(m: CitySolids, x: number, y: number, z: number, w: number, h: number, brick: string): void {
  m.box(x, y, z, w * .94, h * .31, .12, brick);
  m.box(x, y + h * .29, z, w * .48, h * .61, .12, brick);
  for (const side of [-1, 1]) {
    const s = x + side * w * .24;
    m.face([[s, y + h * .31, z], [s + side * w * .19, y + h * .31, z],
      [s, y + h * .63, z]], SANDSTONE);
  }
  m.box(x, y + h * .88, z, w * .58, .08, .19, TRIM_WHITE);
  m.box(x, y + h * .96, z, w * .42, .05, .15, SANDSTONE);
}

function spoutGable(m: CitySolids, x: number, y: number, z: number, w: number, h: number, brick: string): void {
  m.face([[x-w/2,y,z], [x+w/2,y,z], [x+w*.1,y+h*.8,z], [x-w*.1,y+h*.8,z]], brick);
  m.box(x, y+h*.78, z, w*.2, h*.22, .17, brick);
  m.box(x, y+h, z, w*.26, .07, .21, SANDSTONE);
}

function corniceGable(m: CitySolids, x: number, y: number, z: number, w: number, h: number, brick: string): void {
  m.box(x, y, z, w, h*.86, .18, brick);
  m.box(x, y+h*.86, z, w, h*.08, .27, SANDSTONE);
  m.box(x, y+h*.94, z, w, h*.06, .34, TRIM_WHITE);
}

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

/** Draws a grachtenpand with a parcel-specific gable, tall mullioned windows and a hoisting beam. */
export function amsterdamHouse(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id), x = p.x, z = p.z, front = -p.side;
  const rowHouse = p.lotWidth !== undefined;
  const attL = !!p.attachedLeft, attR = !!p.attachedRight;
  const { width: w, depth: d, base, height: h } = p.shell;
  const [doorX, doorY] = p.entrance;
  const y = .33;
  const brick = brickWalls[k % brickWalls.length] ?? brickWalls[0];
  const doorCol = doorColors[(k >>> 3) % doorColors.length] ?? doorColors[0];
  const roof = roofSlates[(k >>> 5) % roofSlates.length] ?? roofSlates[0];
  const gable = [steppedGable, bellGable, neckGable, spoutGable, corniceGable][p.facadeVariant ?? k % 3]!;
  const out: 1 | -1 = front > 0 ? 1 : -1;
  const wallZ = z + front * (d / 2);

  const leftX = x - w / 2;
  const rightX = x + w / 2;
  const bodyW = rightX - leftX;
  const bodyX = (leftX + rightX) / 2;
  const plinthL = attL ? leftX : x - w / 2 - 0.06;
  const plinthR = attR ? rightX : x + w / 2 + 0.06;
  const plinthW = plinthR - plinthL;
  const plinthX = (plinthL + plinthR) / 2;
  const capL = attL ? leftX : x - w / 2 - 0.075;
  const capR = attR ? rightX : x + w / 2 + 0.075;

  p.shell.first = m.vertexCount;
  m.tag(p.id);

  // Subtle shadow and clinker entry apron.
  m.ground(x, z + front * (rowHouse ? 1.94 : 2.04), Math.min(0.92, bodyW), rowHouse ? 0.92 : 1.38, y + 0.022, "#b58b73");
  // Belgian bluestone plinth (plint), flush on attached party-wall sides.
  m.box(plinthX, y, z, plinthW, 0.18, d + 0.12, BLUESTONE_DARK);
  m.box((capL + capR) / 2, y + 0.16, z, capR - capL, 0.04, d + 0.15, BLUESTONE);
  // Main tall brick canal-house body with independent inner half-walls strictly inside this parcel's span.
  parcelWalls(m, p, base, h, brick);
  // Crisp white wooden cornice band below the gable, clamped on attached sides.
  const eave = base + h;
  m.box(plinthX, eave - 0.06, z, plinthW, 0.1, d + 0.12, TRIM_WHITE);

  // Front and rear gables screen the pitched roof inside the parcel bounds.
  const gableRise = 1.18 + (k % 3) * 0.12;
  const gableW = attL || attR ? bodyW - 0.08 : w;
  const frontGableZ = wallZ - front * 0.06;
  const rearGableZ = z - front * (d / 2 - 0.06);
  gable(m, bodyX, eave, frontGableZ, gableW, gableRise, brick);
  gable(m, bodyX, eave, rearGableZ, gableW, gableRise, brick);
  canalRoof(m, bodyX, eave, z, bodyW, d, gableRise, roof, plinthL, plinthR);
  hoistingBeam(m, bodyX, eave + gableRise * 0.78, wallZ, front);

  // Attic loading shutter window centered in the gable beneath the hoisting beam.
  framedWindow(m, {
    axis: "z", wallPos: wallZ, out, along: x, y: eave + 0.2,
    width: 0.44, height: 0.52, frame: TRIM_WHITE, sill: SANDSTONE, glass: "#3f5761", mullion: TRIM_WHITE,
  });

  // Raised bluestone stoop (stoep) with slim iron handrail and tall canal-house door.
  m.box(doorX, y, wallZ + front * 0.28, 0.88, doorY - y, 0.56, BLUESTONE);
  m.box(doorX, y, wallZ + front * 0.62, 0.88, 0.11, 0.24, BLUESTONE_DARK);
  for (const side of [-1,1]) {
    const railX = doorX + side*.41;
    for (const reach of [.17,.54]) m.box(railX,y+.11,wallZ+front*reach,.035,.43,.035,IRON_BLACK);
    m.box(railX,y+.54,wallZ+front*.35,.045,.045,.46,IRON_BLACK);
  }
  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along: doorX, y: doorY, width: 0.58, height: 1.06,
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
  const upperRows = h >= 4 ? [base + 1.36, base + 2.21, base + 3.06] : h > 3.1 ? [base + 1.44, base + 2.32] : [base + 1.46];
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

  // The garden elevation faces the opposite quay on double-sided islands.
  const rear = z-front*d/2;
  for (const wx of [-.24,.24]) for (const wy of [base+.35,base+1.6]) {
    framedWindow(m, { axis: "z", wallPos: rear, out: out === 1 ? -1 : 1, along: x+wx*w, y: wy,
      width: .56, height: .83, frame: TRIM_WHITE, sill: BLUESTONE, glass: "#4b6469" });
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

  parkedFiets(m, x-w*.24, .35, wallZ+front*.35, 0);

  // Classic brick chimney stack near the ridge.
  m.box(x - w * 0.26, eave + gableRise * 0.55, z - front * 0.55, 0.34, 0.72, 0.36, brick);
  m.box(x - w * 0.26, eave + gableRise * 0.55 + 0.7, z - front * 0.55, 0.42, 0.08, 0.44, SANDSTONE);

  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, eave + gableRise + 0.55, z];
}

/** Draws a Dutch canal-belt merchant warehouse (pakhuis) or brick office with twin stepped gables and hoisting beam. */
export function amsterdamWorkplace(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id), x = p.x, z = p.z, front = -p.side, school = p.kind === "school" || p.use === "museum" || p.use === "library";
  const { width: w, depth: d, base, height: h } = p.shell;
  const [doorX, doorY] = p.entrance;
  const y = .31;
  const bodyHeight = h > 4 ? h - (school ? 1.64 : 1.14) : h;
  const eave = base + bodyHeight;
  const floors = Math.max(1,Math.floor(bodyHeight / 1.27)), story = bodyHeight/floors;
  const retail = ["cafe","restaurant","market"].includes(p.use);
  const wallZ = z + front * (d / 2);
  const out: 1 | -1 = front > 0 ? 1 : -1;
  const brick = school ? "#7e4434" : (brickWalls[k % brickWalls.length] ?? "#6b2c2b");
  const roof = roofSlates[(k >>> 3) % roofSlates.length] ?? roofSlates[0];

  p.shell.first = m.vertexCount;
  m.tag(p.id);

  // Bluestone base plinth + brick main body.
  m.box(x, y, z, w + 0.26, 0.21, d + 0.26, BLUESTONE_DARK);
  m.box(x, base, z, w, bodyHeight, d, brick);

  // White sandstone stringcourses and tall white-mullioned windows on each floor.
  for (let f = 0; f < floors; f++) {
    const wy = base + 0.42 + f * story;
    for (let col = 0; col < 5; col++) {
      if (col === 2 && (f === 0 || !school)) {
        if (f > 0) warehouseShutter(m,x,wy-.12,wallZ,front);
        continue;
      }
      const wx = x + ((col - 2) * (w - 0.9)) / 4;
      if (school) fanlight(m,wx,wy+.78,wallZ,front,.62);
      framedWindow(m, {
        axis: "z", wallPos: wallZ, out, along: wx, y: wy,
        width: !school && f === 0 ? .85 : .62, height: 0.78, frame: TRIM_WHITE, sill: SANDSTONE, glass: "#4c6a73",
        lit: f === 0 || (col + f + k) % 3 === 0, mullion: TRIM_WHITE,
      });
    }
    const band = base + (f + 1) * story - 0.06;
    m.box(x, band, z, w + 0.14, 0.09, d + 0.14, SANDSTONE);
  }

  const gableRise = 1.3;
  if (school) academicRoof(m,p,eave,front);
  else {
    const gable = k % 2 ? steppedGable : bellGable;
    for (const end of [-1,1]) gable(m,x,eave,z+end*(d/2-.08),w-.12,gableRise,brick);
    canalRoof(m,x,eave,z,w,d,gableRise,roof);
    hoistingBeam(m,x,eave+gableRise*.78,wallZ,front);
    warehouseShutter(m,x,eave-.15,wallZ,front);
  }
  // Canal corners have windows on the return street as well as on the quay.
  for (const side of [-1,1] as const) for (const dz of [-.26,0,.26]) for (let f=0; f<floors; f++)
    framedWindow(m, { axis: "x", wallPos: x+side*w/2, out: side, along: z+dz*d,
      y: base+.35+f*story, width: .56, height: .79, frame: TRIM_WHITE, glass: "#4b6469", lit: f===0 });
  const rearZ = z-front*d/2;
  for (let f=0; f<floors; f++) for (const dx of [-.36,-.18,0,.18,.36]) {
    const wx = x+dx*w, wy = base+.35+f*story;
    framedWindow(m,{ axis:"z",wallPos:rearZ,out:out === 1 ? -1 : 1,along:wx,y:wy,width:.62,height:.83,
      frame:TRIM_WHITE,glass:"#506a70",sill:SANDSTONE });
    if (school) fanlight(m,wx,wy+.83,rearZ,-front,.62);
  }
  if (retail) shopAwning(m,p,wallZ,front);

  // Stately Dutch commercial entrance with white surround and dark green double doors.
  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along: doorX, y: doorY,
    width: 1.14, height: 1.08, style: "commercial", leaf: "#234235", frame: TRIM_WHITE,
    threshold: BLUESTONE, glass: "#7fa4aa", lit: true,
  });
  m.box(x, base + 1.12, wallZ + front * 0.16, 1.54, 0.12, 0.42, SANDSTONE);
  m.box(x, y, wallZ + front * 0.36, 1.66, 0.14, 0.66, BLUESTONE);

  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, eave + gableRise + 0.65, z];
}
