// Parisian Haussmann and Marais visual skin: Lutetian limestone facades with rusticated bases,
// tall French windows, charcoal wrought-iron balconies, standing-seam zinc 45-degree mansard roofs
// with lucarnes and terracotta mitrons, candelabre street lamps, Wallace fountains, and Morris columns.
import { parcelSeed as seed } from "../../../shared/layout/city-parcels.ts";
import { illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids, Material } from "../../../shared/layout/city-solids.ts";
import { clockFace, dome, drum } from "./civic-parts.ts";
import { framedDoor, framedWindow } from "./facade-openings.ts";
import { parcelWalls } from "./parcel-walls.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { StreetLamp } from "./street-path-types.ts";
import type { StreetBuilding } from "./street-scene.ts";
import { workplaceDetails } from "./workplace-details.ts";

export const PARIS_WATER = "#4a605d";
export const PARIS_WATER_DEEP = "#3d4e47";
export const PARIS_ROAD = "#63676b";
export const PARIS_WALK = "#8f8d88";
export const PARIS_IDFM_BLUE = "#6ec4e8";
export const PARIS_RATP_GREEN = "#00aa91";
export const PARIS_VERT_WAGON = "#233b34";
export const PARIS_LIMESTONE = "#d4c5ab";

const LIMESTONE_TONES = ["#d4c5ab", "#dac8b4", "#cfc3a5", "#c8beaa", "#a69684"] as const;
const PLANE_FOLIAGE = ["#5c7c48", "#6b8a52", "#4e6d3e", "#769358", "#587646"] as const;
const DOOR_TONES = ["#233b34", "#3b2c24", "#27343f", "#4c2628"] as const;
const AWNING_TONES = ["#7c282b", "#233b34", "#273e5c", "#5c342e"] as const;

const LIMESTONE_PLINTH = "#a69684";
const LIMESTONE_CORNICE = "#e6dcc8";
const ZINC_LIT = "#7d8794";
const ZINC_SHADE = "#5d6878";
const ZINC_CROWN = "#6e747c";
const ANGERS_SLATE = "#4c5259";
const IRON_CHARCOAL = "#292c30";
const MITRON_TERRACOTTA = "#a45d3c";
const WINDOW_GLASS = "#465e6b";
const WINDOW_MULLION = "#2c3136";

export const isParisArt = (dressing?: StreetDressing): boolean =>
  dressing?.architecture === "paris";

export const parisLimestone = (variant: number): string => {
  const len = LIMESTONE_TONES.length;
  return LIMESTONE_TONES[((variant % len) + len) % len] ?? PARIS_LIMESTONE;
};

export const parisPlaneTreeColor = (variant: number): string => {
  const len = PLANE_FOLIAGE.length;
  return PLANE_FOLIAGE[((variant % len) + len) % len] ?? PLANE_FOLIAGE[0];
};

/** Classic fluted dark-green/charcoal Parisian candelabre post with glazed warm hexagonal lantern. */
export function parisLantern(mesh: CitySolids, lamp: StreetLamp, scale: number, nx: number, nz: number): void {
  const [x, y, z] = lamp.base;
  const box = (height: number, offset: number, w: number, h: number, d: number, ink: Material): void =>
    mesh.box(
      x + offset * scale * nx,
      y + height * scale,
      z + offset * scale * nz,
      (nx ? d : w) * scale,
      h * scale,
      (nx ? w : d) * scale,
      ink,
    );
  box(0, 0, 0.28, 0.34, 0.28, "#212826");
  box(0.34, 0, 0.20, 0.16, 0.20, PARIS_VERT_WAGON);
  box(0.50, 0, 0.105, 1.88, 0.105, "#26302d");
  box(2.34, 0, 0.20, 0.08, 0.20, "#2f403b");
  box(2.42, 0, 0.30, 0.36, 0.30, illuminated("#f8dfa0"));
  box(2.78, 0, 0.36, 0.07, 0.36, "#212826");
  box(2.85, 0, 0.18, 0.13, 0.18, PARIS_VERT_WAGON);
}

