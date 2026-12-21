// Detailed close-up flora builders for Pompeii gardens (layout layer: pure CitySolids, zero three.js).
// Trees (laurel, cypress, olive, pomegranate, fig) are drawn by the instanced tree-field GLB system
// (three/pompeii-garden-trees.ts), so this module draws only their earthen watering basin and attested
// wooden stake here (zero double foliage), plus species-distinct branching shrubs, trained vines,
// rosettes, ground mats, and agricultural crops for close street and open-house views.
import type { CitySolids, Point3 } from "../../../shared/layout/index.ts";
import { SPECIES } from "./ancient-garden-species.ts";
import type { Plant } from "./ancient-garden-types.ts";

const POST = "#745234";
const CROSSBAR = "#66472c";
const VINE_STOCK = "#593f28";
const STEM_WOODY = "#5c4a38";
const STEM_ROSE = "#4e5d36";
const GRAPE_DARK = "#4c3652";
const GRAPE_LIGHT = "#624468";
const BASIN_SOIL = "#483625";
const BULB_NECK = "#d8ccb0";

function hashStr(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

/** Draws a tapered angled branch or stem segment between two 3D points as 3 lean prism faces. */
function stem(m: CitySolids, a: Point3, b: Point3, r0: number, r1: number, paint: string): void {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2];
  const len = Math.hypot(dx, dy, dz);
  if (len < 1e-4) return;
  const ux = dx / len, uy = dy / len, uz = dz / len;
  const rx = Math.abs(uy) > 0.9 ? 1 : -uz, rz = Math.abs(uy) > 0.9 ? 0 : ux;
  const rl = Math.hypot(rx, rz) || 1;
  const px = rx / rl, pz = rz / rl;
  const qx = uy * pz, qy = uz * px - ux * pz, qz = -uy * px;
  const ring = (p: Point3, rad: number): Point3[] => [0, 1, 2].map((i) => {
    const ang = (i * Math.PI * 2) / 3;
    const c = Math.cos(ang) * rad, s = Math.sin(ang) * rad;
    return [p[0] + px * c + qx * s, p[1] + qy * s, p[2] + pz * c + qz * s];
  });
  const lo = ring(a, r0), hi = ring(b, r1);
  for (let i = 0; i < 3; i++) {
    const n = (i + 1) % 3;
    m.face([lo[i]!, lo[n]!, hi[n]!, hi[i]!], paint, 0.8 + 0.14 * (i % 2));
  }
}

/** Draws a single arched leaf blade radiating from (x, y, z) along angle `a` with upward arch and drooping tip. */
function archedLeaf(
  m: CitySolids, x: number, y: number, z: number, a: number, len: number, width: number, archH: number, tipY: number,
  paint: string, light: number,
): void {
  const ca = Math.cos(a), sa = Math.sin(a), px = -sa * width * 0.5, pz = ca * width * 0.5;
  const base: Point3 = [x, y, z];
  const midL: Point3 = [x + ca * len * 0.52 + px, y + archH, z + sa * len * 0.52 + pz];
  const midR: Point3 = [x + ca * len * 0.52 - px, y + archH, z + sa * len * 0.52 - pz];
  const tip: Point3 = [x + ca * len, y + tipY, z + sa * len];
  m.face([base, midL, tip, midR], paint, light);
}

/** Draws a layered, organic foliage spray (3 intersecting tilted leaf planes) at (x, y, z). */
function leafCluster(
  m: CitySolids, x: number, y: number, z: number, r: number, h: number, paint: string, yaw: number,
): void {
  for (let i = 0; i < 3; i++) {
    const a = yaw + (i * Math.PI * 2) / 3;
    const ca = Math.cos(a), sa = Math.sin(a), px = -sa * r * 0.72, pz = ca * r * 0.72;
    const lift = h * (0.28 + 0.16 * (i % 2));
    const p0: Point3 = [x - ca * r * 0.65, y + h * 0.12, z - sa * r * 0.65];
    const p1: Point3 = [x + px, y + lift + h * 0.45, z + pz];
    const p2: Point3 = [x + ca * r * 0.85, y + h * 0.68, z + sa * r * 0.85];
    const p3: Point3 = [x - px, y + lift + h * 0.35, z - pz];
    m.face([p0, p1, p2, p3], paint, 0.84 + 0.14 * Math.cos(a - 0.7));
  }
}

/** Draws a small open flower head (crossed petals) at (x, y, z). */
function blossom(m: CitySolids, x: number, y: number, z: number, r: number, paint: string): void {
  const h = r * 0.65;
  m.face([[x - r, y, z], [x, y + h, z - r], [x + r, y, z], [x, y + h, z + r]], paint, 1.06);
  m.face([[x, y + h * 0.4, z - r], [x + r * 0.8, y + h, z], [x, y + h * 0.4, z + r], [x - r * 0.8, y + h, z]], paint, 0.96);
}

