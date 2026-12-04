// Berlin Altbau architecture, Hinterhof courtyards, Berliner Gehwegplatten sidewalks
// and warm BVG-yellow transit accents when the Berlin skin dresses a street layout.
import { illuminated, type CitySolids, type Material } from "../../../shared/layout/city-solids.ts";
import { framedDoor, framedWindow } from "./facade-openings.ts";
import { pavingGround } from "./street-paving.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { StreetBuilding } from "./street-scene.ts";
import { workplaceDetails } from "./workplace-details.ts";

const STUCCO = ["#efe1c6", "#e3c38d", "#d49a7e", "#c8d2bc", "#c2cad0", "#e7d2b4"] as const;
const MANSARD_TILE = ["#b65d43", "#a74f3a", "#c46b4c", "#9a4b38"] as const;
const AWNING_ACCENT = ["#3b694e", "#8c3b3b", "#d49b38", "#3d5f82"] as const;
const CORNICE = "#f4ecdc";
const PLINTH = "#beb5a2";
const PLINTH_DARK = "#9e9686";
const ZINC_CAP = "#666d73";
const FLAGSTONE = "#d8d2c5";
const MOSAIC = "#a8a194";
const COBBLE = "#b4ac9d";
export const BERLIN_ROAD = "#697176";
export const BERLIN_SIDE_LANE = "#8e887d";
export const BERLIN_SPREE_WATER = "#578e96";
export const BERLIN_FLAGSTONE = FLAGSTONE;
export const BERLIN_BVG_YELLOW = "#f0c419";
export const BERLIN_IRON = "#354643";
export const BERLIN_LINDEN_FOLIAGE = ["#5c8d52", "#6c9e5d", "#4f7e49", "#78a665", "#5f935a"] as const;
const BVG_YELLOW = BERLIN_BVG_YELLOW;
const BVG_DARK = "#2e3236";
const BVG_GREEN = "#1f6b45";
const IRON = BERLIN_IRON;

function seed(id: string): number {
  let n = 2166136261;
  for (const ch of id) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
}

/** Draws a striped Spati/cafe awning projecting from a Z-facing wall. */
function stripedAwning(
  m: CitySolids,
  cx: number,
  y: number,
  wallZ: number,
  front: number,
  width: number,
  accent: string,
): void {
  const stripes = 5;
  const sw = width / stripes;
  const proj = 0.44;
  const drop = 0.22;
  const z0 = wallZ + front * 0.02;
  const z1 = wallZ + front * (0.02 + proj);
  // Top valance rail mounted on facade.
  m.box(cx, y + 0.02, wallZ + front * 0.04, width + 0.06, 0.05, 0.06, IRON);
  for (let i = 0; i < stripes; i++) {
    const sx = cx - width / 2 + (i + 0.5) * sw;
    const x0 = sx - sw / 2;
    const x1 = sx + sw / 2;
    const color = i % 2 === 0 ? accent : "#f5eedc";
    m.face(
      [
        [x0, y + 0.04, z0],
        [x1, y + 0.04, z0],
        [x1, y - drop, z1],
        [x0, y - drop, z1],
      ],
      color,
      0.95,
    );
    // Crisp front valance skirt hanging vertically from the awning edge.
    m.box(sx, y - drop - 0.07, z1, sw, 0.08, 0.028, color);
  }
}

