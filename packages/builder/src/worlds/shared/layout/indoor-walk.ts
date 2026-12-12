import type { Point3, Pose4 } from "../../core/index.ts";
import { projectHomePlace, type HomePlace } from "./home-place.ts";
import { headingToWorld, toPlan, toWorld } from "./place-frame.ts";
import type { PlaceFrame } from "./place-frame.ts";
import { liftStep, type WalkLift } from "./vertical-links.ts";
import { stepped, type StairStep } from "./stair-steps.ts";

// Clearance between two adult robot bodies, scaled with the drawn world.
export const pedestrianDiameter = .65;

// Left, right, back and front edges on the ground plane.
export type Bounds4 = [number, number, number, number];
export type { Pose4 };

// A door out of a room, the room's floor area, the spot where guests gather (x, z and a depth), and how far in from
// the door the clear strip runs that a seat's aisle meets (by default 15% of the room's depth).
// Where one guest stands or sits in a room (venue-kit.ts lays them out), and the way they face. A seated guest's `at`
// is the body's foot point on the seat, so the body sits on it.
export interface GuestPlace { unit?: number; at: Point3; heading: number; seated?: true | undefined }
// A room's guest places, in the same metres, come first when guests are shown in.
// `room` is the room's index in its floor's plan: a floor may list its passages in another order (the street door's
// room last), so a plan room is found by it (`passageOf`), never by its place in the list.
export interface LocalPassage {
  door: Point3; bounds: Bounds4; gather?: [number, number, number] | undefined; apron?: number | undefined;
  homePlaces?: readonly HomePlace[] | undefined; guests?: readonly GuestPlace[] | undefined; room?: number | undefined; staffOnly?: boolean | undefined;
}
// `path`: a stairwell's climb from `foot` to the floor above (stairwell.ts), y from this floor's walk level.
export interface LocalStairs { at: Point3; foot: Point3; top: Point3; path?: readonly StairStep[] | undefined }
export interface LocalFloor {
  hallZ: number;
  aisle?: Bounds4 | undefined;
  passages: LocalPassage[];
  stairs?: LocalStairs | undefined;
  lifts?: WalkLift[] | undefined;
}
export interface WalkPassage { door: Point3; bounds: Bounds4; gather?: [number, number, number]; apron?: number; homePlaces?: readonly HomePlace[] | undefined; guests?: readonly GuestPlace[]; room?: number; staffOnly?: boolean }

/** The passage of the plan's room `room` on a floor: by the room index it carries, else (a floor in plan order) by
 * its place in the list. */
export function passageOf<P extends { room?: number | undefined }>(floor: { passages: readonly P[] }, room: number): P | undefined {
  return floor.passages.some((passage) => passage.room !== undefined) ? floor.passages.find((passage) => passage.room === room)
    : floor.passages[room];
}
export interface StairAisle { left: number; right: number; z: number }
export interface WalkFloor {
  index: number;
  base: number;
  sy: number;
  stairAisle: StairAisle | undefined;
  hallZ: number;
  aisle: Bounds4 | undefined;
  passages: WalkPassage[];
  stairs: LocalStairs | undefined;
  lifts?: WalkLift[] | undefined;
  // A floor laid out in its building's plan frame rather than in the world.
  frame?: PlaceFrame | undefined;
}
export interface SeatSpot { at: Point3; aisleX?: number | undefined }
export interface SeatedFloor extends WalkFloor { seats: SeatSpot[] }

