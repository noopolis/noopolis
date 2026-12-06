import { busFootDistance } from "./street-bus-walk.ts";
import type { BusPlace } from "./street-bus-walk.ts";
import { nativeRoadRange, streetClearancePath } from "./street-clearance-path.ts";
import type { ClearanceRows } from "./street-clearance-path.ts";
import { tripIndoorFractions } from "./vertical-links.ts";
import type { SampledPath, StreetGraph, StreetNode, StreetPaths } from "./street-paths-graph.ts";
import type { RoadLeg } from "./street-turns.ts";

// What a bound route writes back to the world file: the street legs it follows.
export interface Declaration { blocked?: boolean; via?: unknown; reverse_via?: unknown; [key: string]: unknown }
export interface BindRecord { walk?: Declaration | undefined; access?: Declaration | undefined; exit?: Declaration | undefined }
interface Clearance extends BindRecord { body?: string; blocked?: boolean; path?: ClearanceRows; reverse_path?: ClearanceRows }
export interface WorldRide extends BindRecord { line?: string; board?: string; alight?: string; blocked?: boolean; access_ticks?: number; exit_ticks?: number }
export interface WorldRoute extends BindRecord {
  from: string;
  to: string;
  mode?: string;
  direction?: string;
  ride?: WorldRide;
  clearance?: Record<string, Clearance>;
}
export interface MoveAction { action?: string; route?: string; agent?: string; with?: string[] }
export interface WalkWorld {
  rules?: Record<string, { do?: MoveAction[] }>;
  routes?: Record<string, WorldRoute>;
  groups?: Record<string, { members: string[]; leader?: string }>;
  services?: Record<string, { mode: string; stops: { id: string; path: number[][] }[] }>;
}
export interface WalkSession {
  unmapped?: Iterable<string>;
  anchors?: Record<string, string>;
  parking?: Record<string, Record<string, unknown>>;
}
// A resolved street site: where a place sits, and the door of the building it is in.
export interface Location extends BusPlace { siteId?: string; offstage?: boolean; parkPath?: unknown }
type Located = Location & { siteId: string };
export interface TransitStop { id: string; ride: number[] }
export interface TransitTrip { board: TransitStop; alight: TransitStop; access: SampledPath; egress: SampledPath }
export interface StreetRouter {
  (from: string, to: string, mode?: string, options?: { vehicleId?: string; fromParking?: unknown; toParking?: unknown }): SampledPath | null | undefined;
  transitJourney(mode: string | undefined, from: string, to: string, ride: WorldRide): TransitTrip | null | undefined;
}
export interface WalkStreets {
  router: StreetRouter;
  locate(place: string, actor: string | undefined): Location | null | undefined;
  city: { residentScale?: number | undefined; streetPaths: { walk: StreetGraph } };
}
export interface WalkPart { legs: RoadLeg[]; range: [number, number] }
export interface WalkBinding { parts: WalkPart[]; bind: (declaration: Declaration) => void }
type SameCourse = (rows: ClearanceRows, other: ClearanceRows | null) => boolean;
type MovingAction = MoveAction & { route: string; agent: string };
type Stop = Location | false | null | undefined;

const PARTY_ROUTES_SYMBOL = Symbol.for("noopolis.partyRoutes");

export function* moveParties(world: WalkWorld): Generator<MovingAction> {
  const partyRoutes = (world as Record<symbol, unknown>)[PARTY_ROUTES_SYMBOL] as ReadonlyMap<string, readonly string[]> | undefined;
  const byMember = new Map<string, readonly string[]>();
  if (!partyRoutes) {
    for (const group of Object.values(world.groups || {})) {
      for (const member of group.members || []) byMember.set(member, group.members);
    }
  }
  for (const rule of Object.values(world.rules || {})) {
    for (const action of rule.do || []) {
      if (action.action !== "move" || !action.route || !action.agent) continue;
      if (!action.with) {
        const members = partyRoutes ? partyRoutes.get(action.route) : byMember.get(action.agent);
        if (members && members.length > 1) {
          yield { ...action, with: members.filter((id) => id !== action.agent) } as MovingAction;
          continue;
        }
      }
      yield action as MovingAction;
    }
  }
}

export function moveAgents(world: WalkWorld): Map<string, Set<string>> {
  const actors = new Map<string, Set<string>>();
  for (const {route, agent, with: companions} of moveParties(world)) {
    const group = actors.get(route) ?? new Set<string>();
    actors.set(route, group);
    group.add(agent);
    for (const member of companions || []) group.add(member);
  }
  return actors;
}

interface Approach { legs: RoadLeg[]; range: [number, number] }

