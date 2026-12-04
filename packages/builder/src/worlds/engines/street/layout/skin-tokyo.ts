// Tokyo visual skin buildings: Japanese ceramic/concrete mid-rises, machiya-accented homes,
// external steel balconies, rooftop AC/water tanks, vertical kanban signs, chochin lanterns,
// and vending machines tucked cleanly against building walls.
import { civicStyles } from "@noopolis/model";
import { illuminated } from "../../../shared/layout/city-solids.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { VENUE_EXTERIOR_STYLES } from "../../../shared/layout/city-venues.ts";
import { framedDoor, framedWindow } from "./facade-openings.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { StreetBuilding } from "./street-scene.ts";
import { TOKYO_YAMANOTE_GREEN } from "./skin-tokyo-streetscape.ts";

export {
  TOKYO_BAY, TOKYO_CROSSING, TOKYO_FOLIAGE, TOKYO_MARK, TOKYO_ROAD, TOKYO_SIDEWALK,
  TOKYO_TENJI, TOKYO_YAMANOTE_GREEN, TOKYO_YAMANOTE_SILVER,
  tokyoBlockBase, tokyoCanalBridge, tokyoCanalQuay, tokyoCivicPlot,
  tokyoCrossingMarkings, tokyoLampPost, tokyoResidentialPlot, tokyoTreePit,
} from "./skin-tokyo-streetscape.ts";

const WALLS = ["#dfe3e7", "#ece9e1", "#d4dae0", "#e6e4dc", "#d9dee3"];
const CERAMIC_BANDS = ["#c3cad2", "#d0ccc2", "#bcc4cc", "#cbc8be"];
const KANBAN_COLORS = ["#d93829", "#1f5fa8", "#4d9a3a", "#e09b2d", "#c83254"];
const STEEL_DARK = "#3e4650";
const STEEL_MID = "#586370";
const SASH_SILVER = "#b8c0c8";
const PARAPET = "#bfc5cc";
const CONCRETE_DARK = "#969da6";
const CEDAR_DARK = "#4a433d";
const SLATE_ROOF = "#3d444c";

function seed(id: string): number {
  let n = 2166136261;
  for (const ch of id) n = Math.imul(n ^ ch.charCodeAt(0), 16777619);
  return n >>> 0;
}

/** Shallow external Japanese steel balcony with floor slab, handrail and vertical balusters. */
function steelBalcony(m: CitySolids, cx: number, wallZ: number, front: number, y: number, width: number): void {
  const depth = 0.34;
  const bz = wallZ + front * (depth / 2);
  const edgeZ = wallZ + front * (depth - 0.025);
  m.box(cx, y, bz, width, 0.06, depth, "#cfd4da");
  m.box(cx, y + 0.38, edgeZ, width + 0.02, 0.032, 0.032, STEEL_DARK);
  m.box(cx, y + 0.19, edgeZ, width, 0.02, 0.02, STEEL_MID);
  for (const side of [-1, 1] as const) {
    const sx = cx + side * (width / 2 - 0.02);
    m.box(sx, y + 0.38, bz, 0.03, 0.032, depth, STEEL_DARK);
    m.box(sx, y + 0.06, edgeZ, 0.03, 0.34, 0.03, STEEL_DARK);
  }
  const posts = Math.max(3, Math.round(width / 0.34));
  for (let i = 1; i < posts; i++) {
    const px = cx - width / 2 + (i * width) / posts;
    m.box(px, y + 0.06, edgeZ, 0.018, 0.32, 0.018, STEEL_MID);
  }
}

/** Rooftop AC outdoor compressor units and an elevated Japanese rooftop water tank. */
function rooftopMechanical(m: CitySolids, x: number, z: number, w: number, d: number, roofY: number, k: number): void {
  const bx = x - w * 0.22;
  const bz = z - d * 0.14;
  m.box(bx, roofY, bz, Math.min(1.55, w * 0.34), 0.58, Math.min(1.15, d * 0.32), "#cfd4da");
  m.box(bx, roofY + 0.58, bz, Math.min(1.65, w * 0.36), 0.07, Math.min(1.25, d * 0.34), PARAPET);

  const tx = x + w * 0.24;
  const tz = z - d * 0.12;
  for (const lx of [-0.22, 0.22]) {
    for (const lz of [-0.22, 0.22]) {
      m.box(tx + lx, roofY, tz + lz, 0.045, 0.22, 0.045, STEEL_MID);
    }
  }
  m.box(tx, roofY + 0.22, tz, 0.62, 0.52, 0.62, "#dde2e7");
  m.box(tx, roofY + 0.74, tz, 0.66, 0.05, 0.66, "#b7c0c9");

  const acCount = w > 4.2 ? 3 : 2;
  for (let i = 0; i < acCount; i++) {
    const ax = x + (i - (acCount - 1) / 2) * 0.58 + (k % 2 ? 0.15 : -0.15);
    const az = z + d * 0.2;
    m.box(ax, roofY, az, 0.42, 0.28, 0.24, "#eceff2");
    m.box(ax - 0.06, roofY + 0.06, az + 0.125, 0.16, 0.16, 0.015, STEEL_DARK);
  }
}

