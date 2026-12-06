import type { FrameAgent, FrameVehicle, ParkedVehicle, SimEvent, SimSample, VehicleMode, VehicleMove, VehicleOwner, VehiclePlan } from "./live-types.ts";

// The parts of a Simfile world that declare private vehicles.
export interface FleetClearance { body?: string; blocked?: boolean; [key: string]: unknown }
export interface FleetRoute {
  from: string;
  to: string;
  mode?: unknown;
  ride?: unknown;
  walk?: unknown;
  direction?: string;
  clearance?: Record<string, FleetClearance>;
  [key: string]: unknown;
}
export interface FleetAction { action?: unknown; agent?: string; to?: string; route?: string; with?: string[]; [key: string]: unknown }
export interface FleetWorld {
  routes?: Record<string, FleetRoute>;
  rules?: Record<string, { do?: unknown; [key: string]: unknown }>;
  groups?: Record<string, { members?: string[]; leader?: string }>;
  bodies?: Record<string, { place?: string | undefined; [key: string]: unknown }>;
  presence?: Record<string, string>;
  [key: string]: unknown;
}

// A Simfile move names the driver and any companions. Presence events confirm who boarded.
const privateMode = (name: unknown): VehicleMode | null => {
  const mode = typeof name === "string" && name.trim().toLowerCase();
  if (mode === "car" || mode === "drive" || mode === "driving") return "car";
  if (mode === "bicycle" || mode === "bike" || mode === "cycle" || mode === "cycling") return "bicycle";
  return mode === "cart" ? "cart" : null;
};
const vehicleId = (driver: string, mode: VehicleMode): string => mode + ":" + driver;

interface Edge { route: string; from: string; to: string; mode: VehicleMode | null; clearance: Record<string, FleetClearance> | undefined; first: boolean }
interface Access { from: string; to: string; driving: string | false | null }

function pushTo<K, V>(map: Map<K, V[]>, key: K, value: V): void {
  const list = map.get(key);
  if (list) list.push(value);
  else map.set(key, [value]);
}

export function vehicleDeclarations(world: FleetWorld): VehiclePlan | null {
  const routes = Object.entries(world.routes || {});
  if (!routes.some(([, route]) => !route.ride && !route.walk && privateMode(route.mode))) return null;
  const incoming = new Map<string, Edge[]>();
  function edge(route: string, from: string, to: string, mode: VehicleMode | null, clearance: Edge["clearance"]): void {
    const edges = incoming.get(to) ?? [];
    incoming.set(to, edges);
    edges.push({ route, from, to, mode, clearance, first: !edges.some(edge => edge.from === from) });
  }
  // Unnamed native moves take the lexicographically first eligible route between their endpoints.
  for (const [id, spec] of routes.sort(([a], [b]) => a < b ? -1 : a > b ? 1 : 0)) {
    const mode = spec.ride || spec.walk ? null : privateMode(spec.mode);
    edge(id, spec.from, spec.to, mode, spec.clearance);
    if (spec.direction !== "one_way") edge(id, spec.to, spec.from, mode, spec.clearance);
  }
const PARTY_ROUTES_SYMBOL = Symbol.for("noopolis.partyRoutes");

  const partyRoutes = (world as Record<symbol, unknown>)[PARTY_ROUTES_SYMBOL] as ReadonlyMap<string, readonly string[]> | undefined;
  const groupMembers = new Map<string, readonly string[]>();
  if (!partyRoutes) {
    for (const group of Object.values(world.groups || {})) {
      if (Array.isArray(group?.members)) {
        for (const member of group.members) groupMembers.set(member, group.members);
      }
    }
  }
  const moves: VehicleMove[] = [], access = new Map<string, Access[]>(), owners = new Map<string, VehicleOwner>(), sharedBodies = new Set<string>();
  for (const [rule, spec] of Object.entries(world.rules || {})) {
    const actions: FleetAction[] = Array.isArray(spec?.do) ? spec.do : [];
    for (const action of actions) {
      if (action.action !== "move") continue;
      const driver = String(action.agent);
      const members = partyRoutes ? (action.route ? partyRoutes.get(action.route) : undefined) : groupMembers.get(driver);
      const companions = action.with ?? (members?.filter((id) => id !== driver) || []);
      for (const path of incoming.get(String(action.to)) || []) {
        if (action.route ? action.route !== path.route : !path.first) continue;
        const clearance = path.clearance?.[driver];
        if (clearance?.blocked) continue;
        const id = path.mode && (clearance?.body || vehicleId(driver, path.mode));
        for (const rider of [driver, ...companions]) pushTo(access, rider, { from: path.from, to: path.to, driving: rider === driver && id });
        if (!path.mode || !id) continue;
        const owner = owners.get(id);
        if (owner && owner.driver !== driver) sharedBodies.add(id);
        moves.push({ rule, route: path.route, from: path.from, to: path.to, driver, companions, mode: path.mode, id });
        owners.set(id, { driver, mode: path.mode, id });
      }
    }
  }
  const parked: ParkedVehicle[] = [];
  for (const owner of owners.values()) {
    if (sharedBodies.has(owner.id)) continue;
    const body = world.bodies?.[owner.id];
    if (body) { parked.push({ ...owner, place: body.place }); continue; }
    const start = world.presence?.[owner.driver];
    if (!start) continue;
    // Only show the initial car where all possible first drives agree, including a walk to its garage.
    const reachable = new Set([start]), origins = new Set<string>();
    const edges = access.get(owner.driver) ?? [];
    for (const place of reachable) {
      for (const next of edges) {
        if (next.from !== place) continue;
        if (next.driving === owner.id) origins.add(place);
        else reachable.add(next.to);
      }
    }
    const [origin] = origins;
    if (origins.size === 1 && origin !== undefined) {
      parked.push({ ...owner, place: origin });
    } else if (origins.has(start)) {
      const destinations = new Set(edges.filter(next => next.from === start && next.driving === owner.id).map(next => next.to));
      if ([...origins].every(place => place === start || destinations.has(place))) parked.push({ ...owner, place: start });
    }
  }
  return moves.length ? { moves, parked } : null;
}

