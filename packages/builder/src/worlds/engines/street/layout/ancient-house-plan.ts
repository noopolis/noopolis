import type { MapBox as Rect } from "./city-map-buildings.ts";
// Plan coordinates are metres. Stand at the street facing in: x right, z towards the rear.
import { pointInRing, ringArea, type Point2 } from "../../../shared/layout/index.ts";
import { clipPolygonPieces, orientRing } from "./city-map-clip.ts";
import { boxOf, insidePoint, nearestOnRing, projectOnSegment } from "./city-map-plane.ts";

export type RoomUse = "fauces" | "taberna" | "atrium" | "ala" | "cubiculum" | "tablinum" | "triclinium" |
  "peristyle" | "garden" | "kitchen" | "corridor" | "stairs" | "latrine" | "shop" | "bakery" | "store" | "room";
export type HousePlanKind = "atrium-peristyle" | "atrium" | "shop-dwelling" | "irregular";

export interface HouseRoom {
  id: string;
  use: RoomUse;
  ring: Point2[];
  holes?: Point2[][];
  upper?: boolean;
  tetrastyle?: boolean;
  unroofed?: boolean;
  counter?: { dolia: number; straight: boolean };
}
export type HouseDoor = [from: string, to: string, x: number, z: number, width: number];
export interface HousePlan {
  id: string;
  plot: Point2[];
  rooms: HouseRoom[];
  doors: HouseDoor[];
  source: "generated" | "survey";
  domus?: boolean;
  reconstructed?: boolean;
  planKind?: HousePlanKind;
}
export interface HouseProgram {
  id: string;
  plot: Point2[];
  rooms?: HouseRoom[];
  doors?: HouseDoor[];
  shops?: boolean;
  shopOnly?: boolean;
  domus?: boolean;
  reconstructed?: boolean;
  planKind?: HousePlanKind;
  // Optional role-inference hook invoked after surveying rooms are clipped to `plot`.
  inferRoles?: (plot: Point2[], rooms: HouseRoom[]) => HousePlanKind;
}
export function rectangle([x, u, z, v]: Rect): Point2[] {
  return [[x, z], [u, z], [u, v], [x, v]];
}

function generated({ plot, shops, shopOnly }: HouseProgram): { rooms: HouseRoom[]; planKind: HousePlanKind } {
  const [l, r, n, f] = boxOf(plot), width = r - l, depth = f - n;
  const area = Math.abs(ringArea(plot));
  const fillRatio = area / Math.max(1e-3, width * depth);
  const rooms: HouseRoom[] = [];
  function add(id: string, use: RoomUse, left: number, right: number, front: number, back: number, unroofed = false): void {
    if (left === 0 && right === 1 && front === 0 && back === 1) {
      if (area > .3) rooms.push({ id, use, ring: [...plot], ...(unroofed && { unroofed }) });
      return;
    }
    const pad = .05;
    const band = rectangle([
      left === 0 ? l - pad : l + left * width,
      right === 1 ? r + pad : r - (1 - right) * width,
      front === 0 ? n - pad : n + front * depth,
      back === 1 ? f + pad : f - (1 - back) * depth,
    ]);
    const ring = clipPolygonPieces(band, plot).sort((a, b) => ringArea(b) - ringArea(a))[0];
    if (ring && ringArea(ring) > .3) rooms.push({ id, use, ring, ...(unroofed && { unroofed }) });
  }
  // Preserve small shop dwellings and irregular/narrow lots without forcing an atrium.
  if (shopOnly || width < 7 || depth < 10 || area < 90 || fillRatio < 0.6) {
    const split = depth > 7 && width > 2;
    add("front", shopOnly ? "taberna" : "room", 0, 1, 0, split ? .6 : 1);
    if (split) add("back", shopOnly ? "store" : "cubiculum", 0, 1, .6, 1);
    return { rooms, planKind: shopOnly || width < 7 || depth < 10 ? "shop-dwelling" : "irregular" };
  }
  const hasPeristyle = depth >= 18 && area >= 220;
  add("fauces", "fauces", .4, .6, 0, .2);
  add("atrium", "atrium", .24, .76, .2, .53);
  add("tablinum", "tablinum", .24, .66, .53, .7);
  add("andron", "corridor", .66, .76, .53, .7);
  for (const [side, a, b, c, d] of [["left", 0, .4, 0, .24], ["right", .6, 1, .76, 1]] as const) {
    add(side + "-front", shops ? "taberna" : "cubiculum", a, b, 0, .2);
    add(side + "-bed", "cubiculum", c, d, .2, .39);
    add(side + "-ala", "ala", c, d, .39, .53);
    add(side + "-rear", side === "left" ? "kitchen" : "store", c, d, .53, .7);
  }
  if (hasPeristyle) {
    add("garden", "peristyle", 0, .66, .7, 1);
    add("dining", "triclinium", .66, 1, .7, 1);
  } else {
    add("garden", "garden", 0, .66, .7, 1, true);
    add("dining", "triclinium", .66, 1, .7, 1);
  }
  return { rooms, planKind: hasPeristyle ? "atrium-peristyle" : "atrium" };
}