/** 2.71 m vert wagon dark-green Wallace fountain: octagonal pedestal, 4 caryatid struts, and domed canopy. */
export function parisWallaceFountain(m: CitySolids, x: number, y: number, z: number): void {
  drum(m, x, y, z, 0.21, 0.06, "#1b2e28", 8);
  drum(m, x, y + 0.06, z, 0.17, 0.32, PARIS_VERT_WAGON, 8);
  drum(m, x, y + 0.38, z, 0.20, 0.04, "#2b463d", 8);
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) m.box(x + sx * 0.11, y + 0.42, z + sz * 0.11, 0.048, 0.36, 0.048, PARIS_VERT_WAGON);
  }
  m.box(x, y + 0.42, z, 0.032, 0.28, 0.032, "#8db4bc");
  dome(m, x, y + 0.78, z, 0.19, PARIS_VERT_WAGON, 0.24, 8);
  m.box(x, y + 1.02, z, 0.045, 0.11, 0.045, "#2b463d");
}

/** Vert wagon cylindrical Morris poster column with scalloped cupola canopy and finial spire. */
export function parisMorrisColumn(m: CitySolids, x: number, y: number, z: number): void {
  const posters = ["#c83c2b", "#1e4f8c", "#d8a238", "#2e7356"] as const;
  drum(m, x, y, z, 0.27, 0.14, PARIS_VERT_WAGON, 12);
  drum(m, x, y + 0.14, z, 0.23, 0.98, "#e6dcc8", 12);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    m.box(x + Math.cos(a) * 0.225, y + 0.24, z + Math.sin(a) * 0.225, 0.04, 0.78, 0.22, posters[i]!, a);
  }
  drum(m, x, y + 1.12, z, 0.31, 0.08, "#2b4036", 6);
  for (let i = 0; i < 6; i++) {
    const a = (i * Math.PI) / 3;
    m.box(x + Math.cos(a) * 0.29, y + 1.07, z + Math.sin(a) * 0.29, 0.05, 0.06, 0.18, PARIS_VERT_WAGON, a);
  }
  dome(m, x, y + 1.20, z, 0.28, PARIS_VERT_WAGON, 0.28, 6);
  m.box(x, y + 1.48, z, 0.036, 0.22, 0.036, "#2b4036");
}

function frenchWindow(
  m: CitySolids,
  axis: "x" | "z",
  wallPos: number,
  out: 1 | -1,
  along: number,
  y: number,
  width: number,
  height: number,
  lit = false,
  mullions: "cross" | "vertical" = "cross",
): void {
  framedWindow(m, {
    axis, wallPos, out, along, y, width, height,
    frame: LIMESTONE_CORNICE, sill: LIMESTONE_PLINTH, glass: WINDOW_GLASS,
    lit, mullion: WINDOW_MULLION, mullions,
  });
}

/** Charcoal wrought-iron Haussmann balcony with stone slab, top rail, and vertical balusters. */
function ironBalcony(m: CitySolids, cx: number, wallZ: number, front: number, y: number, width: number): void {
  const depth = 0.28;
  const bz = wallZ + front * (depth / 2);
  const railZ = wallZ + front * (depth - 0.02);
  m.box(cx, y, bz, width, 0.055, depth, LIMESTONE_CORNICE);
  m.box(cx, y + 0.34, railZ, width + 0.02, 0.028, 0.028, IRON_CHARCOAL);
  m.box(cx, y + 0.18, railZ, width, 0.018, 0.018, IRON_CHARCOAL);
  for (const side of [-1, 1] as const) {
    const sx = cx + side * (width / 2 - 0.02);
    m.box(sx, y + 0.34, bz, 0.026, 0.028, depth, IRON_CHARCOAL);
    m.box(sx, y + 0.055, railZ, 0.026, 0.29, 0.026, IRON_CHARCOAL);
  }
  const posts = Math.max(4, Math.round(width / 0.26));
  for (let i = 1; i < posts; i++) {
    const px = cx - width / 2 + (i * width) / posts;
    m.box(px, y + 0.055, railZ, 0.016, 0.28, 0.016, IRON_CHARCOAL);
  }
}