interface Car { id: string; driver: string; mode: VehicleMode; place?: string | undefined; from?: string; to?: string }
export type FleetTracker = (events: SimEvent[], agents: FrameAgent[], sample: SimSample) => FrameVehicle[];

export type Anchor = (place: string | undefined) => string | undefined;

export function trackPrivateVehicles(plan: VehiclePlan | null | undefined, actors: Set<string>, anchor: Anchor,
  unmapped: Set<string>, parking: Record<string, Record<string, string>> | undefined): FleetTracker | null {
  if (!plan) return null;
  const byRule = new Map<string, VehicleMove[]>(), cars = new Map<string, Car>(), riding = new Map<string, string>();
  const bay = (id: string, place: string | undefined): string | undefined => {
    const anchored = anchor(place);
    return (anchored === undefined ? undefined : parking?.[id]?.[anchored]) ?? (place === undefined ? undefined : parking?.[id]?.[place]);
  };
  for (const move of plan.moves) {
    if (!actors.has(move.driver)) continue;
    pushTo(byRule, move.rule, move);
  }
  for (const car of plan.parked) if (actors.has(car.driver)) cars.set(car.id, car);
  return (events, agents, sample) => {
    const fired = new Map<string | undefined, string | undefined>();
    const arrivals = new Map<string, number[]>();
    const motions = new Map(agents.filter(a => a.from).map(a => [a.id, a]));
    for (const event of events) {
      const actor = event.actor ?? "";
      if (event.kind === "rule.fired") {
        fired.set(event.event_id, event.payload.rule);
      } else if (event.kind === "presence.arrived") {
        const id = riding.get(actor), car = id === undefined ? undefined : cars.get(id);
        if (id !== undefined && car?.driver === actor && car.to === event.payload.place) {
          cars.set(id, { id, driver: car.driver, mode: car.mode, place: car.to });
          if (event.payload.motion) arrivals.set(id, event.payload.motion);
        }
        riding.delete(actor);
      } else if (event.kind === "presence.left" && !event.payload.service && privateMode(event.payload.mode)) {
        const rule = fired.get(event.cause_event_ids?.[0]);
        const move = (rule === undefined ? undefined : byRule.get(rule))?.find(m => m.driver === actor && m.route === event.payload.route &&
          m.from === event.payload.place && (!event.payload.body || event.payload.body === m.id));
        if (!move || riding.has(actor)) continue;
        const { mode, from, to } = move;
        const id = event.payload.body ?? move.id, driver = event.payload.driver ?? move.driver;
        if (driver !== actor) continue;
        cars.set(id, { id, driver, mode, from, to });
        for (const rider of [driver, ...move.companions]) riding.set(rider, id);
      }
    }
    for (const [actor, id] of riding) {
      const pose = motions.get(actor), car = cars.get(id);
      if (!pose || !car) continue;
      if (!pose.vehicleId) { pose.vehicleId = id; pose.driver = car.driver; }
      const from = bay(id, car.from), to = bay(id, car.to);
      if (from) pose.fromParking = from;
      if (to) pose.toParking = to;
    }
    const physical = new Map<string, NonNullable<SimSample["bodies"]>[number]>();
    for (const body of sample.bodies || []) if (cars.has(body.id)) physical.set(body.id, body);
    return [...cars.values()].map((car): FrameVehicle => {
      const { id, driver, mode } = car;
      const body = physical.get(id), place = body?.place ?? car.place;
      const arrivalMotion = arrivals.get(id);
      const state: FrameVehicle = { id, driver, mode, ...(body?.at && { at: body.at }), ...(body?.trail && { trail: body.trail }),
        ...(body?.waiting && { waiting: true }), ...(body?.navigation && { navigation: body.navigation }),
        ...(arrivalMotion && { arrivalMotion }) };
      const parked = bay(id, place);
      if (place !== undefined) return { ...state, place: anchor(place), ...(parked && { parking: parked }),
        ...(unmapped.has(place) && { offstage: true }) };
      const pose = motions.get(driver);
      return { ...state, from: anchor(car.from), to: anchor(car.to), progress: pose?.progress,
        ...(pose?.fromParking && { fromParking: pose.fromParking }), ...(pose?.toParking && { toParking: pose.toParking }),
        route: pose?.route, departedAt: pose?.departedAt, ...(pose?.motion && { motion: pose.motion }), ...(pose?.offstage && { offstage: true }) };
    });
  };
}
