// Daylight falloff and localized period olive-oil lamps for ancient Roman houses.
// Open courts (atrium compluvium, peristyle, viridarium) stay bright by day; enclosed rooms dim
// naturally by door-hop distance from daylight. In evening, period oil lamps (lucernae) sit only
// where archaeologically appropriate (atrium, tablinum, triclinium, shop counters, main rooms).
import type { MapBox as Rect } from "./city-map-buildings.ts";
import { illuminated, pointInRing, ringArea, type CitySolids, type Point2 } from "../../../shared/layout/index.ts";
import type { HousePlan, HouseRoom, RoomUse } from "./ancient-house-plan.ts";
import { course } from "./ancient-shop-kit.ts";
import { boxOf } from "./city-map-plane.ts";

export interface HouseDaylight {
  /** Daylight factor per room id in [0.46, 1.0]: 1.0 for open-sky courts, dimming with depth indoors. */
  room(roomId: string): number;
  /** Whether this room is open to the sky (atrium compluvium, peristyle, garden, or unroofed court). */
  isOpenCourt(roomId: string): boolean;
  /** Wall face shade combining room daylight, orientation, and subtle floor-to-top ambient occlusion. */
  wallShade(roomId: string, dirSin: number, yMid: number, base: number, top: number): number;
  /** Floor shade combining room daylight with subtle edge darkening. */
  floorShade(roomId: string): number;
}

const OPEN_USES: ReadonlySet<RoomUse> = new Set(["atrium", "peristyle", "garden"]);
const UNLIT_USES: ReadonlySet<RoomUse> = new Set(["store", "latrine", "garden", "stairs", "peristyle"]);

export function computeHouseDaylight(
  plan: HousePlan,
  courts: Readonly<Record<string, Rect>>,
): HouseDaylight {
  const openSet = new Set<string>();
  const streetSet = new Set<string>();
  const adj = new Map<string, Set<string>>();

  for (const r of plan.rooms) {
    adj.set(r.id, new Set());
    if (r.unroofed || OPEN_USES.has(r.use) || courts[r.id] !== undefined) {
      openSet.add(r.id);
    }
  }
  for (const [a, b] of plan.doors) {
    if (a === "street" || b === "street") {
      const target = a === "street" ? b : a;
      if (adj.has(target)) streetSet.add(target);
      continue;
    }
    adj.get(a)?.add(b);
    adj.get(b)?.add(a);
  }

  // Dijkstra-like shortest weighted hop distance from open sky (0) or street opening (0.5).
  const dist = new Map<string, number>();
  const queue: [string, number][] = [];
  for (const id of openSet) { dist.set(id, 0); queue.push([id, 0]); }
  for (const id of streetSet) {
    if (!dist.has(id)) { dist.set(id, 0.5); queue.push([id, 0.5]); }
  }
  while (queue.length) {
    queue.sort((x, y) => x[1] - y[1]);
    const [cur, d] = queue.shift()!;
    if (d > (dist.get(cur) ?? Infinity)) continue;
    for (const nxt of adj.get(cur) ?? []) {
      const nd = d + 1;
      if (nd < (dist.get(nxt) ?? Infinity)) {
        dist.set(nxt, nd);
        queue.push([nxt, nd]);
      }
    }
  }

  const factors = new Map<string, number>();
  for (const r of plan.rooms) {
    const d = dist.get(r.id);
    let f: number;
    if (openSet.has(r.id)) f = 1.0;
    else if (d === undefined) f = 0.48;
    else if (d <= 0.5) f = r.use === "taberna" || r.use === "shop" ? 0.86 : 0.80;
    else if (d <= 1.0) f = r.use === "tablinum" || r.use === "ala" ? 0.78 : 0.70;
    else if (d <= 1.5) f = 0.64;
    else if (d <= 2.0) f = 0.55;
    else f = 0.48;
    // Service rooms (kitchen, store, latrine, corridor) tend to have smaller openings and soot/shadow.
    if (!openSet.has(r.id) && (r.use === "kitchen" || r.use === "store" || r.use === "latrine")) {
      f = Math.max(0.46, f * 0.88);
    }
    factors.set(r.id, f);
  }

  return {
    room: (roomId) => factors.get(roomId) ?? 0.68,
    isOpenCourt: (roomId) => openSet.has(roomId),
    wallShade: (roomId, dirSin, yMid, base, top) => {
      const day = factors.get(roomId) ?? 0.68;
      const span = Math.max(0.4, top - base);
      const frac = Math.max(0, Math.min(1, (yMid - base) / span));
      // Subtle floor-foot AO (0.89 at floor -> 1.02 at top) + gentle orientation variation.
      const vert = 0.89 + 0.13 * frac;
      const orient = 0.93 + 0.06 * dirSin;
      return Math.max(0.38, Math.min(1.0, day * vert * orient));
    },
    floorShade: (roomId) => {
      const day = factors.get(roomId) ?? 0.68;
      return Math.max(0.42, Math.min(1.0, day * 0.96));
    },
  };
}