// Fit surveyed clear floors to the quantised street shell. A doorway may project past the bake by a few cm.
function fit(room: HouseRoom, plot: Point2[]): HouseRoom[] {
  const ring = orientRing(room.ring, true);
  const clipped = clipPolygonPieces(ring, plot).sort((a, b) => ringArea(b) - ringArea(a))[0];
  return clipped && ringArea(clipped) > .3 ? [{ ...room, ring: clipped }] : [];
}

function contact(a: HouseRoom, b: HouseRoom): { door: HouseDoor; cost: number } {
  let cost = Infinity, at: Point2 = [0, 0], width = .85;
  // Prefer a broad common sill to a corner contact.
  a.ring.forEach((p, i) => {
    const q = a.ring[(i + 1) % a.ring.length]!, dx = q[0] - p[0], dz = q[1] - p[1], length = Math.hypot(dx, dz);
    if (length < .25) return;
    b.ring.forEach((r, j) => {
      const s = b.ring[(j + 1) % b.ring.length]!;
      const u = projectOnSegment(r, p, q).t, v = projectOnSegment(s, p, q).t;
      if (u <= v) return;
      const t = (u + v) / 2, x = p[0] + t * dx, z = p[1] + t * dz;
      const { at: [ex, ez], distance } = projectOnSegment([x, z], r, s);
      const span = (u - v) * length, score = distance + Math.max(0, 1 - span);
      if (score >= cost) return;
      cost = score;
      at = [(x + ex) / 2, (z + ez) / 2];
      width = Math.min(Math.max(.76, span - .1), [a, b].some(room => room.use === "ala" || room.use === "tablinum") ? 2.4 : 1);
    });
  });
  return { cost, door: [a.id, b.id, ...at, width] };
}

const AXIAL_PAIRS = new Set([
  "fauces:fauces",
  "fauces:atrium", "atrium:fauces",
  "atrium:tablinum", "tablinum:atrium",
  "atrium:ala", "ala:atrium",
  "tablinum:peristyle", "peristyle:tablinum",
  "tablinum:garden", "garden:tablinum",
  "corridor:atrium", "atrium:corridor",
  "corridor:peristyle", "peristyle:corridor",
  "corridor:garden", "garden:corridor",
  "peristyle:garden", "garden:peristyle",
  "peristyle:triclinium", "triclinium:peristyle",
  "garden:triclinium", "triclinium:garden",
]);