/** Standing-seam 45-degree zinc or slate mansard roof with lucarne dormers and terracotta mitrons. */
function mansardRoof(
  m: CitySolids,
  x: number,
  eaveY: number,
  z: number,
  w: number,
  d: number,
  front: number,
  roofLit: string,
  roofShade: string,
  dormerCount: number,
  k: number,
): number {
  const rise = 0.78;
  const inset = 0.56;
  const ow = w + 0.16;
  const od = d + 0.16;
  const tw = Math.max(0.7, ow - inset * 2);
  const td = Math.max(0.7, od - inset * 2);
  const x0 = x - ow / 2;
  const x1 = x + ow / 2;
  const z0 = z - od / 2;
  const z1 = z + od / 2;
  const tx0 = x - tw / 2;
  const tx1 = x + tw / 2;
  const tz0 = z - td / 2;
  const tz1 = z + td / 2;
  const topY = eaveY + rise;

  m.face([[x0, eaveY, z1], [x1, eaveY, z1], [tx1, topY, tz1], [tx0, topY, tz1]], roofLit);
  m.face([[x1, eaveY, z0], [x0, eaveY, z0], [tx0, topY, tz0], [tx1, topY, tz0]], roofShade, 0.78);
  m.face([[x0, eaveY, z0], [x0, eaveY, z1], [tx0, topY, tz1], [tx0, topY, tz0]], roofShade, 0.84);
  m.face([[x1, eaveY, z1], [x1, eaveY, z0], [tx1, topY, tz0], [tx1, topY, tz1]], roofLit, 0.9);
  m.box(x, topY, z, tw + 0.06, 0.06, td + 0.06, ZINC_CROWN);
  m.ground(x, z, tw - 0.04, td - 0.04, topY + 0.064, roofShade);

  // Standing-seam zinc ribs along the front mansard slope.
  const seams = Math.max(4, Math.floor(tw / 0.48));
  for (let i = 0; i <= seams; i++) {
    const sx = tx0 + (i * tw) / seams;
    const fz = front > 0 ? z1 : z0;
    const tfz = front > 0 ? tz1 : tz0;
    m.face(
      [[sx - 0.015, eaveY, fz + front * 0.01], [sx + 0.015, eaveY, fz + front * 0.01],
        [sx + 0.015, topY, tfz + front * 0.01], [sx - 0.015, topY, tfz + front * 0.01]],
      ZINC_SHADE,
      0.88,
    );
  }

  // Dormer windows (lucarnes) projecting from the front slope.
  const out: 1 | -1 = front > 0 ? 1 : -1;
  const dormerZ = z + front * (od / 2 - inset * 0.52);
  const dormerFaceZ = dormerZ + front * 0.2;
  const span = Math.max(0.45, tw - 0.45);
  for (let i = 0; i < dormerCount; i++) {
    const dx = dormerCount === 1 ? x : x - span / 2 + (i * span) / (dormerCount - 1);
    m.box(dx, eaveY + 0.1, dormerZ, 0.48, 0.5, 0.4, LIMESTONE_CORNICE);
    m.roof(dx, eaveY + 0.6, dormerZ, 0.56, 0.2, 0.46, roofShade, LIMESTONE_CORNICE, 0.12);
    frenchWindow(m, "z", dormerFaceZ, out, dx, eaveY + 0.16, 0.32, 0.38, (k + i) % 3 === 0, "vertical");
  }

  // Chimney stack with terracotta chimney pots (mitrons).
  const cx = x - w * 0.24;
  const cz = z - front * 0.22;
  m.box(cx, topY - 0.04, cz, 0.46, 0.42, 0.24, LIMESTONE_CORNICE);
  for (const px of [-0.14, 0, 0.14]) m.box(cx + px, topY + 0.38, cz, 0.08, 0.22, 0.08, MITRON_TERRACOTTA);
  return topY + 0.07;
}

/** Porte-cochere arched double carriage entrance with limestone surround and keystone. */
function porteCochere(
  m: CitySolids, along: number, y: number, wallZ: number, front: number,
  out: 1 | -1, doorCol: string, lit: boolean, width = 0.78,
): void {
  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along, y, width, height: 1.08,
    style: "commercial", leaf: doorCol, frame: LIMESTONE_CORNICE,
    threshold: LIMESTONE_PLINTH, glass: "#6b8896", lit,
  });
  m.box(along, y + 1.08, wallZ + front * 0.06, width + 0.18, 0.1, 0.14, LIMESTONE_CORNICE);
  m.box(along, y + 1.12, wallZ + front * 0.08, 0.16, 0.14, 0.16, LIMESTONE_PLINTH);
}

