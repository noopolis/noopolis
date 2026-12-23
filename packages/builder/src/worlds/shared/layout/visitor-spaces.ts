import type { Society } from "@noopolis/model";
import { nativeWorld } from "@noopolis/model";
import { finishSteps, type WorkSteps } from "../../core/index.ts";
import { citySurfaceIndexInSteps } from "./city-surfaces.ts";
import type { SurfaceFace, SurfaceIndex } from "./city-surfaces.ts";
import { pedestrianDiameter, seatExitLanes } from "./indoor-walk.ts";
import type { GuestPlace, SeatedFloor, WalkPassage } from "./indoor-walk.ts";
import { CHAIR_OUT, TABLE_RADIUS } from "./plan-furnish-cafe.ts";
import type { StreetEdge } from "./street-paths-graph.ts";
import type { Point3 } from "./street-turns.ts";
import { moveAgents, walkRules } from "./street-walk-routes.ts";
import { publicWaitingBays } from "./street-waiting-space.ts";
import type { WaitingCity } from "./street-waiting-space.ts";

// A room, floor or park that guests can be given a place in. Spots are handed out by identity.
export interface VisitorArea<S extends object> {
  // Areas of one scope share their spots: every room of a floor, say.
  scope?: object | undefined;
  points(): S[];
  // Free places elsewhere in the scope, in order and lazily: a full room looks no further than its first free spot.
  extra?(): Iterable<S>;
  // The heavy part of points() in steps, run before the first frame so booking guests stays short.
  ready?(): WorkSteps<void>;
  // Whether ready() has run, so points() is cheap.
  isReady?(): boolean;
  outside?(id: string): S | undefined;
  // Whether two people on these spots would touch: the second one stays free.
  touch?(a: S, b: S): boolean;
}
// A standing place in a furnished room and the walk from the door to it; at a venue's guest place, the way the guest
// faces and whether they sit there, and at a table the walk to where one who serves it stands.
export interface RoomSpot { at: Point3; guestPath: Point3[]; heading?: number; sits?: true; servePath?: Point3[] }
// A standing place off the public footway.
export interface OutsideSpot { at: Point3; parkPath: StreetEdge[]; outside: true }
// A city with stops, parks and footways to stand beside.
export interface VisitorCity extends WaitingCity {
  streetPaths: WaitingCity["streetPaths"] & { stops?: Readonly<Record<string, readonly { walk: Point3 }[]>> | undefined };
}
// A guest of a floor: how far along the room's open lanes it can go.
interface GridNode { x: number; z: number; at: Point3; depth: number; branches: number; prev?: GridNode }

// The move actions of a world file, read as the street walk routes expect them.

function plannedVisits(project: Society, visit: (place: string, person: string) => void): void {
  const places = [...project.teams, ...(project.outdoorPlaces || [])];
  const names = new Map(places.flatMap((place): [string, string][] =>
    [[place.id.toLowerCase(), place.id], [place.name.toLowerCase(), place.id]]));
  const world = nativeWorld(project);
  const add = (id: string, place: unknown): void => {
    if (typeof place !== "string") return;
    const alias = project.liveSession?.anchors?.[place];
    const key = alias || names.get(place.toLowerCase()) || world?.places?.[place]?.label || place;
    visit(names.get(key.toLowerCase()) || key, id);
  };
  for (const person of project.people) {
    for (const trip of person.trips || []) {
      add(person.id, trip.from);
      add(person.id, trip.to);
    }
  }
  if (!world) return;
  for (const [id, place] of Object.entries(world.presence || {})) add(id, place);
  for (const [key, actors] of moveAgents(walkRules(world))) {
    const route = world.routes?.[key];
    for (const id of actors) { add(id, route?.from); add(id, route?.to); }
  }
}

function firstFree<S>(spots: Iterable<S>, free: (spot: S) => boolean): S | undefined {
  for (const spot of spots) if (free(spot)) return spot;
  return undefined;
}

export type VisitorReservations<S extends object> = ((area: VisitorArea<S>, id: string) => S | undefined) & {
  // Readies every area a planned guest will be given, a step at a time.
  ready(): WorkSteps<void>;
};