export interface WalkPoint {
  at: Point3;
  approach?: Point3 | undefined;
  inside?: { id?: string | undefined; floor?: number | undefined } | null | undefined;
  aisleX?: number | undefined;
  guestPath?: Point3[] | undefined;
}
// `riser`: on a flight, the height of its risers, so a walk between two such nodes goes up tread by tread.
export interface WalkNode { at: Point3; floor: number; scale: number; surface: string; facadeOpening?: Point3; opening?: Point3; riser?: number }
export interface WalkLeg {
  a: WalkNode;
  b: WalkNode;
  span: number;
  heading: number;
  start: number;
  rideSeconds?: number | undefined;
  capacity?: number | undefined;
  liftId?: string | undefined;
  liftStops?: readonly { floor: number; at: Point3; rideSeconds: number }[] | undefined;
}
export interface WalkPose {
  at: Point3;
  mode: "walk";
  heading: number;
  stride: number;
  scale: number;
  surface?: string | undefined;
  inside: { id: string; floor: number };
}
export interface IndoorRoute {
  (progress: number, streetScale?: number): WalkPose;
  legs: WalkLeg[];
  observed(at: Pose4, streetScale?: number, insideTrip?: boolean): WalkPose | undefined;
}
export type IndoorRouter = (from?: WalkPoint, to?: WalkPoint) => IndoorRoute;

const distance = (a: Point3, b: Point3) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const lerp = (a: Point3, b: Point3, t: number): Point3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// A cutaway and a standalone floor use the same walkable openings and stair footprint.
export function projectWalkFloor(local: LocalFloor, index: number, base: number, sy: number, project: (p: Point3) => Point3): WalkFloor {
  const bounds = ([l, r, n, f]: Bounds4): Bounds4 => {
    const [left, , back] = project([l, 0, n]), [right, , front] = project([r, 0, f]);
    return [left, right, back, front];
  };
  let stairAisle: StairAisle | undefined;
  if (local.stairs && local.passages.length && Math.abs(local.stairs.top[0] - local.stairs.foot[0]) > 1e-4) {
    const { foot, top } = local.stairs, unit = Math.abs(top[0] - foot[0]) / 1.96;
    const hall = Math.min(...local.passages.map(({ door }) => Math.abs(door[2] - local.hallZ)));
    const outer = .57 * unit;
    if (hall - outer >= pedestrianDiameter * unit) {
      const z = local.hallZ + (outer + hall) / 2;
      const left = project([foot[0] - .58 * unit, 0, z]), right = project([top[0] + .58 * unit, 0, z]);
      stairAisle = { left: left[0], right: right[0], z: left[2] };
    }
  }
  return {
    index, base, sy, stairAisle, hallZ: project([0, 0, local.hallZ])[2],
    aisle: local.aisle && bounds(local.aisle),
    passages: local.passages.map(({ door, bounds: localBounds, gather, apron, guests, homePlaces, room, staffOnly }): WalkPassage => {
      const [x, , z] = project(door), center = gather && project([gather[0], 0, gather[1]]);
      return { door: [x, base, z], bounds: bounds(localBounds), ...(gather && center && { gather: [center[0], center[2], gather[2]] as [number, number, number] }),
        ...(homePlaces?.length && { homePlaces: homePlaces.map(p => projectHomePlace(p, project)) }),
        ...(apron !== undefined && { apron }), ...(guests && { guests: guests.map((guest) => ({ ...guest, at: project(guest.at) })) }),
        ...(room !== undefined && { room }), ...(staffOnly && { staffOnly }) };
    }),
    stairs: local.stairs && { ...local.stairs, at: project(local.stairs.at),
      foot: project(local.stairs.foot), top: project(local.stairs.top),
      ...(local.stairs.path && { path: local.stairs.path.map((step) => ({ ...step, at: project(step.at) })) }) },
    ...(local.lifts?.length && { lifts: local.lifts.map((lift) => ({ ...lift, at: project(lift.at) })) }),
  };
}