/** Draws a classic Berlin mansard terracotta-tiled roof with zinc top deck and front dormers. */
function mansardRoof(
  m: CitySolids,
  x: number,
  eaveY: number,
  z: number,
  w: number,
  d: number,
  front: number,
  tile: string,
  stucco: string,
  dormerCount: number,
  k: number,
): number {
  const rise = 0.88;
  const inset = 0.42;
  const ow = w + 0.22;
  const od = d + 0.22;
  const tw = Math.max(0.8, ow - inset * 2);
  const td = Math.max(0.8, od - inset * 2);
  const x0 = x - ow / 2, x1 = x + ow / 2;
  const z0 = z - od / 2, z1 = z + od / 2;
  const tx0 = x - tw / 2, tx1 = x + tw / 2;
  const tz0 = z - td / 2, tz1 = z + td / 2;
  const topY = eaveY + rise;

  // Four steep terracotta-tiled mansard slopes.
  m.face([[x0, eaveY, z1], [x1, eaveY, z1], [tx1, topY, tz1], [tx0, topY, tz1]], tile, 0.96);
  m.face([[x1, eaveY, z0], [x0, eaveY, z0], [tx0, topY, tz0], [tx1, topY, tz0]], tile, 0.72);
  m.face([[x0, eaveY, z0], [x0, eaveY, z1], [tx0, topY, tz1], [tx0, topY, tz0]], tile, 0.8);
  m.face([[x1, eaveY, z1], [x1, eaveY, z0], [tx1, topY, tz0], [tx1, topY, tz1]], tile, 0.88);

  // Upper mansard cornice band and flat zinc-slate crown.
  m.box(x, topY, z, tw + 0.08, 0.07, td + 0.08, ZINC_CAP);
  m.ground(x, z, tw - 0.08, td - 0.08, topY + 0.075, "#777e84");

  // Front dormer windows (Gauben) projecting out of the steep mansard slope.
  const out: 1 | -1 = front > 0 ? 1 : -1;
  const dormerZ = z + front * (od / 2 - inset * 0.48);
  const dormerFaceZ = dormerZ + front * 0.22;
  const span = Math.max(0.5, tw - 0.5);
  for (let i = 0; i < dormerCount; i++) {
    const dx = dormerCount === 1 ? x : x - span / 2 + (i * span) / (dormerCount - 1);
    m.box(dx, eaveY + 0.14, dormerZ, 0.56, 0.56, 0.44, stucco);
    m.roof(dx, eaveY + 0.7, dormerZ, 0.66, 0.24, 0.54, tile, stucco, 0.1);
    framedWindow(m, {
      axis: "z", wallPos: dormerFaceZ, out, along: dx, y: eaveY + 0.2,
      width: 0.36, height: 0.42, frame: CORNICE, sill: "#d8cdb6", glass: "#5a7882",
      lit: (k + i) % 3 === 0, mullions: "vertical",
    });
  }
  return topY + 0.08;
}

/** Draws a warm BVG-yellow Berlin transit/Kiez info totem. */
export function berlinBvgTotem(m: CitySolids, x: number, y: number, z: number): void {
  m.box(x, y, z, 0.24, 0.08, 0.24, BVG_DARK);
  m.box(x, y + 0.08, z, 0.12, 1.38, 0.12, BVG_YELLOW);
  m.box(x, y + 1.05, z, 0.34, 0.42, 0.14, BVG_YELLOW);
  m.box(x, y + 1.12, z, 0.24, 0.24, 0.16, "#f7f3e8");
  m.box(x, y + 1.46, z, 0.36, 0.1, 0.16, BVG_DARK);
}

