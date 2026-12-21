// Generic classical Mediterranean architecture & lighting builders (no city names):
// - Fluted limestone brazier/torch pedestal with bronze bowl and warm oil flame
// - Limewashed mudbrick courtyard house with limestone socle, high timber clerestory shutters & terracotta roof
// - Colonnaded stone stoa / portico workplace for grid-lot fallback scenes
import { parcelSeed as seed, illuminated } from "../../../shared/layout/index.ts";
import type { CitySolids, Material } from "../../../shared/layout/index.ts";
import { framedDoor, framedWindow } from "./facade-openings.ts";
import { parcelWalls } from "./parcel-walls.ts";
import type { StreetDressing } from "./street-dressing.ts";
import type { StreetLamp } from "./street-path-types.ts";
import type { StreetBuilding } from "./street-scene.ts";

const WALK = "#b8a381";
const MARBLE = ["#ece4d2", "#e4dac5", "#dbd0b8"] as const;
const LIMESTONE = ["#b7ab96", "#a89c86", "#9a8f7b", "#8a806f"] as const;
const MUDBRICK = ["#dfd0b0", "#d6c29a", "#cbb286", "#e4d8be", "#c4a77d", "#d3bc94"] as const;
const TERRACOTTA = ["#b36644", "#a35a3b", "#965136", "#bd734e", "#8c4a32"] as const;
const LAMP_GLOW = "#f5bd62";
const TIMBER = "#58402c";
const BRONZE_DARK = "#3d3930";
const SHUTTER_WOOD = "#4f3a29";
const DOOR_WOOD = "#4a3626";

const pick = <T>(items: readonly T[], variant: number, fallback: T): T =>
  items[(variant >>> 0) % items.length] ?? fallback;

/** Fluted classical stone brazier pedestal with bronze bowl and warm olive-oil flame. */
export function classicalBrazier(mesh: CitySolids, lamp: StreetLamp, scale: number): void {
  const [x, y, z] = lamp.base;
  const b = (height: number, w: number, h: number, d: number, ink: Material) =>
    mesh.box(x, y + height * scale, z, w * scale, h * scale, d * scale, ink);
  b(0, 0.34, 0.16, 0.34, LIMESTONE[1]);
  b(0.16, 0.22, 0.1, 0.22, LIMESTONE[0]);
  b(0.26, 0.14, 1.18, 0.14, MARBLE[1]);
  b(1.44, 0.28, 0.08, 0.28, MARBLE[0]);
  b(1.52, 0.36, 0.14, 0.36, BRONZE_DARK);
  mesh.crown(x, y + 1.66 * scale, z, 0.16 * scale, 0.32 * scale, illuminated(LAMP_GLOW));
}

