// Florence historic centre visual skin: pietra forte palazzi and botteghe, warm intonaco
// townhouses with pietra serena trim and louvered persiane shutters, low-pitched terracotta
// roofs with gronda eaves, and wrought-iron lanterne with warm 2400 K amber globes.
import { parcelSeed as seed } from "../../../shared/layout/city-parcels.ts";
import { illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { framedDoor, framedWindow } from "./facade-openings.ts";
import { parcelWalls } from "./parcel-walls.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { StreetLamp } from "./street-path-types.ts";
import type { StreetBuilding } from "./street-scene.ts";

export const FLORENCE_ROAD = "#706d72";
export const FLORENCE_WALK = "#948d80";
export const FLORENCE_WATER = "#5d6552";
export const FLORENCE_WATER_LIGHT = "#707860";
export const FLORENCE_WATER_DEEP = "#3f4638";
export const FLORENCE_PIETRA_FORTE = ["#bf8e5f", "#a87e55", "#8a6d4f", "#6e5a44"] as const;
export const FLORENCE_PIETRA_SERENA = "#737069";
export const FLORENCE_INTONACO = ["#e1ceae", "#d4be92", "#c8a45c", "#b88f6a", "#c9b99c"] as const;
export const FLORENCE_TERRACOTTA = ["#a06e3d", "#935e40", "#885a43", "#7d5544"] as const;
export const FLORENCE_SHUTTERS = ["#243432", "#3a2e25", "#2d3b34"] as const;
export const FLORENCE_LAMP_GLOW = "#f5cb78";
export const FLORENCE_TRAM_SILVER = "#b8adaa";
export const FLORENCE_TRAM_RED = "#cc363d";
export const FLORENCE_BUS_WHITE = "#f0f2f4";
export const FLORENCE_BUS_BLUE = "#2f5fd1";
export const FLORENCE_BUS_TEAL = "#007a78";
export const FLORENCE_CURB = "#858077";
export const FLORENCE_CROSSING = "#f2ede2";

const planeAndOakFoliage = ["#4f6e3f", "#5a7745", "#456238", "#637d4a"] as const;
const cypressFoliage = ["#2d4732", "#355038", "#263e2b"] as const;
const doorColors = ["#3a2c22", "#243432", "#4b3628", "#2d3b34"] as const;
const IRON_DARK = "#252729";
const IRON_MID = "#353436";
const TIMBER_EAVE = "#563e2c";
const LIME_MULLION = "#eae2d2";
const GLASS_DAY = "#445c63";

const pick = <T>(items: readonly T[], variant: number, fallback: T): T =>
  items[(variant >>> 0) % items.length] ?? fallback;

export const isFlorenceArt = (dressing?: StreetDressing): boolean =>
  dressing?.architecture === "florence";

export const florenceIntonaco = (variant: number): string =>
  pick(FLORENCE_INTONACO, variant, FLORENCE_INTONACO[0]);

export const florenceTerracotta = (variant: number): string =>
  pick(FLORENCE_TERRACOTTA, variant, FLORENCE_TERRACOTTA[0]);

export const florenceTreeColor = (variant: number): string =>
  pick(planeAndOakFoliage, variant, planeAndOakFoliage[0]);

export const florenceCypressColor = (variant: number): string =>
  pick(cypressFoliage, variant, cypressFoliage[0]);

/** Dark wrought-iron Florentine lampione with scrolled bracket and warm 2400 K amber globe. */
export function florenceLantern(mesh: CitySolids, lamp: StreetLamp, scale: number, nx: number, nz: number): void {
  const [x, y, z] = lamp.base;
  const box = (height: number, offset: number, w: number, h: number, d: number, ink: Material) =>
    mesh.box(
      x + offset * scale * nx,
      y + height * scale,
      z + offset * scale * nz,
      (nx ? d : w) * scale,
      h * scale,
      (nx ? w : d) * scale,
      ink,
    );

  // Fluted cast-iron base plinth, wrought-iron post, and scrolled bracket arm.
  box(0, 0, 0.25, 0.34, 0.25, IRON_DARK);
  box(0.34, 0, 0.16, 0.14, 0.16, IRON_MID);
  box(0.48, 0, 0.088, 1.94, 0.088, IRON_DARK);
  box(2.08, 0.14, 0.048, 0.055, 0.28, IRON_MID);
  box(2.2, 0.24, 0.04, 0.18, 0.08, IRON_MID);
  box(2.38, 0.26, 0.065, 0.065, 0.56, IRON_DARK);
  box(2.44, 0.16, 0.042, 0.08, 0.2, IRON_MID);
  // Suspended Florentine hexagonal lantern cage with warm amber globe and finial cap.
  box(2.3, 0.48, 0.14, 0.08, 0.14, IRON_DARK);
  box(2.0, 0.48, 0.26, 0.3, 0.26, illuminated(FLORENCE_LAMP_GLOW));
  box(1.94, 0.48, 0.16, 0.06, 0.16, IRON_DARK);
  box(2.38, 0.48, 0.32, 0.06, 0.32, IRON_DARK);
  box(2.44, 0.48, 0.12, 0.09, 0.12, IRON_MID);
}

/** Framed Florentine window flanked by louvered wooden persiane shutters when enabled. */
function florentineWindow(
  m: CitySolids,
  axis: "z" | "x",
  wallPos: number,
  out: 1 | -1,
  along: number,
  y: number,
  width: number,
  height: number,
  shutter: string,
  lit: boolean,
  withShutters: boolean,
): void {
  framedWindow(m, {
    axis, wallPos, out, along, y, width, height,
    frame: FLORENCE_PIETRA_SERENA, sill: FLORENCE_PIETRA_SERENA, glass: GLASS_DAY, lit, mullion: LIME_MULLION,
  });
  if (!withShutters || axis !== "z") return;
  const leafW = Math.max(0.14, width * 0.34);
  const leafH = height * 0.86;
  const leafY = y + height * 0.08;
  for (const side of [-1, 1] as const) {
    const sx = along + side * (width / 2 + leafW / 2 + 0.015);
    m.box(sx, leafY, wallPos + out * 0.042, leafW, leafH, 0.032, shutter);
    for (const frac of [0.22, 0.5, 0.78]) {
      m.box(sx, leafY + leafH * frac, wallPos + out * 0.06, leafW * 0.78, 0.025, 0.014, IRON_DARK);
    }
  }
}

/** Semicircular pietra serena / pietra forte stone arch cap over ground openings. */
function stoneArchCap(m: CitySolids, x: number, y: number, wallZ: number, front: number, span: number, ink: string): void {
  const radius = span / 2;
  const outer = radius + 0.08;
  const steps = 9;
  const pts: [number, number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const t = (Math.PI * i) / steps;
    pts.push([x + outer * Math.cos(t), y + outer * Math.sin(t), wallZ + front * 0.05]);
  }
  for (let i = steps; i >= 0; i--) {
    const t = (Math.PI * i) / steps;
    pts.push([x + radius * 0.88 * Math.cos(t), y + radius * 0.88 * Math.sin(t), wallZ + front * 0.05]);
  }
  m.face(pts, ink, 0.92);
  m.box(x, y - 0.02, wallZ + front * 0.045, span + 0.16, 0.055, 0.08, ink);
}

/** Low-pitched Tuscan terracotta roof with overhanging timber gronda eaves and ridge cap. */
function terracottaRoof(
  m: CitySolids,
  x: number,
  eave: number,
  z: number,
  w: number,
  d: number,
  rise: number,
  tile: string,
  wall: string,
  front: number,
  hip: number,
): void {
  const overW = w + 0.34;
  const overD = d + 0.34;
  m.box(x, eave - 0.04, z, overW, 0.065, overD, TIMBER_EAVE);
  const rafters = Math.max(4, Math.round(w / 0.45));
  for (let i = 0; i < rafters; i++) {
    const rx = x - w / 2 + 0.16 + (i * Math.max(0.2, w - 0.32)) / Math.max(1, rafters - 1);
    m.box(rx, eave - 0.09, z + front * (d / 2 + 0.1), 0.055, 0.055, 0.2, TIMBER_EAVE);
    m.box(rx, eave - 0.09, z - front * (d / 2 + 0.1), 0.055, 0.055, 0.2, TIMBER_EAVE);
  }
  m.roof(x, eave + 0.025, z, overW, rise, overD, tile, wall, hip);
  m.box(x, eave + rise + 0.01, z, Math.max(0.3, overW - hip * 2), 0.07, 0.12, tile);
  m.box(x - w * 0.24, eave + rise * 0.55, z - front * d * 0.22, 0.26, 0.46, 0.26, wall);
  m.box(x - w * 0.24, eave + rise * 0.55 + 0.46, z - front * d * 0.22, 0.34, 0.06, 0.34, tile);
}

/** Draws a Florentine townhouse/row house with pietra forte plinth, intonaco walls, pietra serena trim and persiane. */
export function florenceHouse(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id), x = p.x, z = p.z, front = -p.side;
  const { width: w, depth: d, base, height: h } = p.shell;
  const [doorX, doorY] = p.entrance;
  const y = 0.33, wallZ = z + front * (d / 2);
  const out: 1 | -1 = front > 0 ? 1 : -1;
  const rearOut: 1 | -1 = out === 1 ? -1 : 1;

  const intonaco = florenceIntonaco(k);
  const plinthStone = pick(FLORENCE_PIETRA_FORTE, k >>> 2, FLORENCE_PIETRA_FORTE[2]);
  const roofTile = florenceTerracotta(k >>> 4);
  const shutter = pick(FLORENCE_SHUTTERS, k >>> 6, FLORENCE_SHUTTERS[0]);
  const doorCol = pick(doorColors, k >>> 8, doorColors[0]);

  p.shell.first = m.vertexCount;
  m.tag(p.id);

  // Lastrico entry apron, pietra forte plinth, pietra serena cap, and warm intonaco body.
  m.ground(x, z + front * 2.02, Math.min(0.94, w), 1.32, y + 0.02, FLORENCE_WALK);
  m.box(x, y, z, w + 0.1, 0.2, d + 0.1, plinthStone);
  m.box(x, y + 0.2, z, w + 0.14, 0.045, d + 0.14, FLORENCE_PIETRA_SERENA);
  parcelWalls(m, p, base, h, intonaco);

  // Pietra serena marcapiano stringcourses and low-pitched terracotta roof with gronda eaves.
  const eave = base + h;
  m.box(x, base + Math.min(1.12, h * 0.38), z, w + 0.1, 0.065, d + 0.1, FLORENCE_PIETRA_SERENA);
  if (h > 2.8) m.box(x, base + h * 0.68, z, w + 0.08, 0.055, d + 0.08, FLORENCE_PIETRA_SERENA);
  m.box(x, eave - 0.07, z, w + 0.14, 0.07, d + 0.14, FLORENCE_PIETRA_SERENA);
  const roofRise = Math.min(0.64, Math.max(0.38, w * 0.2));
  terracottaRoof(m, x, eave, z, w, d, roofRise, roofTile, intonaco, front, k % 2 === 0 ? Math.min(w * 0.26, d * 0.26) : 0);

  // Recessed timber portal with pietra serena surround and threshold step.
  m.box(doorX, y, wallZ + front * 0.14, 0.82, Math.max(0.06, doorY - y), 0.28, FLORENCE_PIETRA_SERENA);
  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along: doorX, y: doorY, width: 0.56, height: 1.0,
    style: "residential", leaf: doorCol, frame: FLORENCE_PIETRA_SERENA, threshold: FLORENCE_PIETRA_SERENA,
    glass: "#75949a", lit: k % 2 === 0,
  });

  // Ground and upper windows with pietra serena frames and louvered persiane shutters.
  for (const wx of [-w * 0.28, -w * 0.02]) {
    florentineWindow(m, "z", wallZ, out, x + wx, base + 0.32, 0.46, 0.68, shutter, (k + (wx < 0 ? 1 : 0)) % 3 === 0, true);
  }
  const rows = h >= 3.8 ? [base + 1.32, base + 2.2, base + 3.05] : h > 2.8 ? [base + 1.36, base + 2.24] : [base + 1.38];
  const bays = w >= 2.9 ? [-w * 0.32, 0, w * 0.32] : [-w * 0.24, w * 0.24];
  for (const [ri, wy] of rows.entries()) {
    if (wy + 0.68 > eave - 0.14) continue;
    for (const [bi, bx] of bays.entries()) {
      florentineWindow(m, "z", wallZ, out, x + bx, wy, 0.44, 0.64, shutter, (k + ri + bi) % 4 === 0, true);
    }
  }

  const rearZ = z - front * (d / 2);
  for (const bx of [-0.24, 0.24]) {
    for (const wy of [base + 0.34, base + 1.44]) {
      if (wy + 0.64 <= eave - 0.14) {
        florentineWindow(m, "z", rearZ, rearOut, x + bx * w, wy, 0.46, 0.66, shutter, false, false);
      }
    }
  }

  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, eave + roofRise + 0.35, z];
}