function inferDoors(plot: Point2[], rooms: HouseRoom[]): HouseDoor[] {
  const doors: HouseDoor[] = [];
  const byId = new Map(rooms.map((r) => [r.id, r]));
  const parent = new Map<string, string>([["street", "street"]]);
  for (const r of rooms) parent.set(r.id, r.id);
  const find = (id: string): string => {
    let cur = id;
    while (parent.get(cur) !== cur) cur = parent.get(cur)!;
    let node = id;
    while (node !== cur) {
      const next = parent.get(node)!;
      parent.set(node, cur);
      node = next;
    }
    return cur;
  };
  const unite = (a: string, b: string): void => {
    const ra = find(a), rb = find(b);
    if (ra === rb) return;
    if (rb === find("street")) parent.set(ra, rb);
    else parent.set(rb, ra);
  };
  const onStreet = (id: string): boolean => find(id) === find("street");

  const onPerimeter = (r: HouseRoom): boolean => Math.min(...r.ring.map((p) => nearestOnRing(p, plot).distance)) < 1.15;
  const entries = rooms.filter(r => (r.use === "taberna" || r.use === "fauces" || r.use === "shop") && onPerimeter(r));
  if (!entries.length) {
    const perim = rooms.filter(onPerimeter);
    const pool = perim.length ? perim : rooms;
    const first = pool.slice().sort((a, b) => boxOf(a.ring)[2] - boxOf(b.ring)[2])[0];
    if (first) entries.push(first);
  }
  // Put the frontmost street-facing room first so plan.doors[0] faces the street frontage.
  entries.sort((a, b) => boxOf(a.ring)[2] - boxOf(b.ring)[2]);
  function entry(r: HouseRoom): HouseDoor {
    const [l, u, n] = boxOf(r.ring);
    const target: Point2 = [(l + u) / 2, n];
    const mids: Point2[] = r.ring.map((p, i) => {
      const q = r.ring[(i + 1) % r.ring.length]!;
      return [(p[0] + q[0]) * 0.5, (p[1] + q[1]) * 0.5];
    });
    const candidates = [nearestOnRing(target, r.ring).at, ...mids, ...r.ring];
    const w = Math.min(r.use === "taberna" || r.use === "shop" ? 3.4 : 1.45, (u - l) * .78);
    const maxWall = w + 0.28;
    const nearest = candidates.map((p) => {
      const hit = nearestOnRing(p, plot);
      let [nx, nz] = hit.normal;
      if (pointInRing([hit.at[0] + nx * 0.05, hit.at[1] + nz * 0.05], plot)) { nx = -nx; nz = -nz; }
      const frontPen = hit.distance < maxWall ? 1.15 * Math.max(0, nz + 0.45) : 4.0;
      return { p, edge: hit.at, cost: hit.distance + frontPen + .06 * Math.hypot(p[0] - target[0], p[1] - n) };
    }).sort((a, b) => a.cost - b.cost)[0]!;
    return ["street", r.id, (nearest.edge[0] + nearest.p[0]) / 2, (nearest.edge[1] + nearest.p[1]) / 2, w];
  }
  for (const r of entries) {
    doors.push(entry(r));
    unite("street", r.id);
  }
  const clears = (r: HouseRoom, x: number, z: number, w: number): boolean =>
    [r.ring, ...(r.holes ?? [])].some((ring) => nearestOnRing([x, z], ring).distance < w / 2 + 0.16);
  const bounds = rooms.map(r => boxOf(r.ring));
  const joins = rooms.flatMap((a, i) => {
    const [l, r, n, f] = bounds[i]!;
    return rooms.slice(i + 1).flatMap((b, j) => {
      const [x, u, z, v] = bounds[i + 1 + j]!;
      if (x > r + 1.65 || u < l - 1.65 || z > f + 1.65 || v < n - 1.65) return [];
      // A room inside a portico shares its inner boundary, not the portico exterior.
      const nested = x > l && u < r && z > n && v < f ? [a, b] as const : l > x && r < u && n > z && f < v ? [b, a] as const : null;
      if (nested && nested[1].ring.every(p => pointInRing(p, nested[0].ring))) {
        const [outer, inner] = nested;
        (outer.holes ??= []).push(inner.ring);
        return [contact({ ...outer, ring: [...inner.ring].reverse() }, inner)];
      }
      return [contact(a, b)];
    });
  })
    .filter(({ cost, door: [a, b, x, z, w] }) => {
      const ra = byId.get(a), rb = byId.get(b);
      return cost < 1.65 && !!ra && !!rb && pointInRing([x, z], plot) && clears(ra, x, z, w) && clears(rb, x, z, w);
    })
    .sort((a, b) => {
      const tabPen = (d: HouseDoor): number => {
        const ua = byId.get(d[0])?.use, ub = byId.get(d[1])?.use;
        return (ua === "taberna" && ub !== "taberna" && ub !== "store") || (ub === "taberna" && ua !== "taberna" && ua !== "store") ? 0.45 : 0;
      };
      return (a.cost + tabPen(a.door)) - (b.cost + tabPen(b.door));
    });

  // Wire direct axial domus passages first so street -> fauces -> atrium -> tablinum -> garden always stays open.
  const added = new Set<string>();
  const pairKey = (a: string, b: string): string => a < b ? `${a}|${b}` : `${b}|${a}`;
  for (const join of joins) {
    const [a, b] = join.door;
    const ra = byId.get(a), rb = byId.get(b);
    if (!ra || !rb || !AXIAL_PAIRS.has(`${ra.use}:${rb.use}`)) continue;
    const key = pairKey(a, b);
    if (added.has(key)) continue;
    added.add(key);
    doors.push(join.door);
    unite(a, b);
  }

  while (rooms.some(r => !onStreet(r.id))) {
    const next = joins.find(({ door: [a, b] }) => onStreet(a) !== onStreet(b));
    if (next) {
      unite(next.door[0], next.door[1]);
      added.add(pairKey(next.door[0], next.door[1]));
      doors.push(next.door);
    } else {
      // Detached groups (notably independent tabernae) need their own street door.
      const independent = rooms.filter(r => !onStreet(r.id)).map(entry).sort((a, b) =>
        nearestOnRing([a[2], a[3]], plot).distance - nearestOnRing([b[2], b[3]], plot).distance)[0]!;
      unite("street", independent[1]);
      doors.push(independent);
    }
  }
  return doors;
}