/** Draws a Berlin Altbau residential house with stucco cornices, mansard roof and Spati/cafe awning. */
export function berlinHouse(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id), x = p.x, z = p.z, front = -p.side;
  const n = p.plan.bedrooms ?? 0, townhouse = k % 6 < 2;
  const w = townhouse ? 2.65 : 2.75 + Math.min(n, 5) * 0.18;
  const d = townhouse ? 3.89 : 2.94 + (k % 3) * 0.22;
  const h = 2.02 + Math.min(2, Math.floor(n / 3)) * 0.66 + (townhouse ? 0.72 : 0);
  const y = 0.33;
  const stucco = STUCCO[k % STUCCO.length] ?? STUCCO[0];
  const tile = MANSARD_TILE[(k >>> 4) % MANSARD_TILE.length] ?? MANSARD_TILE[0];
  const awning = AWNING_ACCENT[(k >>> 7) % AWNING_ACCENT.length] ?? AWNING_ACCENT[0];
  const hasShop = k % 2 === 0 || townhouse;

  p.shell = { width: w, depth: d, base: y + 0.18, height: h, first: m.vertexCount, end: 0 };
  const faceZ = z + front * (d / 2 + 0.018);
  const wallZ = z + front * (d / 2);
  const out: 1 | -1 = front > 0 ? 1 : -1;

  m.tag(p.id);
  // Subtle cast shadow and Berliner Gehwegplatten entry path.
  m.ground(x, z + front * 2.07, 0.92, 1.42, y + 0.022, MOSAIC);
  m.ground(x, z + front * 2.07, 0.7, 1.32, y + 0.026, FLAGSTONE);

  // Rusticated stone plinth (Sockelgeschoss) + main warm stucco body.
  m.box(x, y, z, w + 0.14, 0.22, d + 0.14, PLINTH_DARK);
  m.box(x, y + 0.22, z, w + 0.05, 0.96, d + 0.05, PLINTH);
  m.box(x, y + 0.18, z, w, h, d, stucco);

  // Crisp horizontal floor cornices (Gesimse) and projecting eaves cornice (Traufgesims).
  m.box(x, y + 1.18, z, w + 0.14, 0.08, d + 0.14, CORNICE);
  if (h > 2.55) m.box(x, y + 2.16, z, w + 0.12, 0.07, d + 0.12, CORNICE);
  m.box(x, y + h + 0.12, z, w + 0.22, 0.13, d + 0.22, CORNICE);

  // Mansard terracotta-tiled roof with dormers and brick chimney.
  const eave = y + h + 0.25;
  const top = mansardRoof(m, x, eave, z, w, d, front, tile, stucco, w > 3.1 ? 2 : 1, k);
  m.box(x - w * 0.26, top - 0.1, z - front * 0.25, 0.38, 0.62, 0.38, "#9d5a46");
  m.box(x - w * 0.26, top + 0.5, z - front * 0.25, 0.46, 0.08, 0.46, CORNICE);

  // Ground-floor Haustur entrance + optional Spati/cafe shopfront with striped awning.
  const doorX = x + w * 0.24;
  p.entrance = [doorX, y + 0.18, faceZ];
  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along: doorX, y: y + 0.18, width: 0.62, height: 1.02,
    style: "residential", leaf: "#485954", frame: CORNICE, threshold: PLINTH, glass: "#65868b", lit: k % 2 === 0,
  });

  if (hasShop) {
    const shopX = x - w * 0.18;
    const shopW = Math.min(1.22, w * 0.44);
    framedWindow(m, {
      axis: "z", wallPos: wallZ, out, along: shopX, y: y + 0.32, width: shopW, height: 0.78,
      frame: CORNICE, sill: PLINTH_DARK, glass: "#7ea1a6", lit: true, mullions: "vertical",
    });
    stripedAwning(m, shopX, y + 1.15, wallZ, front, shopW + 0.14, awning);
  } else {
    for (const wx of [-w * 0.28, -w * 0.02]) {
      framedWindow(m, {
        axis: "z", wallPos: wallZ, out, along: x + wx, y: y + 0.42, width: 0.46, height: 0.7,
        frame: CORNICE, sill: "#d8cdb6", glass: "#5a7882", lit: k % 3 === 0, mullion: "#e8dec8",
      });
    }
  }

  // Tall classical mullioned upper-story Altbau windows on front and sides.
  const upperY = y + 1.34;
  for (const wx of [-w * 0.27, 0, w * 0.27]) {
    framedWindow(m, {
      axis: "z", wallPos: wallZ, out, along: x + wx, y: upperY, width: 0.44, height: 0.74,
      frame: CORNICE, sill: "#d8cdb6", glass: "#5a7882", lit: (k + Math.round(wx * 5)) % 3 === 0, mullion: "#e8dec8",
    });
  }
  if (h > 2.65) {
    for (const wx of [-w * 0.27, 0, w * 0.27]) {
      framedWindow(m, {
        axis: "z", wallPos: wallZ, out, along: x + wx, y: y + 2.28, width: 0.44, height: 0.68,
        frame: CORNICE, sill: "#d8cdb6", glass: "#5a7882", lit: wx > 0, mullion: "#e8dec8",
      });
    }
  }
  for (const side of [-1, 1] as const) {
    for (const wz of [-0.66, 0.66]) {
      framedWindow(m, {
        axis: "x", wallPos: x + side * (w / 2), out: side, along: z + wz, y: upperY, width: 0.48, height: 0.7,
        frame: CORNICE, sill: "#d8cdb6", glass: "#65848a", lit: wz * side > 0, mullion: "#e8dec8",
      });
    }
  }

  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, top + 0.6, z];
}