function toHall(point: WalkPoint, floor: WalkFloor, outside: boolean): { nodes: WalkNode[]; room: WalkPassage | undefined; roomNodes: number } {
  const { at: origin, approach: at = origin, aisleX } = point, [x, , z] = at;
  const side = Math.sign(z - floor.hallZ);
  const room = floor.passages.find(({ door, bounds: [l, r, n, f] }) => x >= l - .00001 && x <= r + .00001 &&
    (outside ? side * (door[2] - floor.hallZ) > 0 : z >= n && z <= f));
  const nodes: WalkNode[] = [];
  const add = (at: Point3, surface: string, scale = floor.sy) => nodes.push({ at, floor: floor.index, scale, surface });
  add(origin, outside ? "threshold" : "room", outside ? Infinity : floor.sy);
  if (at !== origin) add(at, "aisle");
  let roomNodes = nodes.length;
  if (room) {
    const [l, r, n, f] = room.bounds;
    if (outside) {
      // A facade door can straddle the end of a party wall. Enter through the clear side of that door.
      const clearance = Math.min(.22, (r - l) * .1, (f - n) * .1);
      const entryX = clamp(x, l + clearance, r - clearance);
      add([entryX, floor.base, side > 0 ? f - clearance : n + clearance], "threshold");
      if (Math.abs(entryX - x) > .00001) nodes.at(-1)!.facadeOpening = at;
      // A street door can open into a furnished room. Walk in along its wall to the
      // strip in front of the room door instead of crossing the desks diagonally.
      const strip = room.door[2] + side * Math.min((f - n) * .15, Math.abs(z - room.door[2]));
      if (Math.abs(entryX - room.door[0]) > .00001) add([entryX, floor.base, strip], "aisle");
    } else if (point.guestPath) {
      for (const waypoint of point.guestPath.slice(1, -1).reverse()) add(waypoint, "aisle");
    } else if (aisleX !== undefined && Number.isFinite(aisleX)) {
      // Leave the chair sideways, then follow its furniture aisle to the room opening.
      add([aisleX, floor.base, z], "aisle");
    }
    const apron = room.door[2] + side * Math.min(room.apron ?? (f - n) * .15, Math.abs(z - room.door[2]));
    if (!outside && aisleX !== undefined && Number.isFinite(aisleX))
      add([aisleX, floor.base, apron], "aisle");
    // A seat reaches the street door of its own room along its aisle and the strip in front.
    roomNodes = nodes.length;
    if (!point.guestPath) add([room.door[0], floor.base, apron], "doorway");
    add(room.door, "doorway");
    nodes.at(-1)!.opening = room.door;
  }
  const lane = floor.aisle ? floor.aisle[side < 0 ? 2 : 3] : floor.hallZ;
  add([room?.door[0] ?? x, floor.base, lane], "hall");
  return { nodes, room, roomNodes };
}

// A guest can stand beside a chair, provided the resident can still leave it.
export function seatExitLanes(floor: SeatedFloor): [Point3, Point3][] {
  return floor.seats.flatMap((seat): [Point3, Point3][] => {
    const at: Point3 = [seat.at[0], floor.base, seat.at[2]];
    const { nodes } = toHall({ at, aisleX: seat.aisleX }, floor, false);
    return nodes.slice(1).map((node, i): [Point3, Point3] => [nodes[i]!.at, node.at]);
  });
}

// Join two points along the shorter side of the clear aisle around a furnished hall.
function aroundHall(from: Point3, to: Point3, [left, right, back, front]: Bounds4): Point3[] {
  const w = right - left, d = front - back, perimeter = 2 * (w + d), y = from[1];
  const corners: Point3[] = [[left, y, back], [right, y, back], [right, y, front], [left, y, front]];
  const lengths = [0, w, w + d, 2 * w + d];
  function closest(p: Point3): { at: Point3; along: number } {
    const x = clamp(p[0], left, right), z = clamp(p[2], back, front);
    const projections: Point3[] = [[x, y, back], [right, y, z], [x, y, front], [left, y, z]];
    const steps = [x - left, z - back, right - x, front - z];
    const i = projections.reduce((best, q, i) => distance(q, p) < distance(projections[best]!, p) ? i : best, 0);
    return { at: projections[i]!, along: lengths[i]! + steps[i]! };
  }
  const a = closest(from), b = closest(to);
  const forward = (b.along - a.along + perimeter) % perimeter;
  const sign = forward <= perimeter / 2 ? 1 : -1, span = Math.min(forward, perimeter - forward);
  const turns = corners.map((at, i) => ({ at, offset: (sign * (lengths[i]! - a.along) + perimeter) % perimeter }))
    .filter(c => c.offset > .00001 && c.offset < span - .00001).sort((l, r) => l.offset - r.offset);
  return [a.at, ...turns.map(c => c.at), b.at];
}