/** Earthen watering ring and optional archaeological wooden stake for a tree rendered by tree-field. */
export function drawTreeBase(m: CitySolids, p: Plant, y: number): void {
  const [x, z] = p.at;
  const rOut = Math.min(0.32, Math.max(0.18, p.radius * 0.24));
  const rIn = rOut * 0.56;
  const sides = 6;
  for (let i = 0; i < sides; i++) {
    const a0 = (i * Math.PI * 2) / sides, a1 = ((i + 1) * Math.PI * 2) / sides;
    const o0: Point3 = [x + Math.cos(a0) * rOut, y + 0.008, z + Math.sin(a0) * rOut];
    const o1: Point3 = [x + Math.cos(a1) * rOut, y + 0.008, z + Math.sin(a1) * rOut];
    const i1: Point3 = [x + Math.cos(a1) * rIn, y + 0.042, z + Math.sin(a1) * rIn];
    const i0: Point3 = [x + Math.cos(a0) * rIn, y + 0.042, z + Math.sin(a0) * rIn];
    m.face([o0, o1, i1, i0], BASIN_SOIL, 0.86 + 0.1 * Math.cos(a0));
  }
  if (p.staked) {
    m.box(x + 0.2, y, z + 0.12, 0.055, Math.max(0.95, p.trunk * 1.15), 0.055, POST);
  }
}

/** Staked Roman grapevine (Vitis vinifera) with wooden post, cane crossbar (iugum), canes, leaf sprays and grape clusters. */
export function drawVine(m: CitySolids, p: Plant, y: number, rowAlongX: boolean): void {
  const s = SPECIES[p.species], [x, z] = p.at, h = hashStr(p.id);
  const yaw = (h % 360) * (Math.PI / 180);
  const postH = Math.max(1.2, p.height - 0.22);
  const barY = y + postH * 0.78;
  const span = Math.min(p.radius * 0.85, 0.46);
  const bx = rowAlongX ? 1 : 0, bz = rowAlongX ? 0 : 1;
  // Stake + horizontal cane crossbar (iugum).
  m.box(x, y, z, 0.065, postH, 0.065, POST);
  m.box(x, barY, z, rowAlongX ? span * 2.1 : 0.045, 0.045, rowAlongX ? 0.045 : span * 2.1, CROSSBAR);
  // Climbing woody vine stock and two fruiting arms along the crossbar.
  const mid: Point3 = [x + 0.045 * Math.cos(yaw), y + postH * 0.46, z + 0.045 * Math.sin(yaw)];
  const fork: Point3 = [x + 0.02, barY + 0.03, z - 0.02];
  stem(m, [x + 0.04, y, z + 0.03], mid, 0.034, 0.028, VINE_STOCK);
  stem(m, mid, fork, 0.028, 0.024, VINE_STOCK);
  for (const dir of [-1, 1] as const) {
    const tip: Point3 = [x + bx * dir * span, barY + 0.06, z + bz * dir * span];
    stem(m, fork, tip, 0.022, 0.014, VINE_STOCK);
    leafCluster(m, x + bx * dir * span * 0.56, barY + 0.02, z + bz * dir * span * 0.56, span * 0.76, 0.4, s.crown, yaw + dir);
    leafCluster(m, tip[0], barY - 0.04, tip[2], span * 0.64, 0.34, "#5c7f33", yaw + dir * 2.1);
    // Hanging grape cluster under the fruiting cane.
    const gx = x + bx * dir * span * 0.42 + bz * 0.06 * dir;
    const gz = z + bz * dir * span * 0.42 + bx * 0.06 * dir;
    m.box(gx, barY - 0.16, gz, 0.075, 0.14, 0.075, dir > 0 ? GRAPE_DARK : GRAPE_LIGHT);
  }
  leafCluster(m, x, barY + 0.12, z, span * 0.8, 0.42, "#769a45", yaw + 0.6);
}