/** Draws a Berlin Altbau commercial/civic workplace with floor cornices, striped awnings and mansard roof. */
export function berlinWorkplace(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id), school = p.kind === "school", x = p.x, z = p.z, front = -p.side;
  const w = school ? 6.15 : p.use === "depot" ? 6.3 : 5.3;
  const d = school ? 3.59 : 3.92;
  const y = 0.31;
  const floors = p.plan.floors.length, story = 1.43, h = 1.78 + (floors - 1) * story;
  const stucco = school ? "#e3c38d" : STUCCO[(k + 1) % STUCCO.length] ?? STUCCO[0];
  const tile = MANSARD_TILE[(k >>> 3) % MANSARD_TILE.length] ?? MANSARD_TILE[0];
  const awning = AWNING_ACCENT[(k >>> 5) % AWNING_ACCENT.length] ?? AWNING_ACCENT[0];
  const out: 1 | -1 = front > 0 ? 1 : -1;
  const wallZ = z + front * (d / 2);

  p.shell = { width: w, depth: d, base: y + 0.21, height: h, first: m.vertexCount, end: 0 };
  m.tag(p.id);
  // Wide Berliner Gehwegplatten base apron and rusticated stone Sockelgeschoss.
  m.ground(x + 0.21, z + 0.32, w + 1.02, d + 0.9, y + 0.018, MOSAIC);
  m.box(x, y, z, w + 0.28, 0.21, d + 0.28, PLINTH_DARK);
  m.box(x, y + 0.21, z, w + 0.06, 1.18, d + 0.06, PLINTH);
  m.box(x, y + 0.21, z, w, h, d, stucco);

  // Tall classical mullioned windows and crisp horizontal cornices on every floor.
  for (let f = 0; f < floors; f++) {
    const wy = y + 0.56 + f * story;
    for (const side of [-1, 1] as const) {
      for (let col = 0; col < 6; col++) {
        if (f === 0 && side === front && (col === 2 || col === 3)) continue;
        framedWindow(m, {
          axis: "z", wallPos: z + side * (d / 2), out: side, along: x + ((col - 2.5) * w) / 6.5, y: wy,
          width: 0.54, height: f === 0 && side === front ? 0.78 : 0.72, frame: CORNICE, sill: "#d8cdb6",
          glass: school ? "#5e8585" : "#5a767f", lit: (f === 0 && side === front) || (col + f + k) % 4 === 0,
          mullion: "#e8dec8",
        });
      }
      for (let col = 0; col < 3; col++) {
        framedWindow(m, {
          axis: "x", wallPos: x + side * (w / 2), out: side, along: z + (col - 1) * 1.04, y: wy,
          width: 0.58, height: 0.68, frame: CORNICE, sill: "#d8cdb6", glass: "#65838a",
          lit: (col + f + k) % 4 === 1, mullion: "#e8dec8",
        });
      }
    }
    const corniceY = y + 0.21 + (f + 1) * story - 0.14;
    m.box(x, corniceY, z, w + 0.16, 0.1, d + 0.16, CORNICE);
  }

  // Ground-floor Spati/cafe striped awnings flanking the central commercial entry.
  for (const side of [-1, 1] as const) {
    stripedAwning(m, x + side * (w * 0.31), y + 1.38, wallZ, front, w * 0.3, awning);
  }

  // Projecting eaves cornice and mansard terracotta-tiled roof with dormers.
  const roofY = y + h + 0.21;
  m.box(x, roofY - 0.08, z, w + 0.26, 0.14, d + 0.26, CORNICE);
  const top = mansardRoof(m, x, roofY + 0.06, z, w, d, front, tile, stucco, 3, k);
  if (school) {
    m.box(x, top, z, 1.05, 0.85, 1.0, CORNICE);
    m.roof(x, top + 0.85, z, 1.24, 0.55, 1.18, tile, CORNICE, 0.45);
    m.box(x, top + 0.28, z + front * 0.51, 0.4, 0.38, 0.06, "#fff1b7");
  }

  p.entrance = [x, y + 0.22, z + front * (d / 2 + 0.063)];
  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along: x, y: y + 0.21, width: 1.18, height: 1.08,
    style: "commercial", leaf: "#3f5552", frame: CORNICE, threshold: PLINTH, glass: "#6b8d92", lit: true,
  });
  m.box(x, y + 1.32, z + front * (d / 2 + 0.22), 1.62, 0.12, 0.58, IRON);
  m.box(x, 0.32, z + front * (d / 2 + 0.48), 1.78, 0.12, 0.72, FLAGSTONE);
  if (!school) workplaceDetails(m, p, w, d, top);
  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, top + (school ? 1.4 : 0.7), z];
}

/** Wide Berlin block sidewalk surface: Berliner Gehwegplatten flagstones framed by mosaic cobbles. */
export function berlinBlockSurface(m: CitySolids, x: number, z: number, w: number, d: number): void {
  pavingGround(m, x, z, w - 0.48, d - 0.5, 0.274, MOSAIC);
  pavingGround(m, x, z, w - 1.18, d - 1.18, 0.277, FLAGSTONE);
}