/** Striped Parisian brasserie or boutique awning. */
function brasserieAwning(m: CitySolids, cx: number, y: number, wallZ: number, front: number, width: number, accent: string): void {
  const stripes = 5, sw = width / stripes, z0 = wallZ + front * 0.02, z1 = wallZ + front * 0.46;
  for (let i = 0; i < stripes; i++) {
    const sx = cx - width / 2 + (i + 0.5) * sw;
    const color = i % 2 === 0 ? accent : "#f2ece0";
    m.face([[sx - sw / 2, y + 0.04, z0], [sx + sw / 2, y + 0.04, z0], [sx + sw / 2, y - 0.2, z1], [sx - sw / 2, y - 0.2, z1]], color, 0.95);
    m.box(sx, y - 0.27, z1, sw, 0.08, 0.025, color);
  }
}

/** Draws a Haussmann residential limestone building with wrought-iron balconies, zinc mansard, and porte-cochere. */
export function parisHouse(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id), { x, z, shell: { width: w, depth: d, base, height: h } } = p;
  const front = -p.side, [doorX, doorY] = p.entrance, y = 0.33;
  const wall = parisLimestone(k), doorCol = DOOR_TONES[(k >>> 3) % DOOR_TONES.length] ?? DOOR_TONES[0];
  const out: 1 | -1 = front > 0 ? 1 : -1, wallZ = z + front * (d / 2);

  p.shell.first = m.vertexCount;
  m.tag(p.id);
  m.ground(x, z + front * 2.04, Math.min(0.92, w), 1.38, y + 0.022, PARIS_WALK);
  m.box(x, y, z, w + 0.12, 0.20, d + 0.12, LIMESTONE_PLINTH);
  parcelWalls(m, p, base, h, wall);

  const rustH = Math.min(1.05, h * 0.42);
  m.box(x, base, z, w + 0.04, rustH, d + 0.04, "#c8beaa");
  for (const ry of [base + 0.34, base + 0.68]) {
    if (ry < base + rustH) m.box(x, ry, wallZ + front * 0.025, w + 0.04, 0.03, 0.03, LIMESTONE_PLINTH);
  }

  const eave = base + h;
  m.box(x, eave - 0.06, z, w + 0.18, 0.1, d + 0.18, LIMESTONE_CORNICE);
  const top = mansardRoof(m, x, eave + 0.04, z, w, d, front, ZINC_LIT, ZINC_SHADE, w > 3 ? 2 : 1, k);
  porteCochere(m, doorX, doorY, wallZ, front, out, doorCol, k % 2 === 0);

  for (const wx of [-w * 0.28, -w * 0.02]) {
    frenchWindow(m, "z", wallZ, out, x + wx, base + 0.24, 0.48, 0.82, (k + (wx < 0 ? 1 : 0)) % 3 === 0);
  }

  const upperRows = h >= 3.8 ? [base + 1.24, base + 2.18, base + 3.06] : h > 2.4 ? [base + 1.24, base + 2.14] : [base + 1.24];
  for (const [rowIdx, wy] of upperRows.entries()) {
    if (wy + 0.68 > eave - 0.08) continue;
    for (const [bayIdx, bx] of [-w * 0.30, 0, w * 0.30].entries()) {
      frenchWindow(m, "z", wallZ, out, x + bx, wy, 0.46, 0.72, (k + rowIdx + bayIdx) % 4 === 0);
    }
    if (rowIdx === 0 || rowIdx === upperRows.length - 1) ironBalcony(m, x, wallZ, front, wy - 0.03, w * 0.84);
  }

  const rear = z - front * (d / 2);
  for (const wx of [-0.24, 0.24]) {
    for (const wy of [base + 0.34, base + 1.44]) {
      if (wy + 0.68 <= eave - 0.06) frenchWindow(m, "z", rear, out === 1 ? -1 : 1, x + wx * w, wy, 0.5, 0.76);
    }
  }
  for (const side of [-1, 1] as const) {
    for (const wz of [-0.72, 0.72]) frenchWindow(m, "x", x + side * (w / 2), side, z + wz, base + 0.42, 0.46, 0.72);
  }

  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, top + 0.55, z];
}

