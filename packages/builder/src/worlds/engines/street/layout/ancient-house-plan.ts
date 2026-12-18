import type { MapBox as Rect } from "./city-map-buildings.ts";
// Plan coordinates are metres. Stand at the street facing in: x right, z towards the rear.
import { pointInRing, ringArea, type Point2 } from "../../../shared/layout/index.ts";
import { clipPolygonPieces, orientRing } from "./city-map-clip.ts";
import { boxOf, insidePoint, nearestOnRing, projectOnSegment } from "./city-map-plane.ts";

export type RoomUse = "fauces" | "taberna" | "atrium" | "ala" | "cubiculum" | "tablinum" | "triclinium" |
  "peristyle" | "kitchen" | "corridor" | "stairs" | "latrine" | "shop" | "bakery" | "store" | "room";
export interface HouseRoom {
  id: string;
  use: RoomUse;
  ring: Point2[];
  holes?: Point2[][];
  upper?: boolean;
  counter?: { dolia: number; straight: boolean };
}
export type HouseDoor = [from: string, to: string, x: number, z: number, width: number];
export interface HousePlan {
  id: string;
  plot: Point2[];
  rooms: HouseRoom[];
  doors: HouseDoor[];
  source: "generated" | "survey";
}
export interface HouseProgram {
  id: string;
  plot: Point2[];
  rooms?: HouseRoom[];
  doors?: HouseDoor[];
  shops?: boolean;
  shopOnly?: boolean;
  streetEdge?: (point: Point2, normal: Point2) => boolean;
}
export function rectangle([x,u,z,v]: Rect): Point2[] {
  return [[x,z],[u,z],[u,v],[x,v]];
}