export function romanHousePlan(input: HouseProgram): HousePlan {
  const plot = orientRing(input.plot, true);
  const surveyed = (input.rooms ?? []).flatMap(r => fit(r, plot));
  const inferredKind = surveyed.length && input.inferRoles ? input.inferRoles(plot, surveyed) : undefined;
  const gen = surveyed.length ? null : generated({ ...input, plot });
  const rooms = surveyed.length ? surveyed : gen!.rooms;
  // Detect nested rooms even when explicit doors are supplied (e.g. Faun Great Peristyle 40 enclosing garden 39).
  if (input.doors && surveyed.length > 1) {
    const bounds = rooms.map(r => boxOf(r.ring));
    for (let i = 0; i < rooms.length; i++) {
      const a = rooms[i]!, [l, r, n, f] = bounds[i]!;
      for (let j = i + 1; j < rooms.length; j++) {
        const b = rooms[j]!, [x, u, z, v] = bounds[j]!;
        const nested = x > l && u < r && z > n && v < f ? [a, b] as const : l > x && r < u && n > z && f < v ? [b, a] as const : null;
        if (nested && nested[1].ring.every(p => pointInRing(p, nested[0].ring))) {
          (nested[0].holes ??= []).push(nested[1].ring);
        }
      }
    }
  }
  const source: HousePlan["source"] = surveyed.length ? "survey" : "generated";
  const planKind = surveyed.length ? (inferredKind ?? input.planKind) : gen!.planKind;
  return {
    id: input.id, plot, rooms,
    doors: input.doors ?? inferDoors(plot, rooms),
    source,
    ...(input.domus && { domus: true }),
    ...(input.reconstructed || source === "generated" ? { reconstructed: true } : {}),
    ...(planKind && { planKind }),
  };
}

export function courtOpening(room: HouseRoom): Rect | undefined {
  // An outer peristyle portico that already cuts a hole for a nested inner garden delegates its opening to that garden.
  if (room.use === "peristyle" && room.holes?.length) return undefined;
  const [l, r, n, f] = boxOf(room.ring);
  const rw = r - l, rd = f - n;
  const bcx = (l + r) * 0.5, bcz = (n + f) * 0.5;
  const [x, z] = pointInRing([bcx, bcz], room.ring) ? [bcx, bcz] : insidePoint(room.ring);

  let hw: number, hd: number;
  if (room.use === "garden") {
    hw = Math.max(0.6, rw * 0.44);
    hd = Math.max(0.6, rd * 0.44);
  } else if (room.use === "peristyle") {
    hw = Math.min(Math.max(1.4, rw * 0.34), Math.max(1.4, rw * 0.5 - 1.8));
    hd = Math.min(Math.max(1.4, rd * 0.34), Math.max(1.4, rd * 0.5 - 1.8));
  } else {
    // Atrium: compluvium / impluvium centred in the atrium with realistic Vitruvian ~1/3 clear-span proportions.
    hw = Math.min(1.85, Math.max(0.62, rw * 0.19));
    hd = Math.min(2.35, Math.max(0.72, rd * 0.19));
  }

  for (const s of [1, .85, .7, .55, .42]) {
    const bounds: Rect = [x - hw * s, x + hw * s, z - hd * s, z + hd * s];
    const rect = rectangle(bounds);
    const fitsRing = rect.every(p => pointInRing(p, room.ring))
      && Math.abs(ringArea(clipPolygonPieces(rect, room.ring)[0] ?? []) - 4 * hw * s * hd * s) < 0.05;
    if (hw * s > .48 && hd * s > .48 && fitsRing
      && !room.holes?.some(h => clipPolygonPieces(rect, h).some(p => ringArea(p) > 1e-5))) return bounds;
  }
  return undefined;
}