/** Vertical projecting Japanese shop sign (kanban) mounted cleanly on steel wall brackets. */
function verticalKanban(
  m: CitySolids,
  x: number,
  wallZ: number,
  front: number,
  y: number,
  height: number,
  color: string,
  sideSign: 1 | -1,
): void {
  const proj = 0.28;
  const sx = x + sideSign * 0.12;
  const sz = wallZ + front * proj;
  for (const by of [y + 0.16, y + height - 0.16]) {
    m.box(sx, by, wallZ + front * (proj / 2), 0.035, 0.035, proj, STEEL_DARK);
  }
  m.box(sx, y, sz, 0.11, height, 0.34, color);
  const face = illuminated("#f8fafc");
  for (const faceSide of [-1, 1] as const) {
    m.box(sx + faceSide * 0.058, y + 0.06, sz, 0.012, height - 0.12, 0.26, face);
  }
  const bars = Math.max(3, Math.floor(height / 0.28));
  for (let i = 0; i < bars; i++) {
    const my = y + 0.16 + i * ((height - 0.32) / Math.max(1, bars - 1));
    m.box(sx, my, sz, 0.132, 0.065, 0.16, color);
  }
}

/** Glowing red Japanese paper lantern (chochin) hung beside a shop or machiya entrance. */
function redChochin(m: CitySolids, x: number, z: number, topY: number): void {
  m.box(x, topY - 0.05, z, 0.025, 0.05, 0.025, "#232629");
  m.box(x, topY - 0.08, z, 0.11, 0.03, 0.11, "#232629");
  m.box(x, topY - 0.34, z, 0.16, 0.26, 0.16, illuminated("#df362b"));
  m.box(x, topY - 0.37, z, 0.11, 0.03, 0.11, "#232629");
}

/** Miniature street-side vending machine (jidohanbaiki) tucked flush against a building wall. */
function vendingMachine(m: CitySolids, x: number, wallZ: number, front: number, baseY: number, variant: number): void {
  const depth = 0.28;
  const vz = wallZ + front * (depth / 2 + 0.01);
  const accent = variant % 2 === 0 ? "#d6362c" : "#2265ad";
  const faceZ = vz + front * (depth / 2 + 0.008);
  m.box(x, baseY, vz, 0.44, 0.86, depth, "#f0f2f5");
  m.box(x, baseY + 0.72, vz, 0.45, 0.14, depth + 0.01, accent);
  m.box(x, baseY + 0.38, faceZ, 0.36, 0.3, 0.014, illuminated("#eef6ff"));
  m.box(x, baseY + 0.58, faceZ + front * 0.006, 0.3, 0.04, 0.01, "#d94b3d");
  m.box(x, baseY + 0.5, faceZ + front * 0.006, 0.3, 0.04, 0.01, "#3b82c4");
  m.box(x, baseY + 0.42, faceZ + front * 0.006, 0.3, 0.04, 0.01, "#5ca84a");
  m.box(x, baseY + 0.12, faceZ, 0.32, 0.12, 0.014, "#2b3036");
}