/** Draws a Parisian limestone civic, commercial, or brasserie workplace with arcade/shopfront, iron balconies, and mansard. */
export function parisWorkplace(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id), school = p.kind === "school" || p.use === "museum" || p.use === "library";
  const { x, z, shell: { width: w, depth: d, base, height: h } } = p;
  const front = -p.side, [doorX, doorY] = p.entrance, y = 0.31;
  const bodyH = h > 3.6 ? h - 0.72 : h, eave = base + bodyH;
  const floors = Math.max(1, Math.floor(bodyH / 1.32)), story = bodyH / floors;
  const retail = ["cafe", "restaurant", "market", "shop"].includes(p.use);
  const wall = school ? "#dac8b4" : parisLimestone(k + 1);
  const awning = AWNING_TONES[(k >>> 4) % AWNING_TONES.length] ?? AWNING_TONES[0];
  const out: 1 | -1 = front > 0 ? 1 : -1, wallZ = z + front * (d / 2);

  p.shell.first = m.vertexCount;
  m.tag(p.id);
  m.ground(x + 0.2, z + 0.28, w + 0.96, d + 0.86, y + 0.018, PARIS_WALK);
  m.box(x, y, z, w + 0.24, 0.21, d + 0.24, LIMESTONE_PLINTH);
  m.box(x, base, z, w, bodyH, d, wall);
  m.box(x, base, z, w + 0.06, Math.min(1.16, bodyH), d + 0.06, "#c8beaa");

  for (let f = 0; f < floors; f++) {
    const wy = base + 0.34 + f * story;
    for (const side of [-1, 1] as const) {
      for (let col = 0; col < 6; col++) {
        if (f === 0 && side === front && (col === 2 || col === 3)) continue;
        frenchWindow(
          m, "z", z + side * (d / 2), side, x + ((col - 2.5) * w) / 6.5, wy,
          f === 0 && side === front ? 0.68 : 0.52, f === 0 && side === front ? 0.84 : 0.72,
          (f === 0 && side === front) || (col + f + k) % 3 === 0,
        );
      }
      for (let col = 0; col < 3; col++) {
        frenchWindow(m, "x", x + side * (w / 2), side, z + (col - 1) * 1.04, wy, 0.56, 0.68, (col + f + k) % 4 === 1);
      }
    }
    m.box(x, base + (f + 1) * story - 0.08, z, w + 0.14, 0.08, d + 0.14, LIMESTONE_CORNICE);
    if (f === 1 || (floors >= 3 && f === floors - 1)) ironBalcony(m, x, wallZ, front, wy - 0.04, w * 0.88);
  }

  if (retail) {
    for (const side of [-1, 1] as const) brasserieAwning(m, x + side * (w * 0.3), y + 1.32, wallZ, front, w * 0.28, awning);
  }

  m.box(x, eave - 0.04, z, w + 0.24, 0.12, d + 0.24, LIMESTONE_CORNICE);
  const top = mansardRoof(m, x, eave + 0.08, z, w, d, front, school ? ANGERS_SLATE : ZINC_LIT, school ? "#3d434a" : ZINC_SHADE, 3, k);
  if (school) {
    m.box(x, top, z, 0.96, 0.78, 0.92, LIMESTONE_CORNICE);
    clockFace(m, x, top + 0.38, z + front * 0.47, front, 0.22);
    m.roof(x, top + 0.78, z, 1.08, 0.48, 1.04, ANGERS_SLATE, LIMESTONE_CORNICE, 0.42);
  }

  porteCochere(m, doorX, doorY, wallZ, front, out, PARIS_VERT_WAGON, true, 1.14);
  m.box(x, y, wallZ + front * 0.34, 1.66, 0.12, 0.64, LIMESTONE_PLINTH);

  if (!school) workplaceDetails(m, p, w, d, top);
  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, top + (school ? 1.3 : 0.65), z];
}