/** Multi-stemmed flowering oleander (Nerium oleander) with airy lance-leaf rosettes and pink blooms. */
function drawOleander(m: CitySolids, p: Plant, y: number, yaw: number): void {
  const s = SPECIES[p.species], [x, z] = p.at, r = p.radius * 0.85, h = p.height;
  const stems = 4;
  for (let i = 0; i < stems; i++) {
    const a = yaw + (i * Math.PI * 2) / stems + (i % 2 ? 0.18 : -0.14);
    const reach = r * (0.48 + 0.16 * (i % 2));
    const topH = h * (0.72 + 0.16 * ((i + 1) % 2));
    const tip: Point3 = [x + Math.cos(a) * reach, y + topH, z + Math.sin(a) * reach];
    stem(m, [x, y, z], tip, 0.028, 0.015, STEM_WOODY);
    leafCluster(m, tip[0], tip[1] - 0.14, tip[2], r * 0.46, h * 0.34, i % 2 ? s.crown : "#4c723f", a);
    if (s.flower) blossom(m, tip[0] + Math.cos(a) * 0.06, tip[1] + 0.08, tip[2] + Math.sin(a) * 0.06, 0.095, s.flower);
  }
  leafCluster(m, x, y + h * 0.42, z, r * 0.5, h * 0.36, "#628952", yaw + 0.9);
}

/** Compact woody myrtle (Myrtus communis) with overlapping glossy evergreen mounds and white star flecks. */
function drawMyrtle(m: CitySolids, p: Plant, y: number, yaw: number): void {
  const s = SPECIES[p.species], [x, z] = p.at, r = p.radius * 0.84, h = p.height;
  for (let i = 0; i < 3; i++) {
    const a = yaw + (i * Math.PI * 2) / 3;
    const tip: Point3 = [x + Math.cos(a) * r * 0.38, y + h * 0.56, z + Math.sin(a) * r * 0.38];
    stem(m, [x, y, z], tip, 0.024, 0.014, STEM_WOODY);
    leafCluster(m, tip[0], tip[1] - 0.1, tip[2], r * 0.54, h * 0.44, i === 0 ? "#3f6c39" : s.crown, a + 0.4);
    blossom(m, tip[0] + Math.cos(a) * 0.08, tip[1] + h * 0.24, tip[2] + Math.sin(a) * 0.08, 0.055, "#efe8d8");
  }
  leafCluster(m, x, y + h * 0.52, z, r * 0.56, h * 0.46, "#55854d", yaw + 1.1);
}

/** Arching cane rose (Rosa sp.) with slender stems, lower foliage fans, and cupped rose blooms. */
function drawRose(m: CitySolids, p: Plant, y: number, yaw: number): void {
  const s = SPECIES[p.species], [x, z] = p.at, r = p.radius * 0.86, h = p.height;
  for (let i = 0; i < 4; i++) {
    const a = yaw + (i * Math.PI * 2) / 4;
    const tip: Point3 = [x + Math.cos(a) * r * 0.62, y + h * (0.7 + 0.15 * (i % 2)), z + Math.sin(a) * r * 0.62];
    stem(m, [x, y, z], tip, 0.018, 0.01, STEM_ROSE);
    archedLeaf(m, x + Math.cos(a) * r * 0.24, y + h * 0.28, z + Math.sin(a) * r * 0.24, a + 0.35, r * 0.55, r * 0.26, 0.12, 0.02, s.crown, 0.92);
    if (s.flower) blossom(m, tip[0], tip[1] + 0.02, tip[2], 0.08, i % 2 ? s.flower : "#d86e82");
  }
  leafCluster(m, x, y + h * 0.22, z, r * 0.52, h * 0.38, "#476e37", yaw + 0.5);
}

/** Clipped Roman dwarf boxwood (Buxus sempervirens, ars topiaria) with dense stepped evergreen silhouette. */
function drawBox(m: CitySolids, p: Plant, y: number, yaw: number): void {
  const s = SPECIES[p.species], [x, z] = p.at, r = p.radius * 0.86, h = p.height;
  const sides = 6;
  const ring = (yy: number, rad: number, twist: number): Point3[] =>
    Array.from({ length: sides }, (_, i): Point3 => {
      const a = yaw + (i * Math.PI * 2) / sides + twist;
      return [x + Math.cos(a) * rad, y + yy, z + Math.sin(a) * rad * 0.94];
    });
  const b0 = ring(0.01, r * 0.78, 0), b1 = ring(h * 0.62, r, 0.12), b2 = ring(h * 0.92, r * 0.72, 0.24);
  const top: Point3 = [x, y + h, z];
  for (let i = 0; i < sides; i++) {
    const n = (i + 1) % sides, lt = 0.82 + 0.14 * Math.cos((i * Math.PI * 2) / sides - 0.8);
    m.face([b0[i]!, b0[n]!, b1[n]!, b1[i]!], "#2a4e2b", lt * 0.9);
    m.face([b1[i]!, b1[n]!, b2[n]!, b2[i]!], s.crown, lt);
    m.face([b2[i]!, b2[n]!, top], "#3e6c3f", lt + 0.08);
  }
}