/** Draws a Florentine palazzo/bottega with rusticated pietra forte base, panca di via, arched openings and cornicione. */
export function florenceWorkplace(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id), x = p.x, z = p.z, front = -p.side;
  const { width: w, depth: d, base, height: h } = p.shell;
  const [doorX, doorY] = p.entrance;
  const y = 0.31;
  const civic = p.kind === "school" || p.use === "museum" || p.use === "library" || p.use === "townhall";
  const bodyH = h > 3.6 ? h - 0.56 : h;
  const eave = base + bodyH;
  const floors = Math.max(1, Math.floor(bodyH / 1.24));
  const story = bodyH / floors;
  const wallZ = z + front * (d / 2);
  const out: 1 | -1 = front > 0 ? 1 : -1;
  const rearOut: 1 | -1 = out === 1 ? -1 : 1;

  const baseStone = pick(FLORENCE_PIETRA_FORTE, k, FLORENCE_PIETRA_FORTE[0]);
  const upperWall = civic ? pick(FLORENCE_PIETRA_FORTE, k + 1, FLORENCE_PIETRA_FORTE[1]) : florenceIntonaco(k >>> 2);
  const roofTile = florenceTerracotta(k >>> 4);
  const shutter = pick(FLORENCE_SHUTTERS, k >>> 6, FLORENCE_SHUTTERS[0]);

  p.shell.first = m.vertexCount;
  m.tag(p.id);

  // Heavy pietra forte base plinth, rusticated bugnato ground storey, and upper facade.
  const groundH = Math.min(story, bodyH);
  m.box(x, y, z, w + 0.24, 0.22, d + 0.24, FLORENCE_PIETRA_FORTE[2]);
  m.box(x, base, z, w + 0.04, groundH, d + 0.04, baseStone);
  for (let cy = base + 0.28; cy < base + groundH - 0.14; cy += 0.3) {
    m.box(x, cy, z, w + 0.08, 0.04, d + 0.08, FLORENCE_PIETRA_FORTE[1]);
  }
  if (bodyH > groundH) m.box(x, base + groundH, z, w, bodyH - groundH, d, upperWall);

  // Built-in panca di via stone seating bench along the street front flanking the portal.
  for (const side of [-1, 1] as const) {
    const benchW = Math.max(0.55, w * 0.28);
    const benchX = x + side * (w / 2 - benchW / 2 - 0.12);
    m.box(benchX, y + 0.04, wallZ + front * 0.19, benchW, 0.24, 0.34, FLORENCE_PIETRA_FORTE[1]);
    m.box(benchX, y + 0.28, wallZ + front * 0.2, benchW + 0.06, 0.055, 0.38, FLORENCE_PIETRA_SERENA);
  }

  // Arched ground bottega openings, upper pietra serena windows, return and rear windows.
  const rearZ = z - front * (d / 2);
  for (let f = 0; f < floors; f++) {
    const wy = base + 0.34 + f * story;
    for (let col = 0; col < 5; col++) {
      if (f === 0 && col === 2) continue;
      const wx = x + ((col - 2) * (w - 0.92)) / 4;
      if (f === 0) stoneArchCap(m, wx, wy + 0.82, wallZ, front, 0.72, FLORENCE_PIETRA_SERENA);
      else m.box(wx, wy + 0.76, wallZ + front * 0.045, 0.68, 0.075, 0.09, FLORENCE_PIETRA_SERENA);
      florentineWindow(
        m, "z", wallZ, out, wx, wy, f === 0 ? 0.72 : 0.54, f === 0 ? 0.82 : 0.72,
        shutter, f === 0 || (col + f + k) % 3 === 0, f > 0 && !civic,
      );
    }
    for (const side of [-1, 1] as const) {
      for (const dz of [-0.26, 0, 0.26]) {
        florentineWindow(m, "x", x + side * (w / 2), side, z + dz * d, wy, 0.52, 0.74, shutter, f === 0, false);
      }
    }
    for (const dx of [-0.34, -0.17, 0, 0.17, 0.34]) {
      florentineWindow(m, "z", rearZ, rearOut, x + dx * w, wy, 0.54, 0.74, shutter, false, false);
    }
    m.box(x, base + (f + 1) * story - 0.05, z, w + 0.14, 0.08, d + 0.14, FLORENCE_PIETRA_SERENA);
  }

  // Central arched palazzo portal with pietra serena voussoir arch and double doors.
  stoneArchCap(m, doorX, doorY + 1.06, wallZ, front, 1.08, FLORENCE_PIETRA_SERENA);
  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along: doorX, y: doorY, width: 1.06, height: 1.06,
    style: "commercial", leaf: "#3a291e", frame: FLORENCE_PIETRA_SERENA, threshold: FLORENCE_PIETRA_SERENA,
    glass: "#75949a", lit: true,
  });

  // Projecting Renaissance cornicione cornice and low-pitched hipped terracotta roof.
  m.box(x, eave - 0.02, z, w + 0.18, 0.08, d + 0.18, FLORENCE_PIETRA_SERENA);
  m.box(x, eave + 0.06, z, w + 0.34, 0.1, d + 0.34, FLORENCE_PIETRA_FORTE[1]);
  const roofRise = Math.min(0.76, Math.max(0.46, Math.min(w, d) * 0.18));
  terracottaRoof(m, x, eave + 0.16, z, w, d, roofRise, roofTile, upperWall, front, Math.min(w, d) * 0.28);

  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, eave + 0.16 + roofRise + 0.35, z];
}