// Use the clear side of a stair when a hallway or another flight approaches
// a landing from behind the treads. The return trip takes the same aisle.
function aroundStairs(from: WalkNode, to: WalkNode, floor: WalkFloor): WalkNode[] {
  const aisle = floor.stairAisle;
  if (!aisle) return [];
  const mouth = [from, to].find(n => n.surface === "stairs") || [from, to].find(n => n.surface === "landing");
  if (!mouth) return [];
  const entering = mouth === to, other = entering ? from : to;
  const foot = mouth.surface === "stairs";
  if (foot ? other.at[0] <= mouth.at[0] : other.at[0] >= mouth.at[0]) return [];
  const x = foot ? Math.min(aisle.right, other.at[0]) : Math.max(aisle.left, other.at[0]);
  const point = (x: number, z: number, surface: string): WalkNode => ({ at: [x, floor.base, z], floor: floor.index, scale: floor.sy, surface });
  const approach = [point(x, floor.hallZ, "hall"), point(x, aisle.z, "stair-aisle"), point(mouth.at[0], aisle.z, "stair-aisle")];
  return entering ? approach : approach.reverse();
}

// A router over plan floors, seen from the world: points come in turned into the plan, walks go out turned back.
// The points a walk starts and ends on (the street door, a seat) go out exactly as they came in, so walks join the
// street network and each other. Aisles and guest paths are the plan's own, read back unchanged.
function framed(inner: (entrance: Point3) => IndoorRouter, entrance: Point3, frame: PlaceFrame): IndoorRouter {
  const pinned = new WeakMap<Point3, Point3>(), points = new WeakMap<WalkPoint, WalkPoint>(), routes = new WeakMap<IndoorRoute, IndoorRoute>();
  const pin = (at: Point3): Point3 => { const planned = toPlan(frame, at); pinned.set(planned, at); return planned; };
  const router = inner(pin(entrance));
  const inPlan = (point: WalkPoint | undefined): WalkPoint | undefined => {
    if (!point) return point;
    let planned = points.get(point);
    if (!planned) points.set(point, planned = { ...point, at: pin(point.at), approach: point.approach && pin(point.approach) });
    return planned;
  };
  const world = (at: Point3): Point3 => pinned.get(at) ?? toWorld(frame, at);
  const node = (n: WalkNode): WalkNode => ({ ...n, at: world(n.at),
    ...(n.facadeOpening && { facadeOpening: world(n.facadeOpening) }), ...(n.opening && { opening: world(n.opening) }) });
  function inWorld(route: IndoorRoute): IndoorRoute {
    const along = (progress: number, streetScale?: number): WalkPose => {
      const pose = route(progress, streetScale);
      return { ...pose, at: toWorld(frame, pose.at), heading: headingToWorld(frame, pose.heading) };
    };
    along.legs = route.legs.map((leg) => ({
      ...leg,
      a: node(leg.a),
      b: node(leg.b),
      heading: headingToWorld(frame, leg.heading),
      ...(leg.liftStops && { liftStops: leg.liftStops.map((s) => ({ ...s, at: world(s.at) })) }),
    }));
    along.observed = (at: Pose4, streetScale?: number, insideTrip?: boolean): WalkPose | undefined => {
      const [x, y, z] = toPlan(frame, at), pose = route.observed([x, y, z, at[3]], streetScale, insideTrip);
      return pose && { ...pose, at: [at[0], at[1], at[2]], heading: at[3] };
    };
    return along;
  }
  return (from, to) => {
    const route = router(inPlan(from), inPlan(to));
    let seen = routes.get(route);
    if (!seen) routes.set(route, seen = inWorld(route));
    return seen;
  };
}

// One router per building. Every room opening, corridor and stair is read from its drawn floor.
export function indoorWalk(building: { id: string; entrance: Point3 }, readFloor: (index: number) => WalkFloor): IndoorRouter {
  const frame = readFloor(0).frame;
  if (frame) return framed((entrance) => planWalk({ ...building, entrance }, readFloor), building.entrance, frame);
  return planWalk(building, readFloor);
}