/** Berlin civic forecourt with Berliner Gehwegplatten and a warm BVG-yellow stop totem. */
export function berlinCivicPlot(m: CitySolids, civicX: number, z: number, side: number): void {
  const plotZ = z + side * 4.7;
  m.ground(civicX, plotZ, 8.66, 6.55, 0.302, MOSAIC);
  pavingGround(m, civicX, plotZ, 8.36, 6.26, 0.305, FLAGSTONE);
  pavingGround(m, civicX, z + side * 2.15, 3.8, 1.35, 0.308, COBBLE);
  berlinBvgTotem(m, civicX - 3.65, 0.308, z + side * 1.78);
}

/** Berlin residential plot with Berliner Gehwegplatten front apron and leafy Hinterhof courtyard. */
export function berlinResidentialPlot(
  m: CitySolids,
  xx: number,
  z: number,
  side: number,
  hasHouse: boolean,
  index: number,
): void {
  const plotZ = z + side * 4.65;
  m.ground(xx, plotZ, 4.75, 6.58, 0.301, MOSAIC);
  pavingGround(m, xx, plotZ, 4.55, 6.38, 0.303, FLAGSTONE);
  if (hasHouse) {
    // Berliner Gehwegplatten front walkway + leafy Hinterhof courtyard behind the Altbau.
    pavingGround(m, xx, z + side * 2.18, 4.24, 1.44, 0.306, COBBLE);
    const hofZ = z + side * 6.18;
    m.ground(xx, hofZ, 4.02, 1.72, 0.305, COBBLE);
    m.ground(xx, hofZ, 3.45, 1.32, 0.308, "#6a915b");
    m.box(xx, 0.31, z + side * 6.82, 3.6, 0.26, 0.08, IRON);
    return;
  }
  // Empty plot: classic Berlin Hinterhof courtyard garden with granite cobbles and leafy tree.
  pavingGround(m, xx, plotZ, 4.26, 6.06, 0.305, COBBLE);
  const hofZ = z + side * 4.55;
  m.ground(xx, hofZ, 3.06, 3.06, 0.308, MOSAIC);
  m.ground(xx, hofZ, 2.76, 2.76, 0.311, "#6b935d");
  pavingGround(m, xx, hofZ, 0.56, 2.76, 0.314, FLAGSTONE);
  pavingGround(m, xx, hofZ, 2.76, 0.56, 0.314, FLAGSTONE);
  if (index % 2 === 0) {
    m.box(xx, 0.314, hofZ, 0.22, 1.05, 0.22, "#7e6850");
    m.crown(xx, 1.02, hofZ, 0.96, 1.65, "#78a466");
  }
}

/** Granite-kerbed Berlin boulevard tree pit with mosaic cobble surround. */
export function berlinTreePit(m: CitySolids, x: number, base: number, z: number, size: number): void {
  const s = Math.min(size, 1.08);
  m.box(x, base, z, 0.9 * s, 0.026, 0.9 * s, MOSAIC);
  m.box(x, base + 0.004, z, 0.68 * s, 0.027, 0.68 * s, "#5f574b");
}

/** Spree-style dressed stone embankment with granite ashlar coping, dark green railings and BVG accents. */
export function berlinCanalQuay(
  m: CitySolids,
  ch: number,
  half: number,
  b: number,
  t: number,
  crossZ: readonly number[],
  dockZs: readonly number[],
): void {
  const cz = (b + t) / 2, span = t - b;
  for (const side of [-1, 1] as const) {
    m.box(ch + side * (half + 0.08), 0.05, cz, 0.98, 0.25, span, "#9a9386");
    pavingGround(m, ch + side * (half + 0.14), cz, 0.8, span, 0.302, FLAGSTONE);
    m.box(ch + side * (half - 0.45), 0.065, cz, 0.22, 0.25, span, "#827c71");
    m.ground(ch + side * (half - 0.45), cz, 0.2, span, 0.316, "#cbc5b8");
    const bx = ch + side * (half - 0.31);
    for (let z = b + 1.4; z < t - 1.2; z += 3.2) {
      if (crossZ.some((bz) => Math.abs(z - bz) < 2.35)) continue;
      if (dockZs.some((dz) => Math.abs(z - dz) < 1.25)) continue;
      m.box(bx, 0.31, z, 0.1, 0.56, 0.1, IRON);
      m.box(bx, 0.87, z, 0.12, 0.05, 0.12, "#4c5f5b");
    }
  }
  const firstBridge = crossZ[1] ?? crossZ[0];
  if (firstBridge !== undefined) berlinBvgTotem(m, ch + half + 0.25, 0.305, firstBridge + 2.4);
}

