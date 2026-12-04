import type { CitySolids } from "../../../shared/layout/city-solids.ts";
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

// Compact stone-bordered civic forecourt sized for Amsterdam canal-belt blocks,
// staying clear of adjacent steegje alleys and outer rail sidewalks.
export function amsterdamCompactCivicPlot(mesh: CitySolids, civicX: number, z: number, side: number): void {
  const plotZ = z + side * 4.13;
  mesh.ground(civicX, plotZ, 7.82, 5.18, 0.302, "#9f998d");
  pavingGround(mesh, civicX, plotZ, 7.64, 5.0, 0.305, "#cbc2ad");
  pavingGround(mesh, civicX, z + side * 1.98, 3.4, 0.96, 0.308, "#b68c74");
  mesh.ground(civicX, z + side * 1.62, 7.2, 0.26, 0.307, "#b68c74");
}

// Attached canal-house parcel pad: flush clinker stoop apron in front and walled
// Dutch backyard garden (binnentuin) behind, cleanly abutting neighbor lots at 0m.
export function amsterdamRowBase(
  mesh: CitySolids,
  xx: number,
  z: number,
  side: number,
  lotWidth: number,
  hasHouse: boolean,
  index: number,
): void {
  const plotZ = z + side * 4.1;
  pavingGround(mesh, xx, plotZ, lotWidth, 5.12, 0.303, "#ccc3ae");
  if (hasHouse) {
    pavingGround(mesh, xx, z + side * 1.96, lotWidth, 0.86, 0.306, "#b68b73");
    const backZ = z + side * 6.24;
    mesh.ground(xx, backZ, lotWidth - 0.12, 0.84, 0.306, "#9c978b");
    mesh.ground(xx, backZ, lotWidth - 0.24, 0.72, 0.309, "#6c915e");
    mesh.box(xx, 0.31, z + side * 6.58, lotWidth - 0.36, 0.2, 0.14, "#486c4c");
    return;
  }
  pavingGround(mesh, xx, plotZ, lotWidth - 0.16, 4.86, 0.305, "#b78d75");
  const gardenZ = z + side * 4.1;
  mesh.ground(xx, gardenZ, lotWidth - 0.42, 2.36, 0.308, "#9b968a");
  mesh.ground(xx, gardenZ, lotWidth - 0.58, 2.2, 0.311, "#6e9361");
  if (index % 2 === 0) {
    mesh.box(xx, 0.314, gardenZ, 0.34, 0.12, 0.34, "#b8b1a0");
    mesh.box(xx, 0.43, gardenZ, 0.22, 0.16, 0.22, "#d4cbb6");
  }
}

// Narrow (~1.8m) clinker-paved Dutch pedestrian alley (steegje) cutting straight
// through canal-house rows with bluestone edging and pedestrian-only mouth bollards.
export function amsterdamSteegje(mesh: CitySolids, alleyX: number, z: number, depth: number): void {
  const outerZ = depth / 2 - 0.36;
  const innerZ = 1.46;
  const span = outerZ - innerZ;
  for (const side of [-1, 1] as const) {
    const midZ = z + side * ((innerZ + outerZ) / 2);
    pavingGround(mesh, alleyX, midZ, 1.8, span, 0.304, "#a67a62");
    for (const flank of [-1, 1] as const) {
      mesh.ground(alleyX + flank * 0.85, midZ, 0.1, span, 0.306, "#8c8a83");
    }
    // Pair of slim cast-iron Amsterdammertjes flanking the alley mouth (clear of the central walk strip).
    for (const mouthZ of [z + side * 1.66, z + side * (depth / 2 - 1.04)]) {
      for (const flank of [-1, 1] as const) {
        const bx = alleyX + flank * 0.72;
        mesh.box(bx, 0.305, mouthZ, 0.09, 0.03, 0.09, "#2c2625");
        mesh.box(bx, 0.335, mouthZ, 0.06, 0.38, 0.06, "#3d2e2c");
        mesh.box(bx, 0.68, mouthZ, 0.072, 0.032, 0.072, "#564643");
      }
    }
  }
}