/** Draws a Japanese urban house: either a crisp concrete/ceramic home with steel balcony or a machiya-accented home. */
export function tokyoHouse(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id);
  const x = p.x;
  const z = p.z;
  const front = -p.side;
  const n = p.plan.bedrooms ?? 0;
  const townhouse = k % 6 < 2;
  const machiya = k % 3 === 0;
  const w = townhouse ? 2.65 : 2.75 + Math.min(n, 5) * 0.18;
  const d = townhouse ? 3.89 : 2.94 + (k % 3) * 0.22;
  const h = 1.59 + Math.min(2, Math.floor(n / 3)) * 0.64 + (townhouse ? 1.06 : 0);
  const y = 0.33;
  const base = y + 0.18;
  const wall = WALLS[k % WALLS.length] ?? "#dfe3e7";
  const band = CERAMIC_BANDS[(k >>> 3) % CERAMIC_BANDS.length] ?? "#c3cad2";
  const out: 1 | -1 = front > 0 ? 1 : -1;
  const wallZ = z + front * (d / 2);
  const faceZ = z + front * (d / 2 + 0.018);

  p.shell = { width: w, depth: d, base, height: h, first: m.vertexCount, end: 0 };
  m.tag(p.id);
  m.ground(x, z + front * 2.04, 0.88, 1.32, y + 0.022, "#bcc2c9");
  m.box(x, y, z, w + 0.12, 0.18, d + 0.12, CONCRETE_DARK);

  if (machiya) {
    const split = Math.min(1.25, h * 0.52);
    m.box(x, base, z, w, split, d, CEDAR_DARK);
    m.box(x, base + split, z, w, h - split, d, "#ede9df");
    m.box(x, base + split - 0.04, wallZ + front * 0.16, w + 0.14, 0.08, 0.32, SLATE_ROOF);
    m.roof(x, base + h, z, w + 0.32, 0.68, d + 0.36, SLATE_ROOF, "#ede9df", 0.35);
    m.box(x, base + h + 0.66, z, w * 0.72, 0.07, 0.12, "#2f353b");
  } else {
    m.box(x, base, z, w, h, d, wall);
    m.box(x, base + h * 0.5, z, w + 0.06, 0.08, d + 0.06, band);
    const roofY = base + h;
    m.box(x, roofY, z, w + 0.12, 0.16, d + 0.12, PARAPET);
    m.ground(x, z, w - 0.14, d - 0.14, roofY + 0.165, "#8f969e");
    m.box(x - w * 0.22, roofY + 0.16, z - d * 0.12, 0.44, 0.28, 0.26, "#eceff2");
    m.box(x + w * 0.2, roofY + 0.16, z - d * 0.16, 0.56, 0.42, 0.52, "#d4dae0");
  }

  const doorX = x + w * 0.2;
  p.entrance = [doorX, base, faceZ];
  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along: doorX, y: base, width: 0.6, height: 1.02, style: "residential",
    leaf: machiya ? "#6e533c" : "#444d56", frame: machiya ? "#352e29" : SASH_SILVER,
    threshold: "#b7bec6", glass: "#658596", lit: k % 2 === 0,
  });
  m.box(doorX, base + 1.04, faceZ + front * 0.14, 0.84, 0.06, 0.36, STEEL_DARK);

  for (const wx of [-w * 0.28, -w * 0.02]) {
    framedWindow(m, {
      axis: "z", wallPos: wallZ, out, along: x + wx, y: base + 0.46, width: 0.52, height: 0.62,
      frame: machiya ? "#3a332d" : SASH_SILVER, sill: "#a9b1ba",
      glass: machiya ? "#f0d8a3" : "#5c7a8c", lit: machiya || k % 4 !== 0 || wx < -w * 0.1,
      mullion: machiya ? "#4f4338" : STEEL_MID, mullions: "vertical",
    });
  }

  if (h > 2.2) {
    const upY = base + h - 0.84;
    for (const dx of [-0.55, 0.54]) {
      framedWindow(m, {
        axis: "z", wallPos: wallZ, out, along: x + dx, y: upY + 0.08, width: 0.56, height: 0.62,
        frame: SASH_SILVER, sill: "#a9b1ba", glass: "#5a7688", lit: dx > 0, mullion: STEEL_MID, mullions: "vertical",
      });
    }
    if (!machiya) steelBalcony(m, x, wallZ, front, upY - 0.06, w * 0.78);
  }

  for (const side of [-1, 1] as const) {
    for (const wz of [-0.66, 0.62]) {
      framedWindow(m, {
        axis: "x", wallPos: x + side * (w / 2), out: side, along: z + wz, y: base + 0.46, width: 0.54, height: 0.58,
        frame: SASH_SILVER, sill: "#a9b1ba", glass: "#658494", lit: wz * side > 0, mullion: STEEL_MID, mullions: "vertical",
      });
    }
  }

  if (machiya) {
    redChochin(m, doorX - 0.42, wallZ + front * 0.18, base + 1.02);
  } else if (townhouse && k % 2 === 0) {
    vendingMachine(m, x - w * 0.34, wallZ, front, base, k);
  }

  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, base + h + 0.95, z];
}