/** Classic Berlin green-grey swan-neck gas-style street lantern with warm golden glow. */
export function drawBerlinLamp(
  mesh: CitySolids,
  base: readonly [number, number, number],
  scale: number,
  nx: number,
  nz: number,
): void {
  const [x, y, z] = base;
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
  // Fluted cast-iron base, green-grey post, arched swan-neck arm and hexagonal gas lantern.
  box(0, 0, 0.28, 0.36, 0.28, IRON);
  box(0.36, 0, 0.16, 0.18, 0.16, "#465955");
  box(0.54, 0, 0.1, 1.98, 0.1, IRON);
  box(2.44, 0.28, 0.09, 0.11, 0.62, IRON);
  box(2.52, 0.64, 0.09, 0.1, 0.34, "#465955");
  box(2.38, 0.84, 0.28, 0.12, 0.28, "#2e3c39");
  box(2.14, 0.84, 0.22, 0.26, 0.22, illuminated("#ffe29a"));
  box(2.08, 0.84, 0.18, 0.06, 0.18, IRON);
}

/** Iconic German BVG yellow round Haltestelle (H) stop pole with timetable box. */
export function drawBerlinHaltestelle(m: CitySolids, px: number, pz: number): void {
  m.box(px, -0.02, pz, 0.22, 0.06, 0.22, BVG_DARK);
  m.box(px, 0, pz, 0.06, 1.82, 0.06, BVG_YELLOW);
  // Octagonal/round yellow H-disc framed in dark green with bold green H emblem.
  m.box(px, 1.48, pz, 0.34, 0.34, 0.06, BVG_GREEN);
  m.box(px, 1.51, pz, 0.28, 0.28, 0.072, BVG_YELLOW);
  for (const side of [-1, 1]) {
    const zf = pz + side * 0.039;
    m.box(px - 0.055, 1.56, zf, 0.034, 0.17, 0.008, BVG_GREEN);
    m.box(px + 0.055, 1.56, zf, 0.034, 0.17, 0.008, BVG_GREEN);
    m.box(px, 1.63, zf, 0.12, 0.032, 0.008, BVG_GREEN);
  }
  // Yellow BVG timetable case mid-pole.
  m.box(px, 0.82, pz, 0.22, 0.34, 0.05, BVG_YELLOW);
  for (const side of [-1, 1]) m.box(px, 0.85, pz + side * 0.028, 0.16, 0.24, 0.008, "#f7f3e8");
}

/** Berlin granite-pier and dark-green steel-railing canal bridge. */
export function berlinCanalBridge(m: CitySolids, ch: number, z: number, b: number, channelWidth: number, road: string): void {
  const span = channelWidth + 1.32;
  const northHalf = Math.min(1.8, z - b - 0.03), southHalf = 1.8;
  m.box(ch, 0.085, z + (southHalf - northHalf) / 2, span, 0.25, northHalf + southHalf, "#bdb6a8");
  pavingGround(m, ch, z, span + 0.04, 2.16, 0.345, road);
  const railSpan = span - 0.14;
  const posts = Math.max(4, Math.round(railSpan / 1.35));
  for (const rz of [z - northHalf + 0.06, z + southHalf - 0.06]) {
    m.box(ch, 0.335, rz, railSpan, 0.07, 0.11, "#9f998d");
    m.box(ch, 0.77, rz, railSpan, 0.046, 0.048, IRON);
    m.box(ch, 0.58, rz, railSpan, 0.028, 0.028, "#4c5d5a");
    for (let i = 0; i <= posts; i++) {
      const px = ch - railSpan / 2 + (i * railSpan) / posts;
      const end = i === 0 || i === posts;
      m.box(px, end ? 0.335 : 0.39, rz, end ? 0.11 : 0.044, end ? 0.5 : 0.39, end ? 0.11 : 0.044, end ? "#c8c2b4" : IRON);
    }
  }
}

/** Berlin Kiezpark pavilion with terracotta mansard roof and BVG-yellow Kiez board. */
export function berlinParkPavilion(m: CitySolids, gx: number, gz: number): void {
  m.box(gx, 0.32, gz, 3.32, 0.19, 2.76, FLAGSTONE);
  for (const a of [-1, 1]) {
    for (const b of [-1, 1]) m.box(gx + a * 1.29, 0.5, gz + b * 1.04, 0.13, 1.59, 0.13, IRON);
  }
  m.roof(gx, 2.06, gz, 3.65, 0.88, 3.16, MANSARD_TILE[0], CORNICE, 1.15);
  berlinBvgTotem(m, gx - 1.95, 0.32, gz + 1.15);
}
