import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import type { Point3 } from "./street-path-types.ts";
import { pavingGround } from "./street-paving.ts";

// Warm Dutch brick/clinker quay paving, Belgian bluestone coping, and slim
// dark cast-iron canal bollards (Amsterdammertjes) clear of bridges and docks.
export function amsterdamCanalQuay(
  mesh: CitySolids,
  ch: number,
  half: number,
  b: number,
  t: number,
  crossZ: readonly number[],
  dockZs: readonly number[],
): void {
  const cz = (b + t) / 2;
  const span = t - b;
  for (const side of [-1, 1] as const) {
    // Weathered Dutch brick quay structure and warm clinker top surface.
    mesh.box(ch + side * (half + 0.08), 0.05, cz, 0.95, 0.25, span, "#966d58");
    pavingGround(mesh, ch + side * (half + 0.14), cz, 0.78, span, 0.302, "#b58970");
    // Belgian bluestone (hardsteen) coping along the water edge.
    mesh.box(ch + side * (half - 0.45), 0.065, cz, 0.19, 0.245, span, "#a8a499");
    mesh.ground(ch + side * (half - 0.45), cz, 0.17, span, 0.312, "#c6c1b4");
    // Slim dark cast-iron Amsterdammertjes bollards along the quay edge.
    const bx = ch + side * (half - 0.31);
    for (let z = b + 1.1; z < t - 1.0; z += 3.1) {
      if (crossZ.some((bz) => Math.abs(z - bz) < 2.35)) continue;
      if (dockZs.some((dz) => Math.abs(z - dz) < 1.25)) continue;
      mesh.box(bx, 0.305, z, 0.11, 0.035, 0.11, "#2c2625");
      mesh.box(bx, 0.34, z, 0.072, 0.44, 0.072, "#3d2e2c");
      mesh.box(bx, 0.67, z, 0.086, 0.032, 0.086, "#564643");
      mesh.box(bx, 0.78, z, 0.062, 0.036, 0.062, "#4a3b38");
    }
  }
}

// Modern/Amsterdam canal bridge deck with stone curb and twin iron railings.
export function amsterdamCanalBridge(
  mesh: CitySolids,
  ch: number,
  z: number,
  b: number,
  channelWidth: number,
  road: string,
): void {
  const span = channelWidth + 1.32;
  const northHalf = Math.min(1.8, z - b - 0.03);
  const southHalf = 1.8;
  mesh.box(ch, 0.085, z + (southHalf - northHalf) / 2, span, 0.25, northHalf + southHalf, "#c8bfb0");
  pavingGround(mesh, ch, z, span + 0.04, 2.16, 0.345, road);
  const railSpan = span - 0.14;
  const posts = Math.max(4, Math.round(railSpan / 1.35));
  for (const rz of [z - northHalf + 0.06, z + southHalf - 0.06]) {
    mesh.box(ch, 0.335, rz, railSpan, 0.065, 0.1, "#b4ada0");
    mesh.box(ch, 0.76, rz, railSpan, 0.042, 0.045, "#3d4a4f");
    mesh.box(ch, 0.57, rz, railSpan, 0.026, 0.026, "#55646a");
    for (let i = 0; i <= posts; i++) {
      const px = ch - railSpan / 2 + (i * railSpan) / posts;
      const end = i === 0 || i === posts;
      mesh.box(px, end ? 0.335 : 0.39, rz, end ? 0.075 : 0.042, end ? 0.48 : 0.39, end ? 0.075 : 0.042, end ? "#cbc3b4" : "#3d4a4f");
    }
  }
}

// Recessed Belgian bluestone tree-pit surround around block and park trees.
export function amsterdamTreePit(mesh: CitySolids, x: number, base: number, z: number, size: number): void {
  const s = Math.min(size, 1.08);
  mesh.box(x, base, z, 0.84 * s, 0.026, 0.84 * s, "#9c988e");
  mesh.box(x, base + 0.004, z, 0.64 * s, 0.027, 0.64 * s, "#5a5046");
}