function privateApproaches(path: SampledPath, from: Location, to: Location, mode: string | undefined, streetScale: number): { access: Approach; exit: Approach } {
  const drive = path.driveRange!;
  const first = path.legs.findIndex(leg => leg.mode !== "walk");
  const last = path.legs.findLastIndex(leg => leg.mode !== "walk");
  const { lead, tail } = tripIndoorFractions(path.length, mode, streetScale, from, to);
  const portion = 1 - lead - tail;
  const departure = lead + portion * drive.start / path.length;
  const arrival = lead + portion * drive.end / path.length;
  return {
    access: { legs: path.legs.slice(0, first), range: [departure ? lead / departure : 0, 1] },
    exit: { legs: path.legs.slice(last + 1), range: [0, arrival < 1 ? 1 - tail / (1 - arrival) : 1] },
  };
}

export function walkingBindings(world: WalkWorld, session: WalkSession, streets: WalkStreets, authored: boolean | undefined, sameCourse: SameCourse | undefined): WalkBinding[] {
  const { router, locate } = streets;
  const streetScale = streets.city.residentScale ?? 1;
  const actors = moveAgents(world), locations = new Map<string, Located | null>(), unmapped = new Set<string>(session.unmapped);
  const bindings: WalkBinding[] = [], parkPaths = new WeakMap<StreetNode, StreetPaths>();
  function endpoint(place: string, actor: string | undefined): Located | null {
    const key = JSON.stringify([place, actor]);
    let found = locations.get(key);
    if (found === undefined) {
      const location = unmapped.has(place) ? null : locate(session.anchors?.[place] || place, actor);
      found = location?.siteId && !location.offstage ? (location as Located) : null;
      locations.set(key, found);
    }
    return found;
  }
  function parkWalk(place: Stop, leaving: boolean): RoadLeg[] | null | undefined {
    if (!place || place.inside || (!authored && place.parkPath) || !Array.isArray(place.at) || !Array.isArray(place.door)) return;
    const walk = streets.city.streetPaths.walk;
    const start = walk.nodeAt(leaving ? place.at : place.door);
    const end = walk.nodeAt(leaving ? place.door : place.at);
    if (!start || !end || start === end) return;
    if (!parkPaths.has(start)) parkPaths.set(start, walk.paths(start.at));
    const path = parkPaths.get(start)!.to(end.at);
    return path?.length && path.every(edge => edge.surface === "park-path") ? path : null;
  }
  function bind(record: BindRecord, field: keyof BindRecord, legs: RoadLeg[] | undefined, range: [number, number], { before, after, reverse = false }: { before?: Stop; after?: Stop; reverse?: boolean } = {}): void {
    if (!legs?.length || !(range[1] > range[0])) return;
    const existing = record[field];
    if (existing && (!reverse || existing.reverse_via)) return;
    const parts: WalkPart[] = [{ legs, range }];
    const entry = range[0] > 0 && parkWalk(before, true);
    const exit = range[1] < 1 && parkWalk(after, false);
    if (entry) parts.unshift({ legs: entry, range: [0, range[0]] });
    if (exit) parts.push({ legs: exit, range: [range[1], 1] });
    bindings.push({
      parts, bind: (declaration: Declaration) => {
        if (reverse) {
          const existingVia = record[field]?.via;
          if (Array.isArray(existingVia)) {
            const fwd = existingVia as [number, number][];
            const rev = Array.isArray(declaration.via) ? (declaration.via as [number, number][]) : undefined;
            const sameNodes = !!rev && fwd.length === rev.length && fwd.every(([, node], i) => node === rev[rev.length - 1 - i]![1]);
            if (!sameNodes) record[field]!.reverse_via = declaration.via;
          }
        } else record[field] = declaration;
      }
    });
  }
  function signedService(ride: WorldRide, trip: TransitTrip): boolean {
    const service = ride.line === undefined ? undefined : world.services?.[ride.line];
    return !!service && ["bus", "rail", "tram", "train"].includes(service.mode) && [trip.board, trip.alight].every(stop => {
      const pose = service.stops.find(s => s.id === stop.id)?.path[0];
      return !!pose && stop.ride.every((n, i) => Math.abs(n - pose[i + 1]!) < .001);
    });
  }
  for (const [id, route] of Object.entries(world.routes || {})) {
    for (const [driver, body] of Object.entries(route.clearance || {})) {
      const vehicle = body.body;
      if (!vehicle || body.blocked || body.access || body.exit) continue;
      const bodyId: string = vehicle;
      const bays = session.parking?.[vehicle];
      function parked(fromId: string, toId: string, rows: ClearanceRows | undefined) {
        const first = bays?.[session.anchors?.[fromId] || fromId], last = bays?.[session.anchors?.[toId] || toId];
        const from = endpoint(fromId, driver), to = endpoint(toId, driver);
        if (!rows || !first || !last || !from || !to) return;
        const trip = router(from.siteId, to.siteId, route.mode, { vehicleId: bodyId, fromParking: first, toParking: last });
        const { lead, tail, hasLift } = trip ? tripIndoorFractions(trip.length, route.mode, streetScale, from, to) : { lead: 0, tail: 0, hasLift: false };
        if (!trip?.driveRange || (!nativeRoadRange(rows) && !sameCourse?.(rows, streetClearancePath(trip, hasLift ? lead : !!from.door, hasLift ? tail : !!to.door, route.mode?.toLowerCase() === "bicycle")))) return;
        return { ...privateApproaches(trip, from, to, route.mode, streetScale), from, to };
      }
      const outward = parked(route.from, route.to, body.path);
      if (!outward) continue;
      bind(body, "access", outward.access.legs, outward.access.range, { before: outward.from });
      bind(body, "exit", outward.exit.legs, outward.exit.range, { after: outward.to });
      const back = parked(route.to, route.from, body.reverse_path);
      if (back) {
        bind(body, "exit", back.access.legs, back.access.range, { before: back.from, reverse: true });
        bind(body, "access", back.exit.legs, back.exit.range, { after: back.to, reverse: true });
      }
    }
    const mode = route.mode?.trim().toLowerCase();
    if (route.walk || !["walk", "walking", "bus", "rail", "train", "tram"].includes(mode ?? "")) continue;
    const agents = [...(actors.get(id) || [""])];
    const from = endpoint(route.from, agents[0]), to = endpoint(route.to, agents[0]);
    if (!from || !to || from.siteId === to.siteId) continue;
    // One native declaration is shared by a party. A custom wildcard place
    // that resolves to different buildings cannot honestly share a door.
    if (!agents.every(agent => endpoint(route.from, agent)?.siteId === from.siteId &&
      endpoint(route.to, agent)?.siteId === to.siteId)) continue;
    const sharedTarget = (id: string, target: Location): Location | false => Array.isArray(target.at) &&
      agents.every(actor => endpoint(id, actor)!.at?.every((v, k) => v === target.at[k])) && target;
    const before = !from.inside && sharedTarget(route.from, from);
    const after = !to.inside && sharedTarget(route.to, to);
    if (mode === "walk" || mode === "walking") {
      if (route.clearance || route.ride) continue;
      const path = router(from.siteId, to.siteId, "walk");
      if (path) {
        const { lead, tail } = tripIndoorFractions(path.length, "walk", streetScale, from, to);
        bind(route, "walk", path.legs, [lead, 1 - tail], { before, after });
      }
      else if (!authored) route.walk = { blocked: true };
      continue;
    }
    const ride = route.ride;
    if (!ride || ride.blocked) continue;
    const trip = router.transitJourney(ride.line === undefined ? undefined : world.services?.[ride.line]?.mode, from.siteId, to.siteId, ride);
    if (!trip || !signedService(ride, trip)) continue;
    if ((ride.access_ticks ?? 0) > 0 && trip.access.length > 0) {
      const total = busFootDistance(from, trip.access, true);
      bind(ride, "access", trip.access.legs, [1 - trip.access.length / total, 1], { before });
    }
    if ((ride.exit_ticks ?? 0) > 0 && trip.egress.length > 0) {
      const total = busFootDistance(to, trip.egress, false);
      bind(ride, "exit", trip.egress.legs, [0, trip.egress.length / total], { after });
    }
  }
  return bindings;
}

// The move rules of a world file as walk routing reads them: actions with their route, agent and companions.
export function walkRules(world: { rules?: Record<string, { do?: readonly Record<string, unknown>[] | undefined }> | undefined }): WalkWorld {
  const text = (value: unknown): string | undefined => typeof value === "string" ? value : undefined;
  const rules: NonNullable<WalkWorld["rules"]> = {};
  for (const [name, rule] of Object.entries(world.rules || {})) {
    rules[name] = { do: (rule.do || []).map((action): MoveAction => {
      const kind = text(action["action"]), agent = text(action["agent"]), route = text(action.route);
      const companions = action["with"];
      return { ...(kind !== undefined && { action: kind }), ...(route !== undefined && { route }),
        ...(agent !== undefined && { agent }),
        ...(Array.isArray(companions) && { with: companions.filter((m): m is string => typeof m === "string") }) };
    }) };
  }
  return { rules };
}