function lampSpotInRoom(room: HouseRoom, court?: Rect): Point2 | null {
  const [l, r, n, f] = boxOf(room.ring);
  const w = r - l, d = f - n;
  if (w < 1.3 || d < 1.3) return null;
  const isFree = (px: number, pz: number): boolean => {
    if (!pointInRing([px, pz], room.ring)) return false;
    if (room.holes?.some((h) => pointInRing([px, pz], h))) return false;
    if (court && px >= court[0] - 0.35 && px <= court[1] + 0.35 && pz >= court[2] - 0.35 && pz <= court[3] + 0.35) {
      return false;
    }
    return true;
  };
  // Try perimeter/pier spots first for atria with courts, else near wall-side / room centre.
  const cx = (l + r) * 0.5, cz = (n + f) * 0.5;
  const shopSide = room.use === "taberna" || room.use === "shop";
  const candidates: Point2[] = court
    ? [
        [court[0] - 0.55, (court[2] + court[3]) * 0.5],
        [court[1] + 0.55, (court[2] + court[3]) * 0.5],
        [(court[0] + court[1]) * 0.5, court[3] + 0.55],
        [(court[0] + court[1]) * 0.5, court[2] - 0.55],
      ]
    : shopSide
      ? [
          [l + w * 0.24, n + d * 0.28],
          [l + w * 0.76, n + d * 0.28],
          [l + w * 0.24, n + d * 0.72],
          [l + w * 0.76, n + d * 0.72],
        ]
      : [
          [l + w * 0.34, n + d * 0.34],
          [l + w * 0.66, n + d * 0.66],
          [cx, cz],
          [l + w * 0.34, n + d * 0.66],
          [l + w * 0.66, n + d * 0.34],
        ];
  for (const pt of candidates) {
    if (isFree(pt[0], pt[1])) return pt;
  }
  return null;
}

const LAMP_PRIORITY: Partial<Record<RoomUse, number>> = {
  atrium: 1,
  tablinum: 2,
  triclinium: 3,
  shop: 4,
  taberna: 4,
  fauces: 5,
  ala: 6,
  cubiculum: 7,
  kitchen: 8,
  corridor: 9,
};

const wood = "#73432d", bronze = "#ae722f", terracotta = "#b56b3d", flame = "#f4b759";

function drawOilLampStand(m: CitySolids, x: number, yBase: number, z: number, tall: boolean): void {
  const h = tall ? 1.38 : 1.02;
  // Tripod foot, slender bronze/timber shaft, terracotta/bronze oil bowl (lucerna) and warm 2000 K flame.
  m.box(x, yBase, z, 0.24, 0.04, 0.24, bronze);
  m.box(x, yBase + 0.04, z, 0.055, h - 0.04, 0.055, tall ? bronze : wood);
  course(m, x, yBase + h, z, 0.11, 0.13, 0.065, tall ? bronze : terracotta, 7);
  m.box(x, yBase + h + 0.065, z, 0.055, 0.11, 0.055, illuminated(flame));
}

/**
 * Places localized period Roman olive-oil lamps (lucernae on bronze/timber lampstands) in key
 * occupied interior rooms so evening cutaways and rooms have authentic warm localized pools of light.
 */
export function drawHouseOilLamps(
  m: CitySolids,
  plan: HousePlan,
  courts: Readonly<Record<string, Rect>>,
  storey?: number,
  wallCap?: number,
): void {
  // Skip rooms that already author custom lamps (Tragic Poet atrium 3, Lupanar corridor).
  const skipAtrium = plan.id === "r6-i8-p5";
  const skipLupanar = plan.id === "r7-i12-p18" || plan.id === "r7-i12-p20";
  if (skipLupanar) return;

  const groundRooms = plan.rooms.filter((r) => !r.upper && !r.unroofed && !UNLIT_USES.has(r.use));
  const maxLamps = skipAtrium ? 3 : Math.min(5, Math.max(2, Math.ceil(groundRooms.length / 3.5)));
  const ordered = [...groundRooms]
    .filter((r) => !(skipAtrium && r.id === "3"))
    .filter((r) => Math.abs(ringArea(r.ring)) >= 3.2)
    .sort((a, b) => (LAMP_PRIORITY[a.use] ?? 20) - (LAMP_PRIORITY[b.use] ?? 20)
      || Math.abs(ringArea(b.ring)) - Math.abs(ringArea(a.ring)));

  let placed = 0;
  let cubiculaPlaced = 0;
  for (const room of ordered) {
    if (placed >= maxLamps) break;
    if (room.use === "cubiculum" && cubiculaPlaced >= 2) continue;
    const spot = lampSpotInRoom(room, courts[room.id]);
    if (!spot) continue;
    const yBase = room.upper ? (storey ?? 0) : 0;
    if (wallCap !== undefined && yBase + 1.55 > wallCap) continue;
    m.tag(`${plan.id}/${room.id}/lamp`);
    const tall = room.use === "atrium" || room.use === "tablinum" || room.use === "triclinium";
    drawOilLampStand(m, spot[0], yBase, spot[1], tall);
    placed++;
    if (room.use === "cubiculum") cubiculaPlaced++;
  }
}