/** Sculptural acanthus rosette (Acanthus mollis) of 7 arching deeply-lobed basal leaves. */
function drawAcanthus(m: CitySolids, p: Plant, y: number, yaw: number): void {
  const s = SPECIES[p.species], [x, z] = p.at, r = p.radius * 0.88, h = p.height;
  const leaves = 7;
  for (let i = 0; i < leaves; i++) {
    const a = yaw + (i * Math.PI * 2) / leaves + (i % 2 ? 0.12 : -0.08);
    const len = r * (0.85 + 0.18 * (i % 2));
    const arch = h * (0.78 + 0.22 * (i % 2));
    const paint = i % 3 === 0 ? "#5a7e3a" : i % 3 === 1 ? s.crown : "#7ca355";
    archedLeaf(m, x, y + 0.02, z, a, len, len * 0.44, arch, h * 0.2, paint, 0.86 + 0.12 * Math.cos(a - 0.6));
  }
}

/** Low creeping ivy ground mat (Hedera helix) hugging the soil with trailing runners. */
function drawIvy(m: CitySolids, p: Plant, y: number, yaw: number): void {
  const s = SPECIES[p.species], [x, z] = p.at, r = p.radius * 0.9, h = p.height;
  for (let i = 0; i < 5; i++) {
    const a = yaw + (i * Math.PI * 2) / 5 + 0.2 * (i % 2);
    const paint = i % 2 ? s.crown : "#2f4e2a";
    archedLeaf(m, x, y + 0.015, z, a, r * (0.78 + 0.2 * (i % 2)), r * 0.48, h * 0.65, 0.02, paint, 0.84 + 0.12 * Math.cos(a));
  }
}

/** Cupped cabbage rosette (Brassica oleracea) with broad outer leaves and pale inner head. */
function drawCabbage(m: CitySolids, p: Plant, y: number, yaw: number): void {
  const s = SPECIES[p.species], [x, z] = p.at, r = p.radius * 0.9, h = p.height;
  for (let i = 0; i < 6; i++) {
    const a = yaw + (i * Math.PI * 2) / 6;
    const paint = i % 2 ? s.crown : "#658a4b";
    archedLeaf(m, x, y + 0.015, z, a, r, r * 0.62, h * 0.72, h * 0.42, paint, 0.88 + 0.1 * Math.cos(a));
  }
  const hr = r * 0.42, hh = h * 0.78;
  const ring: Point3[] = [0, 1, 2, 3].map((i) => {
    const a = yaw + (i * Math.PI) / 2;
    return [x + Math.cos(a) * hr, y + hh * 0.48, z + Math.sin(a) * hr];
  });
  const apex: Point3 = [x, y + hh, z];
  for (let i = 0; i < 4; i++) m.face([ring[i]!, ring[(i + 1) % 4]!, apex], "#9db976", 0.96 + 0.06 * (i % 2));
}

/** Upright onion shoot cluster (Allium cepa) fanning from a pale bulb neck at the soil line. */
function drawOnion(m: CitySolids, p: Plant, y: number, yaw: number): void {
  const s = SPECIES[p.species], [x, z] = p.at, r = p.radius * 0.85, h = p.height;
  m.box(x, y, z, r * 0.45, 0.045, r * 0.45, BULB_NECK);
  for (let i = 0; i < 6; i++) {
    const a = yaw + (i * Math.PI * 2) / 6;
    const lean = r * (0.45 + 0.25 * (i % 2));
    const tipH = h * (0.82 + 0.2 * (i % 2));
    stem(m, [x, y + 0.03, z], [x + Math.cos(a) * lean, y + tipH, z + Math.sin(a) * lean], 0.015, 0.005, i % 2 ? s.crown : "#75964b");
  }
}

/** Draws any non-tree garden plant (or tree watering basin + stake) with species-accurate close-up geometry. */
export function drawDetailedPlant(m: CitySolids, p: Plant, y: number, rowAlongX: boolean): void {
  if (p.cls === "tree") {
    drawTreeBase(m, p, y);
    return;
  }
  if (p.cls === "vine") {
    drawVine(m, p, y, rowAlongX);
    return;
  }
  const yaw = (hashStr(p.id) % 360) * (Math.PI / 180);
  switch (p.species) {
    case "oleander": drawOleander(m, p, y, yaw); return;
    case "myrtle": drawMyrtle(m, p, y, yaw); return;
    case "rose": drawRose(m, p, y, yaw); return;
    case "box": drawBox(m, p, y, yaw); return;
    case "acanthus": drawAcanthus(m, p, y, yaw); return;
    case "ivy": drawIvy(m, p, y, yaw); return;
    case "cabbage": drawCabbage(m, p, y, yaw); return;
    case "onion": drawOnion(m, p, y, yaw); return;
    default: drawMyrtle(m, p, y, yaw);
  }
}