/** Draws a Japanese urban commercial/workplace mid-rise with ceramic facade, steel balconies, kanban signs, chochin lanterns and vending machine. */
export function tokyoWorkplace(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id);
  const school = p.kind === "school";
  const x = p.x;
  const z = p.z;
  const front = -p.side;
  const civic = civicStyles[p.use] ?? (p.use in VENUE_EXTERIOR_STYLES ? VENUE_EXTERIOR_STYLES[p.use as keyof typeof VENUE_EXTERIOR_STYLES] : undefined);
  const w = civic?.width ?? (school ? 6.15 : p.use === "depot" ? 6.3 : 5.3);
  const d = school ? 3.59 : 3.92;
  const y = 0.31;
  const base = y + 0.21;
  const floors = p.plan.floors.length;
  const story = 1.43;
  const h = 1.78 + (floors - 1) * story;
  const wall = school ? "#ebeae4" : (WALLS[k % WALLS.length] ?? "#dfe3e7");
  const band = CERAMIC_BANDS[(k >>> 2) % CERAMIC_BANDS.length] ?? "#c3cad2";
  const accent = KANBAN_COLORS[k % KANBAN_COLORS.length] ?? "#d93829";
  const accent2 = KANBAN_COLORS[(k + 2) % KANBAN_COLORS.length] ?? "#1f5fa8";
  const out: 1 | -1 = front > 0 ? 1 : -1;
  const wallZ = z + front * (d / 2);

  p.shell = { width: w, depth: d, base, height: h, first: m.vertexCount, end: 0 };
  m.tag(p.id);
  m.ground(x + 0.32, z + 0.36, w + 1.0, d + 0.88, y + 0.012, "#9ca3ac");
  m.box(x, y, z, w + 0.26, 0.21, d + 0.26, CONCRETE_DARK);
  m.box(x, base, z, w, h, d, wall);

  if (!school) {
    m.box(x, base + 1.32, wallZ + front * 0.04, w + 0.08, 0.16, 0.1, STEEL_DARK);
  }

  for (let f = 0; f < floors; f++) {
    const wy = y + 0.68 + f * story;
    for (const side of [-1, 1] as const) {
      for (let col = 0; col < 6; col++) {
        if (f === 0 && side === front && (col === 2 || col === 3)) continue;
        framedWindow(m, {
          axis: "z", wallPos: z + side * (d / 2), out: side, along: x + ((col - 2.5) * w) / 6.65, y: wy,
          width: 0.62, height: 0.66, frame: SASH_SILVER, sill: "#a9b1ba",
          glass: school ? "#5e8794" : "#537285", lit: (col + f + k) % 3 === 0,
          mullion: STEEL_MID, mullions: "vertical",
        });
      }
      for (let col = 0; col < 3; col++) {
        framedWindow(m, {
          axis: "x", wallPos: x + side * (w / 2), out: side, along: z + (col - 1) * 1.04, y: wy,
          width: 0.66, height: 0.6, frame: SASH_SILVER, sill: "#a9b1ba",
          glass: "#628294", lit: (col + f + k) % 4 === 1, mullion: STEEL_MID, mullions: "vertical",
        });
      }
    }
    const bandY = y + h + 0.14 - f * story;
    for (const side of [-1, 1]) {
      m.box(x, bandY, z + (side * d) / 2, w + 0.1, 0.1, 0.1, band);
      m.box(x + (side * w) / 2, bandY, z, 0.1, 0.1, d, band);
    }
    if (f >= 1) {
      steelBalcony(m, x, wallZ, front, y + 0.56 + f * story, w * 0.72);
    }
  }

  const roofY = y + h + 0.23;
  m.box(x, roofY, z, w + 0.24, 0.22, d + 0.24, PARAPET);
  m.ground(x, z, w - 0.26, d - 0.24, roofY + 0.225, "#8a929b");
  rooftopMechanical(m, x, z, w, d, roofY + 0.22, k);

  p.entrance = [x, y + 0.22, z + front * (d / 2 + 0.063)];
  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along: x, y: base,
    width: 1.18, height: 1.05, style: "commercial", leaf: "#3d4a54", frame: SASH_SILVER,
    threshold: "#bcc3cb", glass: "#658c9c", lit: true,
  });
  m.box(x, y + 1.28, z + front * (d / 2 + 0.24), 1.72, 0.12, 0.62, school ? "#4a5d6e" : "#2f363e");
  m.box(x, y + 1.21, z + front * (d / 2 + 0.52), 1.66, 0.08, 0.05, school ? TOKYO_YAMANOTE_GREEN : accent);
  m.box(x, 0.32, z + front * (d / 2 + 0.5), 1.78, 0.12, 0.76, "#c8cdd3");

  if (!school) {
    redChochin(m, x - 0.76, z + front * (d / 2 + 0.34), y + 1.26);
    redChochin(m, x + 0.76, z + front * (d / 2 + 0.34), y + 1.26);
    const signH = Math.min(h - 0.55, 1.85);
    verticalKanban(m, x + w * 0.44, wallZ, front, base + 0.45, signH, accent, 1);
    verticalKanban(m, x - w * 0.44, wallZ, front, base + 0.75, Math.min(signH * 0.82, 1.45), accent2, -1);
    vendingMachine(m, x + w * 0.3, wallZ, front, base, k);
  }

  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, roofY + 0.95, z];
}