/** Draws a classical Mediterranean mudbrick-and-limestone courtyard house on a grid lot. */
export function classicalCourtyardHouse(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id), x = p.x, z = p.z, front = -p.side;
  const { width: w, depth: d, base, height: h } = p.shell;
  const [doorX, doorY] = p.entrance;
  const y = 0.33, wallZ = z + front * (d / 2), out: 1 | -1 = front > 0 ? 1 : -1;
  const wall = pick(MUDBRICK, k, MUDBRICK[0]);
  const socle = pick(LIMESTONE, k >>> 2, LIMESTONE[0]);
  const roof = pick(TERRACOTTA, k >>> 4, TERRACOTTA[0]);

  p.shell.first = m.vertexCount;
  m.tag(p.id);
  m.ground(x, z + front * 2.02, Math.min(0.96, w), 1.32, y + 0.02, WALK);
  m.box(x, y, z, w + 0.1, 0.28, d + 0.1, socle);
  parcelWalls(m, p, base, h, wall);
  const eave = base + h, rise = Math.min(0.56, Math.max(0.32, w * 0.18));
  m.box(x, eave - 0.04, z, w + 0.26, 0.06, d + 0.26, TIMBER);
  m.roof(x, eave + 0.02, z, w + 0.28, rise, d + 0.28, roof, wall, Math.min(w, d) * 0.24);

  m.box(doorX, y, wallZ + front * 0.12, 0.84, Math.max(0.06, doorY - y), 0.24, socle);
  framedDoor(m, {
    axis: "z", wallPos: wallZ, out, along: doorX, y: doorY, width: 0.56, height: 1.0,
    style: "residential", leaf: DOOR_WOOD, frame: socle, threshold: socle, glass: SHUTTER_WOOD, lit: k % 3 === 0,
  });
  // Apotropaic limestone herm pillar tucked beside the prothyron doorway, clear of the threshold.
  const hermX = doorX + (doorX <= x ? 0.52 : -0.52);
  if (Math.abs(hermX - x) < w * 0.44) {
    m.box(hermX, y, wallZ + front * 0.14, 0.18, 0.08, 0.18, socle);
    m.box(hermX, y + 0.08, wallZ + front * 0.14, 0.12, 0.52, 0.11, MARBLE[1]);
    m.box(hermX, y + 0.60, wallZ + front * 0.14, 0.14, 0.14, 0.13, MARBLE[0]);
  }
  for (const bx of [-0.26, 0.26]) {
    const wy = base + Math.min(h - 0.65, 1.35);
    if (wy > base + 0.2) {
      framedWindow(m, {
        axis: "z", wallPos: wallZ, out, along: x + bx * w, y: wy, width: 0.34, height: 0.42,
        frame: TIMBER, sill: socle, glass: SHUTTER_WOOD, lit: (k + (bx > 0 ? 1 : 0)) % 4 === 0,
      });
    }
  }
  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, eave + rise + 0.35, z];
}

/** Draws a classical colonnaded stoa / portico hall on a grid lot. */
export function classicalColonnadeWorkplace(m: CitySolids, p: StreetBuilding, dressing?: StreetDressing): void {
  const k = seed(p.id), x = p.x, z = p.z, front = -p.side;
  const { width: w, depth: d, base, height: h } = p.shell;
  const [doorX, doorY] = p.entrance;
  const y = 0.31, eave = base + Math.min(h, 2.8), wallZ = z + front * (d / 2), out: 1 | -1 = front > 0 ? 1 : -1;
  const marble = pick(MARBLE, k, MARBLE[0]), roof = pick(TERRACOTTA, k >>> 3, TERRACOTTA[0]);

  p.shell.first = m.vertexCount;
  m.tag(p.id);
  m.box(x, y, z, w + 0.3, 0.22, d + 0.3, LIMESTONE[0]);
  m.box(x, base, z - front * 0.25, w, eave - base, Math.max(0.8, d - 0.5), marble);
  const cols = Math.max(4, Math.round(w / 0.9));
  for (let i = 0; i < cols; i++) {
    const cx = x - w / 2 + 0.24 + (i * (w - 0.48)) / Math.max(1, cols - 1);
    m.box(cx, base, wallZ - front * 0.14, 0.22, eave - base - 0.2, 0.22, MARBLE[0]);
  }
  m.box(x, eave - 0.22, z, w + 0.12, 0.22, d + 0.12, MARBLE[1]);
  const rise = Math.min(0.7, Math.max(0.36, d * 0.18));
  m.roof(x, eave, z, w + 0.28, rise, d + 0.28, roof, marble, 0);
  framedDoor(m, {
    axis: "z", wallPos: wallZ - front * 0.45, out, along: doorX, y: doorY, width: 0.96, height: 1.05,
    style: "commercial", leaf: DOOR_WOOD, frame: MARBLE[0], threshold: LIMESTONE[0], glass: SHUTTER_WOOD, lit: true,
  });
  dressing?.roofName(m, p);
  p.shell.end = m.vertexCount;
  p.anchor = [x, eave + rise + 0.35, z];
}