// Stone-bordered civic forecourt with a warm Dutch clinker entry apron.
export function amsterdamCivicPlot(mesh: CitySolids, civicX: number, z: number, side: number): void {
  const plotZ = z + side * 4.7;
  mesh.ground(civicX, plotZ, 8.66, 6.55, 0.302, "#9f998d");
  pavingGround(mesh, civicX, plotZ, 8.48, 6.37, 0.305, "#cbc2ad");
  // Warm brick clinker entry apron leading from the workplace door to the sidewalk.
  pavingGround(mesh, civicX, z + side * 2.15, 3.6, 1.35, 0.308, "#b68c74");
  mesh.ground(civicX, z + side * 1.62, 7.9, 0.34, 0.307, "#b68c74");
}

// Structured Amsterdam residential courtyard or pocket garden (hofje).
export function amsterdamResidentialPlot(
  mesh: CitySolids,
  xx: number,
  z: number,
  side: number,
  hasHouse: boolean,
  index: number,
): void {
  const plotZ = z + side * 4.65;
  // Crisp stone flagstone base framed by a subtle stone border.
  mesh.ground(xx, plotZ, 4.75, 6.58, 0.301, "#a29c90");
  pavingGround(mesh, xx, plotZ, 4.61, 6.44, 0.303, "#ccc3ae");
  if (hasHouse) {
    // Warm Dutch clinker brick front stoop/apron leading to the sidewalk.
    pavingGround(mesh, xx, z + side * 2.18, 4.28, 1.48, 0.306, "#b68b73");
    // Structured backyard pocket garden behind the house, clear of back-edge trees and street lamps.
    const backZ = z + side * 6.15;
    mesh.ground(xx, backZ, 3.88, 1.68, 0.305, "#9c978b");
    mesh.ground(xx, backZ, 3.64, 1.44, 0.308, "#6c915e");
    mesh.box(xx, 0.31, z + side * 6.72, 1.65, 0.22, 0.2, "#486c4c");
    return;
  }
  // Empty plot: formal Amsterdam courtyard parterre garden (hofje), inset clear
  // of sidewalk bike racks, street lamps, and back-edge trees.
  pavingGround(mesh, xx, plotZ, 4.28, 6.08, 0.305, "#b78d75");
  const gardenZ = z + side * 4.55;
  mesh.ground(xx, gardenZ, 2.86, 2.86, 0.308, "#9b968a");
  mesh.ground(xx, gardenZ, 2.62, 2.62, 0.311, "#6e9361");
  // Limestone cross-paths dividing the pocket garden into four neat quadrants.
  pavingGround(mesh, xx, gardenZ, 0.48, 2.62, 0.314, "#d4cbb6");
  pavingGround(mesh, xx, gardenZ, 2.62, 0.48, 0.314, "#d4cbb6");
  // Low clipped dark-green boxwood hedges framing the four garden corners.
  const hedge = "#476b4b";
  for (const sx of [-1, 1] as const) {
    for (const sz of [-1, 1] as const) {
      mesh.box(xx + sx * 0.88, 0.312, gardenZ + sz * 1.2, 0.82, 0.22, 0.18, hedge);
      mesh.box(xx + sx * 1.2, 0.312, gardenZ + sz * 0.88, 0.18, 0.22, 0.82, hedge);
    }
  }
  if (index % 2 === 0) {
    mesh.box(xx, 0.314, gardenZ, 0.38, 0.12, 0.38, "#b8b1a0");
    mesh.box(xx, 0.43, gardenZ, 0.24, 0.18, 0.24, "#d4cbb6");
  }
}


const SANDSTONE = "#e8e0cf";
const TRIM_WHITE = "#f6f2e8";
const BLUESTONE = "#888b86";
const IRON_BLACK = "#262a2d";
const BIKE_RED = "#b45141";
const BIKE_STRIPE = "#ece7dc";
const boatCabins = ["#2f5343", "#efe7d6", "#3a5568", "#9c4b3c"] as const;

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