function generated({ plot, shops, shopOnly }: HouseProgram): HouseRoom[] {
  const [l,r,n,f] = boxOf(plot), width = r-l, depth = f-n;
  const rooms: HouseRoom[] = [];
  function add(id: string, use: RoomUse, left: number, right: number, front: number, back: number): void {
    if (left === 0 && right === 1 && front === 0 && back === 1) {
      if (ringArea(plot) > .3) rooms.push({ id, use, ring: [...plot] });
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
    if (ring && ringArea(ring) > .3) rooms.push({ id, use, ring });
  }
  if (shopOnly || width < 7 || depth < 10) {
    const split = depth > 7 && width > 2;
    add("front", shopOnly ? "taberna" : "room", 0,1,0,split ? .6 : 1);
    if (split) add("back", shopOnly ? "store" : "cubiculum", 0,1,.6,1);
    return rooms;
  }
  add("fauces","fauces",.4,.6,0,.2);
  add("atrium","atrium",.24,.76,.2,.53);
  add("tablinum","tablinum",.24,.76,.53,.7);
  for (const [side,a,b,c,d] of [["left",0,.4,0,.24],["right",.6,1,.76,1]] as const) {
    add(side+"-front",shops ? "taberna" : "cubiculum",a,b,0,.2);
    add(side+"-bed","cubiculum",c,d,.2,.39);
    add(side+"-ala","ala",c,d,.39,.53);
    add(side+"-rear",side === "left" ? "kitchen" : "store",c,d,.53,.7);
  }
  add("garden","peristyle",0,.66,.7,1);
  add("dining","triclinium",.66,1,.7,1);
  return rooms;
}

// Fit surveyed clear floors to the quantised street shell. A doorway may project past the bake by a few cm.
function fit(room: HouseRoom, plot: Point2[]): HouseRoom[] {
  const ring = orientRing(room.ring,true);
  const clipped = clipPolygonPieces(ring,plot).sort((a,b) => ringArea(b)-ringArea(a))[0];
  return clipped && ringArea(clipped) > .3 ? [{ ...room, ring: clipped }] : [];
}

function contact(a: HouseRoom, b: HouseRoom): { door: HouseDoor; cost: number } {
  let cost = Infinity, at: Point2 = [0,0], width = .85;
  // Prefer a broad common sill to a corner contact.
  a.ring.forEach((p,i) => {
    const q = a.ring[(i+1)%a.ring.length]!, dx = q[0]-p[0], dz = q[1]-p[1], length = Math.hypot(dx,dz);
    if (length < .25) return;
    b.ring.forEach((r,j) => {
      const s = b.ring[(j+1)%b.ring.length]!;
      const u = projectOnSegment(r,p,q).t, v = projectOnSegment(s,p,q).t;
      if (u <= v) return;
      const t = (u+v)/2, x = p[0]+t*dx, z = p[1]+t*dz;
      const { at: [ex,ez], distance } = projectOnSegment([x,z],r,s);
      const span = (u-v)*length, score = distance+Math.max(0,1-span);
      if (score >= cost) return;
      cost = score;
      at = [(x+ex)/2,(z+ez)/2];
      const safeHalf = Math.max(0.22, span / 2 - 0.04);
      const safeW = Math.max(0.45, 2 * (Math.hypot(safeHalf, distance / 2) - 0.18));
      width = Math.min(safeW, [a, b].some(room => room.use === "ala" || room.use === "tablinum") ? 2.4 : 1);
    });
  });
  return { cost, door: [a.id,b.id,...at,width] };
}

function pickFrontageDoor(
  plot: readonly Point2[],
  r: HouseRoom,
  maxW: number,
  streetEdge: ((point: Point2, normal: Point2) => boolean) | undefined,
  requireOpen: boolean,
  frontOnly: boolean,
  minSpan = 0.55,
): HouseDoor | undefined {
  const [l, u, n] = boxOf(r.ring);
  const target: Point2 = [(l + u) / 2, n];
  const roomRing = orientRing(r.ring, true);
  let bestScore = Infinity, bestDoor: HouseDoor | undefined;
  roomRing.forEach((p, i) => {
    const q = roomRing[(i + 1) % roomRing.length]!;
    const dx = q[0] - p[0], dz = q[1] - p[1], len = Math.hypot(dx, dz);
    if (len < minSpan) return;
    const ux = dx / len, uz = dz / len;
    plot.forEach((a, j) => {
      const b = plot[(j + 1) % plot.length]!;
      const pdx = b[0] - a[0], pdz = b[1] - a[1], plen = Math.hypot(pdx, pdz);
      if (plen < minSpan) return;
      if ((ux * pdx + uz * pdz) / plen < 0.75) return;
      // Outward normal of CCW plot edge a->b in (x,z) is (pdz/plen, -pdx/plen); street faces -z (nz < -0.5).
      const nx = pdz / plen, nz = -pdx / plen;
      if (frontOnly && nz > -0.5) return;
      const t0 = projectOnSegment(a, p, q).t, t1 = projectOnSegment(b, p, q).t;
      const lo = Math.max(0, Math.min(t0, t1)), hi = Math.min(1, Math.max(t0, t1));
      const span = (hi - lo) * len;
      if (span < minSpan) return;
      const midT = (lo + hi) / 2;
      const mx = p[0] + midT * dx, mz = p[1] + midT * dz;
      const { at: [ex, ez], distance } = projectOnSegment([mx, mz], a, b);
      if (distance > 1.2) return;
      if (requireOpen && streetEdge && !streetEdge([ex, ez], [nx, nz])) return;
      const score = distance + 0.04 * Math.hypot(mx - target[0], mz - n) + (frontOnly ? 0 : (1 + nz) * 0.25);
      if (score >= bestScore) return;
      bestScore = score;
      const d = distance / 2;
      const safeHalf = Math.max(0.2, span / 2 - 0.04);
      const safeW = Math.max(0.22, 2 * (Math.hypot(safeHalf, d) - 0.18));
      bestDoor = ["street", r.id, (ex + mx) / 2, (ez + mz) / 2, Math.min(maxW, safeW)];
    });
  });
  return bestDoor;
}

/** True when `room` shares a parallel perimeter span with an open street-facing edge of `plot`. */
export function hasOpenFrontage(
  plot: readonly Point2[],
  room: HouseRoom,
  streetEdge: (point: Point2, normal: Point2) => boolean,
): boolean {
  const ccw = orientRing(plot, true);
  return !!(pickFrontageDoor(ccw, room, 1.45, streetEdge, true, false, 0.55)
    ?? pickFrontageDoor(ccw, room, 1.45, streetEdge, true, false, 0.35));
}

function inferDoors(plot: Point2[], rooms: HouseRoom[], streetEdge?: (point: Point2, normal: Point2) => boolean): HouseDoor[] {
  const doors: HouseDoor[] = [];
  const linked = new Set<string>();
  const entries = rooms.filter(r => r.use === "taberna" || r.use === "fauces" || r.use === "shop");
  if (!entries.length && rooms[0]) entries.push(rooms[0]);
  function entry(r: HouseRoom): HouseDoor {
    const maxW = r.use === "taberna" || r.use === "shop" ? 3.4 : 1.45;
    const picked =
      (streetEdge && (
        pickFrontageDoor(plot, r, maxW, streetEdge, true, true, 0.55) ??
        pickFrontageDoor(plot, r, maxW, streetEdge, true, false, 0.55) ??
        pickFrontageDoor(plot, r, maxW, streetEdge, true, true, 0.35) ??
        pickFrontageDoor(plot, r, maxW, streetEdge, true, false, 0.35)
      )) ??
      pickFrontageDoor(plot, r, maxW, undefined, false, true, 0.55) ??
      pickFrontageDoor(plot, r, maxW, undefined, false, false, 0.55) ??
      pickFrontageDoor(plot, r, maxW, undefined, false, false, 0.35);
    if (picked) return picked;
    const [l, u, n] = boxOf(r.ring);
    const target: Point2 = [(l + u) / 2, n];
    const candidates = [nearestOnRing(target, r.ring).at, ...r.ring];
    const nearest = candidates.map(p => ({ p, cost: nearestOnRing(p, plot).distance + .06 * Math.hypot(p[0] - target[0], p[1] - n) }))
      .sort((a, b) => a.cost - b.cost)[0]!.p;
    const edge = nearestOnRing(nearest, plot).at;
    return ["street", r.id, (edge[0] + nearest[0]) / 2, (edge[1] + nearest[1]) / 2, Math.min(maxW, Math.max(0.65, (u - l) * .78))];
  }
  for (const r of entries) {
    doors.push(entry(r));
    linked.add(r.id);
  }
  const bounds = rooms.map(r => boxOf(r.ring));
  const joins = rooms.flatMap((a,i) => {
    const [l,r,n,f] = bounds[i]!;
    return rooms.slice(i+1).flatMap((b,j) => {
      const [x,u,z,v] = bounds[i+1+j]!;
      if (x>r+1.65 || u<l-1.65 || z>f+1.65 || v<n-1.65) return [];
      // A room inside a portico shares its inner boundary, not the portico exterior.
      const nested = x>l && u<r && z>n && v<f ? [a,b] as const : l>x && r<u && n>z && f<v ? [b,a] as const : null;
      if (nested && nested[1].ring.every(p => pointInRing(p,nested[0].ring))) {
        const [outer,inner] = nested;
        (outer.holes ??= []).push(inner.ring);
        return [contact({ ...outer, ring:[...inner.ring].reverse() },inner)];
      }
      return [contact(a,b)];
    });
  })
    .filter(c => c.cost < 1.65 && pointInRing([c.door[2],c.door[3]],plot)).sort((a,b) => a.cost-b.cost);
  while (linked.size < rooms.length) {
    const next = joins.find(({door:[a,b]}) => linked.has(a) !== linked.has(b));
    if (next) {
      linked.add(next.door[0]).add(next.door[1]);
      doors.push(next.door);
    } else {
      // Detached groups (notably independent tabernae) need their own street door, preferring rooms on an open street edge.
      const unlinked = rooms.filter(r => !linked.has(r.id));
      const openUnlinked = streetEdge ? unlinked.filter(r => hasOpenFrontage(plot, r, streetEdge)) : [];
      const cand = openUnlinked.length ? openUnlinked : unlinked;
      const independent = cand.map(entry).sort((a, b) =>
        nearestOnRing([a[2], a[3]], plot).distance - nearestOnRing([b[2], b[3]], plot).distance)[0]!;
      linked.add(independent[1]);
      doors.push(independent);
    }
  }
  return doors;
}

export function romanHousePlan(input: HouseProgram): HousePlan {
  const plot = orientRing(input.plot,true);
  const surveyed = (input.rooms ?? []).flatMap(r => fit(r,plot));
  const rooms = surveyed.length ? surveyed : generated({ ...input, plot });
  return { id: input.id, plot, rooms, doors: input.doors ?? inferDoors(plot, rooms, input.streetEdge), source: surveyed.length ? "survey" : "generated" };
}

export function courtOpening(room: HouseRoom): Rect | undefined {
  const [l,r,n,f] = boxOf(room.ring), garden = room.use === "peristyle";
  const [x,z] = insidePoint(room.ring);
  const w = Math.min(garden ? 3 : 1.2,(r-l)*.28), d = Math.min(garden ? 3 : 1.6,(f-n)*.28);
  for (const s of [1,.75,.5]) {
    const bounds: Rect = [x-w*s,x+w*s,z-d*s,z+d*s];
    if (w*s > .48 && d*s > .48 && rectangle(bounds).every(p => pointInRing(p,room.ring))) return bounds;
  }
  return undefined;
}
