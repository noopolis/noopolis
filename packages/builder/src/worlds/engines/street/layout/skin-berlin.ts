// Berlin Altbau architecture, Hinterhof courtyards, Berliner Gehwegplatten sidewalks
// and warm BVG-yellow transit accents when the Berlin skin dresses a street layout.
import { parcelWalls } from "./parcel-walls.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { framedDoor, framedWindow } from "./facade-openings.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { StreetBuilding } from "./street-scene.ts";
export {
  BERLIN_BVG_YELLOW, BERLIN_FLAGSTONE, BERLIN_IRON, BERLIN_LINDEN_FOLIAGE, BERLIN_ROAD, BERLIN_SIDE_LANE, BERLIN_SPREE_WATER,
  berlinBlockSurface, berlinBvgTotem, berlinCanalBridge, berlinCanalQuay, berlinCivicPlot, berlinParkPavilion,
  berlinResidentialPlot, berlinTreePit, drawBerlinHaltestelle, drawBerlinLamp,
} from "./skin-berlin-streetscape.ts";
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

/** Data-driven roof palette for Berlin's real-map backdrop, measured from docs/cities/berlin/colours.md. */
export interface CityRoofSkin {
  berlinerSlope: readonly string[];
  berlinerDeck: readonly string[];
  flat: readonly string[];
  church: readonly string[];
  civicPitched: readonly string[];
  dormerWall: string;
  dormerCap: string;
  dormerGlass: string;
}

export const BERLIN_ROOF_SKIN: CityRoofSkin = {
  berlinerSlope: ["#9e4c38", "#b05a40", "#8e4434", "#a8533b", "#4e545b", "#5c6268", "#454b52"],
  berlinerDeck: ["#666c72", "#5c6268", "#70757a"],
  flat: ["#6e7072", "#5e6165", "#7a7874"],
  church: ["#4b535a", "#5a7768", "#424a51"],
  civicPitched: ["#5c6268", "#697076", "#5a7768", "#50565c"],
  dormerWall: "#e2dac9",
  dormerCap: "#545a60",
  dormerGlass: "#26333d",
};
import { BERLIN_IRON as IRON } from "./skin-berlin-streetscape.ts";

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

/** Draws a Berlin Altbau residential house with stucco cornices, mansard roof and Spati/cafe awning. */
export function berlinHouse(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id), x = p.x, z = p.z, front = -p.side;
  const townhouse = k % 6 < 2;
  const { width: w, depth: d, base, height: h } = p.shell;
  const [doorX, doorY] = p.entrance;
  const y = .33;
  const stucco = STUCCO[k % STUCCO.length] ?? STUCCO[0];
  const tile = MANSARD_TILE[(k >>> 4) % MANSARD_TILE.length] ?? MANSARD_TILE[0];
  const awning = AWNING_ACCENT[(k >>> 7) % AWNING_ACCENT.length] ?? AWNING_ACCENT[0];
  const hasShop = k % 2 === 0 || townhouse;

  p.shell.first = m.vertexCount;
  const wallZ = z + front * (d / 2);
  const out: 1 | -1 = front > 0 ? 1 : -1;

  m.tag(p.id);
  // Subtle cast shadow and Berliner Gehwegplatten entry path.
  m.ground(x, z + front * 2.07, 0.92, 1.42, y + 0.022, MOSAIC);
  m.ground(x, z + front * 2.07, 0.7, 1.32, y + 0.026, FLAGSTONE);

  // Rusticated stone plinth (Sockelgeschoss) + main warm stucco body.
  m.box(x, y, z, w + 0.14, 0.22, d + 0.14, PLINTH_DARK);
  m.box(x, base, wallZ, w, Math.min(.96, h), .05, PLINTH);
  parcelWalls(m, p, base, h, stucco);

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
  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along: doorX, y: doorY, width: 0.62, height: 1.02,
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
  const { width: w, depth: d, base, height: h } = p.shell;
  const [doorX, doorY] = p.entrance;
  const y = .31;
  const floors = p.plan.floors.length, story = 1.43;
  const stucco = school ? "#e3c38d" : STUCCO[(k + 1) % STUCCO.length] ?? STUCCO[0];
  const tile = MANSARD_TILE[(k >>> 3) % MANSARD_TILE.length] ?? MANSARD_TILE[0];
  const awning = AWNING_ACCENT[(k >>> 5) % AWNING_ACCENT.length] ?? AWNING_ACCENT[0];
  const out: 1 | -1 = front > 0 ? 1 : -1;
  const wallZ = z + front * (d / 2);

  p.shell.first = m.vertexCount;
  m.tag(p.id);
  // Wide Berliner Gehwegplatten base apron and rusticated stone Sockelgeschoss.
  m.ground(x + 0.21, z + 0.32, w + 1.02, d + 0.9, y + 0.018, MOSAIC);
  m.box(x, y, z, w + 0.28, 0.21, d + 0.28, PLINTH_DARK);
  m.box(x, y + 0.21, z, w + 0.06, 1.18, d + 0.06, PLINTH);
  m.box(x, base, z, w, h, d, stucco);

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

  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along: doorX, y: doorY, width: 1.18, height: 1.08,
    style: "commercial", leaf: "#3f5552", frame: CORNICE, threshold: PLINTH, glass: "#6b8d92", lit: true,
  });
  m.box(x, y + 1.32, z + front * (d / 2 + 0.22), 1.62, 0.12, 0.58, IRON);
  m.box(x, 0.32, z + front * (d / 2 + 0.48), 1.78, 0.12, 0.72, FLAGSTONE);
  if (!school) workplaceDetails(m, p, w, d, top);
  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, top + (school ? 1.4 : 0.7), z];
}