// Reserve planned guests by identity so compiling and seeking do not depend
// on who asked for the room first. The same group of slots serves all aliases.
export function visitorReservations<S extends object>(project: Society,
  describe: (place: string, person: string) => VisitorArea<S> | undefined): VisitorReservations<S> {
  let intended: Map<VisitorArea<S>, Set<string>> | undefined;
  const booked = new WeakMap<VisitorArea<S>, Map<string, S>>(), occupied = new WeakMap<object, Set<S>>();
  function book(area: VisitorArea<S>, id: string, overflow: boolean): S | undefined {
    let people = booked.get(area);
    if (!people) booked.set(area, people = new Map());
    let taken = occupied.get(area.scope || area);
    if (!taken) occupied.set(area.scope || area, taken = new Set());
    const claimed = taken, free = (spot: S): boolean => !claimed.has(spot) && !(area.touch && [...claimed].some((other) => area.touch!(spot, other)));
    if (!people.has(id)) {
      const point = area.points().find(free) ||
        (overflow ? firstFree(area.extra?.() ?? [], free) || area.outside?.(id) : undefined);
      if (point) { people.set(id, point); taken.add(point); }
    }
    return people.get(id);
  }
  function planned(): Map<VisitorArea<S>, Set<string>> {
    if (intended) return intended;
    const found = new Map<VisitorArea<S>, Set<string>>();
    intended = found;
    plannedVisits(project, (key, person) => {
      const space = describe(key, person);
      if (!space) return;
      let guests = found.get(space);
      if (!guests) found.set(space, guests = new Set());
      guests.add(person);
    });
    return found;
  }
  const reserve = (area: VisitorArea<S>, id: string): S | undefined => {
    const scope = area.scope || area;
    if (!occupied.has(scope)) {
      occupied.set(scope, new Set());
      const visits: [VisitorArea<S>, string][] = [];
      for (const [space, guests] of planned()) if ((space.scope || space) === scope) {
        booked.set(space, new Map());
        for (const guest of [...guests].sort()) visits.push([space, guest]);
      }
      // Fill each requested room first, then use free places on its floor.
      for (const [space, guest] of visits) book(space, guest, false);
      for (const [space, guest] of visits) book(space, guest, true);
    }
    if (!booked.has(area)) booked.set(area, new Map());
    return book(area, id, true);
  };
  return Object.assign(reserve, { *ready(): WorkSteps<void> {
    for (const area of planned().keys()) if (area.ready) { yield* area.ready(); yield; }
  } });
}

// A full park or floor can use standing room off the public footway. Share
// those claims across venues and leave the signed transit frontages clear.
export function outsideVisitorSpaces(city: VisitorCity): (door: Point3, entrance?: Point3) => OutsideSpot | undefined {
  const assigned: Point3[] = [], sources = new WeakMap<Point3, Generator<OutsideSpot, void, undefined>>(),
    scale = city.residentScale ?? 1;
  const close = (p: Point3, q: Point3, radius: number): boolean => Math.hypot(p[0] - q[0], p[2] - q[2]) < radius * scale;
  const stops = Object.values(city.streetPaths.stops || {}).flat();
  const parks = [...(city.buildings?.values() || [])].filter(place => place.stay);
  function* outside(door: Point3, entrance: Point3): Generator<OutsideSpot, void, undefined> {
    const walk = city.streetPaths.walk, node = walk.nodeAt(entrance);
    if (!node) return;
    const near = [...node.out.values()].find(e => e.surface === "entrance")?.to || entrance;
    const approach = walk.paths(door).to(near);
    if (!approach) return;
    for (const path of publicWaitingBays(city, near)) {
      const at = path.at(-1);
      if (!at) continue;
      if (stops.some(s => close(at, s.walk, 9.4)) || assigned.some(p => close(at, p, .82)) || parks.some(b => b.shell &&
        Math.abs(b.x - at[0]) < b.shell.width / 2 + .5 * scale && Math.abs(b.z - at[2]) < b.shell.depth / 2 + .5 * scale)) continue;
      const points = [...approach.map(e => e.from), ...path], parkPath: StreetEdge[] = [];
      for (let i = 1; i < points.length; i++) {
        const from = points[i - 1], to = points[i];
        if (!from || !to) continue;
        const length = Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]);
        if (length < .0001) continue;
        const target = walk.nodeAt(to);
        const edge = target && walk.nodeAt(from)?.out.get(target);
        parkPath.push(edge || { from, to, length, surface: "footpath" });
      }
      assigned.push(at);
      yield { at, parkPath, outside: true };
    }
  }
  return (door, entrance = door) => {
    let source = sources.get(door);
    if (!source) sources.set(door, source = outside(door, entrance));
    return source.next().value || undefined;
  };
}