function planWalk(building: { id: string; entrance: Point3 }, readFloor: (index: number) => WalkFloor): IndoorRouter {
  const street: WalkPoint = { at: building.entrance }, paths = new WeakMap<WalkPoint, WeakMap<WalkPoint, IndoorRoute>>();
  function plan(start: WalkPoint, end: WalkPoint): IndoorRoute {
    const first = start.inside?.floor || 0, last = end.inside?.floor || 0;
    const depart = toHall(start, readFloor(first), start === street);
    const arrive = toHall(end, readFloor(last), end === street);
    let nodes = [...depart.nodes];
    const liftLegs = new Map<number, {
      rideSeconds: number; capacity: number; liftId: string;
      stops?: readonly { floor: number; at: Point3; rideSeconds: number }[] | undefined;
    }>();
    if (first === last && distance(start.at, end.at) < .00001) nodes = [depart.nodes[0]!];
    else if (first === last && depart.room && depart.room === arrive.room) {
      if (start !== street && end !== street) {
        // Follow each occupant's clear aisle to their nearest shared waypoint.
        // A diagonal between two occupied desk rows can cross a seated member.
        let i = depart.nodes.length - 2, j = arrive.nodes.length - 2;
        while (i > 0 && j > 0 && distance(depart.nodes[i - 1]!.at, arrive.nodes[j - 1]!.at) < .00001) { i--; j--; }
        nodes = [...depart.nodes.slice(0, i + 1), ...arrive.nodes.slice(0, j).reverse()];
      } else nodes = [...depart.nodes.slice(0, depart.roomNodes), ...arrive.nodes.slice(0, arrive.roomNodes).reverse()];
    } else {
      function connect(next: WalkNode): void {
        const prev = nodes.at(-1)!, floor = readFloor(prev.floor);
        const middle = floor.aisle ? aroundHall(prev.at, next.at, floor.aisle)
          .map(at => ({ at, floor: prev.floor, scale: prev.scale, surface: "hall" })) : [];
        const route = [prev, ...middle, next];
        for (let i = 1; i < route.length; i++)
          nodes.push(...aroundStairs(route[i - 1]!, route[i]!, floor), route[i]!);
      }
      const direction = Math.sign(last - first);
      for (let f = first; f !== last; ) {
        const fromFloor = readFloor(f);
        const riding = liftStep(fromFloor.lifts, f, last);
        if (riding) {
          const toFloor = readFloor(riding.toFloor);
          const targetLift = toFloor.lifts?.find((l) => l.id === riding.lift.id) ?? riding.lift;
          const enter: WalkNode = { at: [riding.lift.at[0], fromFloor.base, riding.lift.at[2]], floor: f, scale: fromFloor.sy, surface: "lift" };
          const leave: WalkNode = { at: [targetLift.at[0], toFloor.base, targetLift.at[2]], floor: riding.toFloor, scale: toFloor.sy, surface: "lift" };
          connect(enter);
          const stops = riding.lift.allStops && riding.lift.floors.length > 2
            ? riding.lift.floors.map((sf) => {
              const fl = readFloor(sf);
              const lf = fl.lifts?.find((l) => l.id === riding.lift.id) ?? riding.lift;
              return { floor: sf, at: [lf.at[0], fl.base, lf.at[2]] as Point3, rideSeconds: riding.lift.rideSeconds };
            })
            : undefined;
          liftLegs.set(nodes.length, { rideSeconds: riding.rideSeconds, capacity: riding.lift.capacity, liftId: riding.lift.id, ...(stops && { stops }) });
          nodes.push(leave);
          f = riding.toFloor;
          continue;
        }
        const lower = readFloor(Math.min(f, f + direction));
        const upper = readFloor(lower.index + 1);
        const base = (p: Point3, floor: WalkFloor): Point3 => [p[0], floor.base, p[2]];
        // The displayed treads mark the stair footprint. The actual rise is the distance between decks.
        // A stairwell's flights climb tread by tread; the last of them reaches the floor above.
        const flight = (lower.stairs!.path ?? []).map((step, i, all): WalkNode => ({ at: step.at, riser: step.riser, surface: "flight",
          ...(i === all.length - 1 ? { floor: upper.index, scale: upper.sy } : { floor: lower.index, scale: lower.sy }) }));
        const up: WalkNode[] = [{ at: base(lower.stairs!.foot, lower), floor: lower.index, scale: lower.sy, surface: "stairs" },
          ...flight, { at: base(upper.stairs!.top, upper), floor: upper.index, scale: upper.sy, surface: "landing" }];
        const [enter, ...onward] = first < last ? up : up.reverse();
        connect(enter!);
        nodes.push(...onward);
        f += direction;
      }
      const [entrance, ...room] = arrive.nodes.reverse();
      connect(entrance!);
      nodes.push(...room);
    }
    let length = 0;
    const legs: WalkLeg[] = [];
    for (let i = 1; i < nodes.length; i++) {
      const a = nodes[i - 1]!, b = nodes[i]!, span = distance(a.at, b.at);
      if (span < .00001) continue;
      const heading = Math.atan2(b.at[2] - a.at[2], b.at[0] - a.at[0]);
      const lift = liftLegs.get(i);
      legs.push({
        a, b, span, heading, start: length,
        ...(lift && { rideSeconds: lift.rideSeconds, capacity: lift.capacity, liftId: lift.liftId, ...(lift.stops && { liftStops: lift.stops }) }),
      });
      length += span;
    }
    const along = (progress: number, streetScale = 1): WalkPose => {
      const stride = clamp(progress, 0, 1) * length;
      const leg = legs.find(l => stride < l.start + l.span) || legs.at(-1);
      if (!leg) return { at: start.at, inside: { id: building.id, floor: first },
        scale: Math.min(streetScale, depart.nodes[0]!.scale), stride, heading: 0, mode: "walk" };
      const { a, b, span, heading } = leg;
      const t = clamp((stride - leg.start) / span, 0, 1), near = t < .5 ? a : b;
      const inLift = a.surface === "lift" && b.surface === "lift";
      const fromScale = Math.min(streetScale, a.scale), toScale = Math.min(streetScale, b.scale);
      const at = lerp(a.at, b.at, t), rise = b.at[1] - a.at[1];
      // Up or down a flight the walker stands on each tread in turn and steps over each riser.
      if (a.riser && b.riser && Math.abs(rise) > a.riser / 2) at[1] = a.at[1] + Math.sign(rise) * a.riser * stepped(t * Math.round(Math.abs(rise) / a.riser));
      return { at, mode: "walk", heading, stride,
        scale: fromScale + (toScale - fromScale) * t, surface: near.surface,
        inside: { id: building.id, floor: inLift ? Math.max(a.floor, b.floor) : near.floor } };
    };
    // The compiler and the visualizer share the physical stair and aisle coordinates.
    along.legs = legs;
    along.observed = (at: Pose4, streetScale = 1, insideTrip = false): WalkPose | undefined => {
      let closest: number | undefined, gap = insideTrip ? Infinity : (.62 * streetScale) ** 2;
      for (const leg of legs) {
        const { a, b, span } = leg;
        const dx = b.at[0] - a.at[0], dy = b.at[1] - a.at[1], dz = b.at[2] - a.at[2];
        const x = at[0] - a.at[0], y = at[1] - a.at[1], z = at[2] - a.at[2];
        const t = clamp((x * dx + y * dy + z * dz) / (span * span), 0, 1);
        const d = (x - t * dx) ** 2 + (y - t * dy) ** 2 + (z - t * dz) ** 2;
        if (d <= gap) { closest = (leg.start + span * t) / length; gap = d; }
      }
      if (closest === undefined) return;
      return { ...along(closest, streetScale), at: [at[0], at[1], at[2]], heading: at[3] };
    };
    return along;
  }
  return (from = street, to = street) => {
    let onward = paths.get(from);
    if (!onward) {
      onward = new WeakMap();
      paths.set(from, onward);
    }
    let route = onward.get(to);
    if (!route) {
      route = plan(from, to);
      onward.set(to, route);
    }
    return route;
  };
}
