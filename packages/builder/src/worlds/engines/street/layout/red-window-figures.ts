// One standing figure for each ground-floor window that the facade shader lights red.
// The figure stands inside the room, behind the glass. Nothing here names a city.
import type { CityMap, MapBuilding } from "./city-map-data.ts";
import { GROUND_Y } from "./city-map-levels.ts";
import { nightWindowFronts, redRoomEdge } from "./city-map-night-windows.ts";
import { ringArea } from "../../../shared/layout/index.ts";
import type { Point3 } from "../../../shared/layout/index.ts";

export interface WindowFigure { id: string; at: Point3; heading: number }

export interface RedRoom {
  id: string;
  at: Point3;
  heading: number;
  x: number;
  z: number;
  nx: number;
  nz: number;
  ax: number;
  az: number;
  sill: number;
  head: number;
  half: number;
}

export interface NightPose { id: string; at: number[]; heading: number; mode: string; posture: string; moving: boolean; offstage: boolean; scale?: number; [detail: string]: unknown }

/** Crowd figures for the red windows that named staff did not take. */
export function crowdWindowPoses(figures: readonly WindowFigure[], claimed: ReadonlySet<string>, minute: number | undefined): NightPose[] {
  if (minute === undefined) return [];
  const now = ((minute % 1440) + 1440) % 1440;
  const open = now >= 19 * 60 || now < 3 * 60;
  if (!open) return [];
  const poses: NightPose[] = [];
  for (const figure of figures) {
    if (claimed.has(figure.id)) continue;
    poses.push({ id: figure.id, at: [...figure.at], heading: figure.heading, mode: "walk", posture: "standing", moving: false, offstage: false, scale: 0.62, roomLight: 1 });
  }
  return poses;
}

const HOUSE = 1, SHOP = 2, BLOCK = 3;
const BAY: Partial<Record<number, number>> = { [HOUSE]: 1, [SHOP]: 1.05, [BLOCK]: 1.25 };
const SMALL_HOUSE = 140;

function hashOf(n: number): number {
  let h = Math.imul(n ^ 0x9e3779b9, 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  return (h ^ (h >>> 16)) >>> 0;
}

function facadeStyle(building: MapBuilding): number | undefined {
  switch (building.use) {
    case "shop": return SHOP;
    case "house": return building.year && building.year >= 1950 ? BLOCK : HOUSE;
    case "houseboat":
    case "church":
    case "works":
    case "ruin": return undefined;
    default: return BLOCK;
  }
}

// The facade shader's rand, so what it draws (a door, a lit window) can be found here.
export function shaderRand(a: number, b: number, c: number): number {
  const x = Math.max(0, a) >>> 0, y = Math.max(0, b + 64) >>> 0, z = Math.max(0, c + 16) >>> 0;
  let h = (Math.imul(x, 747796405) + Math.imul(y, 2891336453) + Math.imul(z, 277803737)) >>> 0;
  h ^= h >>> 16; h = Math.imul(h, 2246822519) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 3266489917) >>> 0;
  h ^= h >>> 16;
  return (h & 65535) / 65535;
}

function pane(style: number): { lo: number; hi: number } | undefined {
  if (style === HOUSE) return { lo: 0.5, hi: 1.4 };
  if (style === SHOP) return { lo: 0.16, hi: 1.38 };
  if (style === BLOCK) return { lo: 0.4, hi: 1.3 };
  return undefined;
}

const cache = new WeakMap<CityMap, WindowFigure[]>();

/** Every red ground-floor window on the map, cached on the map. */
export function redWindowFigures(map: CityMap): WindowFigure[] {
  const hit = cache.get(map);
  if (hit) return hit;
  const fronts = nightWindowFronts(map);
  const figures: WindowFigure[] = [];
  for (const building of map.buildings) {
    const edges = fronts.get(building.index);
    if (!edges || building.outline || building.hidden) continue;
    figures.push(...roomsOn(building, edges).map((room) => ({ id: room.id, at: room.at, heading: room.heading })));
  }
  cache.set(map, figures);
  return figures;
}

export function roomsOn(building: MapBuilding, edges: ReadonlySet<number>): RedRoom[] {
  const style = facadeStyle(building);
  if (style === undefined) return [];
  const glass = pane(style);
  const target = BAY[style];
  const ring = building.rings[0] ?? [];
  if (!glass || !target || ring.length < 3) return [];
  const area = Math.abs(ringArea(ring));
  const bayTarget = style === HOUSE && area >= SMALL_HOUSE ? 1.25 : target;
  const edge = redRoomEdge(ring, edges);
  const a = edge === undefined ? undefined : ring[edge];
  const b = edge === undefined ? undefined : ring[(edge + 1) % ring.length];
  if (edge === undefined || !a || !b) return [];
  const seed = hashOf(building.index) & 511;
  const floor = GROUND_Y + building.base;
  const dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
  if (length < 0.7 || style !== HOUSE) return [];
  const count = Math.max(1, Math.round(length / bayTarget));
  const door = shaderRand(seed, 0, 91) < 0.28;
  const col = door && count > 1 ? 1 : 0;
  if (door && count === 1) return [];
  const bay = length / count;
  const nx = dz / length, nz = -dx / length;
  const t = (col + 0.5) * bay / length;
  const x = a[0] + dx * t, z = a[1] + dz * t;
  const y = floor + glass.lo + 0.02;
  return [{
    id: "win." + building.index + "." + edge + "." + col,
    at: [x - nx * 0.36, y, z - nz * 0.36],
    heading: Math.atan2(nz, nx),
    x, z, nx, nz, ax: dx / length, az: dz / length,
    sill: y, head: floor + glass.hi - 0.06, half: Math.min(0.34, bay * 0.32),
  }];
}