// Trace clear lanes through the same furniture the cutaway draws. A standing
// place is a leaf: another visitor can always pass between it and the door.
// A council stands in a ring around its table: seed the first five spots at
// regular pentagon angles from the back of the table toward the door so earlier
// visitors never block deeper lanes and any 2..5 members stay over 60 deg apart.
const councilArc = [0, -2, 2, -4, 4];
// How far from the middle of a guest's lane the furniture stays where the room allows, in metres: a runner carrying a
// tray walks it without brushing a chair (an aisle of 84 cm).
const TRAY_REACH = .42;
// The top of the floor a landmark lays over its slab (a nave's flags, the Sphere's terrazzo), in world units: it is
// walked on, not stood in the way of, at any interior scale.
const RAISED_FLOOR = .136;

// Where one who serves a seated guest stands: the tray lane's node at the open side of the table before the guest
// (clear of its top, within a lane step), the one nearest the door, so a runner comes and goes by the room's side.
function servingNode(wide: readonly GridNode[], guest: GuestPlace, sy: number): GridNode | undefined {
  const h = guest.heading, mx = guest.at[0] + Math.cos(h) * CHAIR_OUT * sy, mz = guest.at[2] + Math.sin(h) * CHAIR_OUT * sy;
  const reach = (TABLE_RADIUS + TRAY_REACH + .3) * sy, gap = (node: GridNode): number => Math.hypot(node.at[0] - mx, node.at[2] - mz);
  let best: GridNode | undefined;
  for (const node of wide) {
    if (gap(node) > reach) continue;
    if (!best || node.depth < best.depth || (node.depth === best.depth && gap(node) < gap(best))) best = node;
  }
  return best;
}

function pickTableNext(pool: GridNode[], placed: readonly RoomSpot[], [gx, gz, r]: [number, number, number],
  sy: number, entry: Point3): GridNode | undefined {
  const angle = (at: Point3): number => Math.atan2(at[2] - gz, at[0] - gx);
  const apart = (a: number, b: number): number => Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b)));
  const ringGap = (at: Point3): number => Math.abs(Math.hypot(at[0] - gx, at[2] - gz) - r * sy);
  const offset = councilArc[placed.length];
  const target = offset !== undefined ? angle(entry) + Math.PI + offset * (Math.PI / 5) : undefined;
  let best = -1, bestClear = -1, bestScore = -Infinity, bestGap = Infinity;
  for (let i = 0; i < pool.length; i++) {
    const node = pool[i]!;
    const minApart = placed.length ? Math.min(...placed.map(s => apart(angle(node.at), angle(s.at)))) : Math.PI;
    const clear = target !== undefined ? Math.min(minApart, Math.PI / 3 + .05) : minApart;
    const score = target !== undefined ? -apart(angle(node.at), target) : minApart;
    const radial = ringGap(node.at);
    if (clear > bestClear + 1e-4 || (Math.abs(clear - bestClear) <= 1e-4 &&
      (score > bestScore + 1e-4 || (Math.abs(score - bestScore) <= 1e-4 && radial < bestGap)))) {
      best = i; bestClear = clear; bestScore = score; bestGap = radial;
    }
  }
  return best < 0 ? undefined : pool.splice(best, 1)[0];
}

// The floor's geometry comes in steps: a big floor's furniture is too much for one frame.
export function floorVisitorSpaces(floor: SeatedFloor, geometry: () => WorkSteps<readonly SurfaceFace[]>):
  (passage: WalkPassage) => VisitorArea<RoomSpot> {
  const { base, sy, passages, seats } = floor;
  const rooms = new Map<WalkPassage, VisitorArea<RoomSpot>>();
  let prepared: { surface: SurfaceIndex; exits: [Point3, Point3][] } | undefined;
  function* surfaceSteps(): WorkSteps<{ surface: SurfaceIndex; exits: [Point3, Point3][] }> {
    if (prepared) return prepared;
    const limits = passages.map(p => p.bounds);
    const bounds = [Math.min(...limits.map(b => b[0])), Math.max(...limits.map(b => b[1])),
      Math.min(...limits.map(b => b[2])), Math.max(...limits.map(b => b[3]))];
    const faces = yield* geometry();
    yield;
    const surface = yield* citySurfaceIndexInSteps(bounds, faces);
    return prepared ??= { surface, exits: seatExitLanes(floor) };
  }
  function prepare(passage: WalkPassage): RoomSpot[] {
    const { surface, exits } = finishSteps(surfaceSteps());
    const [left, right, back, front] = passage.bounds, [doorX, , doorZ] = passage.door;
    const unit = (passage.guests?.[0]?.unit ?? 1) * sy;
    const side = Math.sign((front + back) / 2 - doorZ), step = .39 * unit, radius = .23 * unit, kerb = Math.max(.23 * sy, RAISED_FLOOR + .01);
    const entry: Point3 = [doorX, base, doorZ + side * (radius + .12 * unit)];
    const seatR2 = (.7 * sy) ** 2;
    const gap2 = (ax: number, az: number, bx: number, bz: number): number => {
      const dx = ax - bx, dz = az - bz;
      return dx * dx + dz * dz;
    };
    // A spot a body of `reach` (from its middle) stands on clear of the walls, the staff and the furniture.
    function clear(at: Point3, reach: number): boolean {
      const [x, , z] = at;
      if (x < left + reach || x > right - reach || z < back + reach || z > front - reach) return false;
      for (let i = 0; i < seats.length; i++) {
        const s = seats[i]!.at;
        if (gap2(s[0], s[2], x, z) < seatR2) return false;
      }
      // Anything up to a storey high stands in the way: ovens, wardrobes and shelving as much as tables.
      const offsets = reach > radius ? [-reach, -reach / 2, 0, reach / 2, reach] : [-reach, 0, reach];
      for (const dx of offsets) for (const dz of offsets) {
        const y = surface.sample(x + dx, z + dz, false, base + 2.2 * sy);
        if (y < base - .08 * sy || y > base + kerb) return false;
      }
      return true;
    }
    const cellKey = (x: number, z: number): number => ((x + 0x4000) * 0x8000) + (z + 0x4000);
    // The lanes from the door a body of `reach` walks, as a tree of grid nodes in the order they are reached.
    const lanes = (reach: number): GridNode[] => {
      const root: GridNode = { x: 0, z: 0, at: entry, depth: 0, branches: 0 };
      const found: GridNode[] = [root], seen = new Set<number>([cellKey(0, 0)]);
      const moves: [number, number][] = [[0, 1], [-1, 0], [1, 0], [0, -1]];
      for (const node of found) {
        for (const [dx, dz] of moves) {
          const x = node.x + dx, z = node.z + dz, key = cellKey(x, z);
          if (z < 0 || seen.has(key)) continue;
          const at: Point3 = [doorX + x * step, base, entry[2] + side * z * step];
          if (!clear(at, reach)) { seen.add(key); continue; }
          const half: Point3 = [(node.at[0] + at[0]) / 2, base, (node.at[2] + at[2]) / 2];
          if (!clear(half, reach)) continue;
          seen.add(key);
          node.branches++;
          found.push({ x, z, at, depth: node.depth + 1, branches: 0, prev: node });
        }
      }
      return found;
    };
    const queue = lanes(radius);
    // The walk from the door to a node, along the lanes, its straight runs merged.
    const lane = (node: GridNode): Point3[] => {
      const path: Point3[] = [];
      for (let n: GridNode | undefined = node; n; n = n.prev) path.push(n.at);
      const waypoints: Point3[] = [passage.door];
      for (const p of path.reverse()) {
        const a = waypoints.at(-2), b = waypoints.at(-1);
        if (a && b && ((a[0] === b[0] && b[0] === p[0]) || (a[2] === b[2] && b[2] === p[2]))) waypoints.pop();
        waypoints.push(p);
      }
      return waypoints;
    };
    // A venue lays out where its guests go: each is reached from the lane node nearest it, along a lane as wide as
    // one who serves with a tray needs where the room leaves one, else along the narrow lane a guest squeezes down.
    let wide: GridNode[] | undefined;
    if (passage.guests?.length) return passage.guests.flatMap((guest): RoomSpot[] => {
      let best: GridNode | undefined;
      for (const nodes of [wide ??= lanes(TRAY_REACH * unit), queue]) {
        let gap = (1.1 * sy) ** 2;
        for (const node of nodes) {
          const d = gap2(node.at[0], node.at[2], guest.at[0], guest.at[2]);
          if (d < gap) { gap = d; best = node; }
        }
        if (best) break;
      }
      if (!best) return [];
      const serve = guest.seated ? servingNode(wide, guest, unit) : undefined;
      return [{ at: guest.at, guestPath: [...lane(best), [guest.at[0], base, guest.at[2]]], heading: guest.heading,
        ...(guest.seated && { sits: true as const }), ...(serve && { servePath: lane(serve) }) }];
    });
    const spots: RoomSpot[] = [];
    const clearance = .8 * sy, clearance2 = clearance * clearance, invClear = 1 / clearance;
    const laneGrid = new Map<number, Point3[]>(), spotGrid = new Map<number, Point3[]>();
    const addToGrid = (grid: Map<number, Point3[]>, p: Point3): void => {
      const k = cellKey(Math.floor(p[0] * invClear), Math.floor(p[2] * invClear));
      const bucket = grid.get(k);
      if (bucket) bucket.push(p); else grid.set(k, [p]);
    };
    const nearGrid = (grid: Map<number, Point3[]>, p: Point3): boolean => {
      const cx = Math.floor(p[0] * invClear), cz = Math.floor(p[2] * invClear);
      for (let gx = cx - 1; gx <= cx + 1; gx++) {
        for (let gz = cz - 1; gz <= cz + 1; gz++) {
          const bucket = grid.get(cellKey(gx, gz));
          if (!bucket) continue;
          for (let i = 0; i < bucket.length; i++) {
            const q = bucket[i]!;
            if (gap2(p[0], p[2], q[0], q[2]) < clearance2) return true;
          }
        }
      }
      return false;
    };
    const place = (node: GridNode): void => {
      if (gap2(node.at[0], node.at[2], entry[0], entry[2]) < clearance2 || nearGrid(laneGrid, node.at) ||
          nearGrid(spotGrid, node.at)) return;
      for (let i = 0; i < exits.length; i++) {
        const [a, b] = exits[i]!;
        const dx = b[0] - a[0], dz = b[2] - a[2];
        const t = Math.max(0, Math.min(1, ((node.at[0] - a[0]) * dx + (node.at[2] - a[2]) * dz) / (dx * dx + dz * dz || 1)));
        if (gap2(node.at[0], node.at[2], a[0] + t * dx, a[2] + t * dz) < clearance2) return;
      }
      for (let n: GridNode | undefined = node; n; n = n.prev) if (nearGrid(spotGrid, n.at)) return;
      for (let n = node.prev; n; n = n.prev) addToGrid(laneGrid, n.at);
      addToGrid(spotGrid, node.at);
      spots.push({ at: node.at, guestPath: lane(node) });
    };
    if (passage.gather) {
      const [gx, gz, r] = passage.gather;
      const ringGap = (n: GridNode): number => Math.abs(Math.hypot(n.at[0] - gx, n.at[2] - gz) - r * sy);
      const ring = queue.filter((n) => ringGap(n) < step * 2.3);
      const rest = queue.filter((n) => ringGap(n) >= step * 2.3).sort((a, b) => ringGap(a) - ringGap(b) || a.branches - b.branches);
      for (let next = pickTableNext(ring, spots, passage.gather, sy, entry); next;
        next = pickTableNext(ring, spots, passage.gather, sy, entry)) place(next);
      for (const node of rest) place(node);
    } else {
      queue.sort((a, b) => a.branches - b.branches || b.depth - a.depth);
      for (const node of queue) place(node);
    }
    return spots;
  }
  const laid = new Map<WalkPassage, RoomSpot[]>();
  const spotsOf = (passage: WalkPassage): RoomSpot[] => {
    let spots = laid.get(passage);
    if (!spots) laid.set(passage, spots = prepare(passage));
    return spots;
  };
  // A guest takes a free seat on the floor (a cafe's tables beyond its counter) before standing at a counter or a bar.
  const seatsFirst = (passage: WalkPassage): RoomSpot[] => {
    const own = spotsOf(passage);
    if (!passage.guests?.length) return own;
    const elsewhere = passages.filter((other) => other !== passage && !other.staffOnly && other.guests?.some((guest) => guest.seated));
    return [...own.filter((spot) => spot.sits), ...elsewhere.flatMap((other) => spotsOf(other).filter((spot) => spot.sits)),
      ...own.filter((spot) => !spot.sits)];
  };
  function room(passage: WalkPassage): VisitorArea<RoomSpot> {
    let area = rooms.get(passage);
    if (!area) {
      let points: RoomSpot[] | undefined;
      area = { scope: floor, points: () => points ??= seatsFirst(passage),
        // A full room offers the floor's other rooms, never a back room only staff use.
        *extra() { for (const other of passages) if (other !== passage && !other.staffOnly) yield* spotsOf(other); },
        touch: ({ at: a }, { at: b }) => Math.hypot(a[0] - b[0], a[2] - b[2]) < pedestrianDiameter * sy,
        *ready() { yield* surfaceSteps(); }, isReady: () => prepared !== undefined };
      rooms.set(passage, area);
    }
    return area;
  }
  return room;
}
