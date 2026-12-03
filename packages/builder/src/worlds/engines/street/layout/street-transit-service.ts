import { lineTuning, modeSpeedUnitsPerMinute, type BehaviorSettings } from "@noopolis/model";
import { busFootDistance } from "../../../shared/layout/street-bus-walk.ts";
import type { BusPlace } from "../../../shared/layout/street-bus-walk.ts";
import { serviceStations } from "../../../shared/layout/street-clearance-path.ts";
import { busDispatches, busFleet, railDispatches, transitSize } from "./street-transit-fleet.ts";
import type { TransitBody, TransitLine, TransitMode, TransitStop } from "./street-transit-fleet.ts";
import { SERVICE_HOURS } from "./street-transit-hub.ts";
import type { NavigationWorld, ServiceLine } from "./street-transit-navigation.ts";

type Kind = "bus" | "rail";
type PlaceFoot = Parameters<typeof busFootDistance>;

interface Journey {
  cost: number;
  board: { id: string; ride: number[] };
  alight: { id: string; ride: number[] };
  access: PlaceFoot[1];
  egress: PlaceFoot[1];
}

interface Located extends BusPlace { siteId?: string; offstage?: boolean }

export interface TransitRouter {
  busLines: TransitLine[];
  railLines: TransitLine[];
  transitJourney: (kind: Kind, from: string, to: string, options: { line: string }) => Journey | null | undefined;
}

export interface TransitStreets {
  city: { residentScale?: number };
  router: TransitRouter;
  locate: (place: string, actor: string) => Located | undefined;
}

export interface TransitOptions {
  rail?: { mode: TransitMode };
  buses?: { count?: number };
}

export interface TransitSession {
  publicTransport?: TransitOptions;
  unmapped?: Iterable<string>;
  anchors?: Record<string, string>;
  transitStopLabels?: Record<string, Record<string, string>>;
  [key: string]: unknown;
}

interface TransitWorld extends NavigationWorld {
  bodies?: Record<string, TransitBody & { service?: { line?: string; start?: string }; at?: number[]; stall?: number[] }>;
  variables?: Record<string, { initial?: number; [key: string]: unknown }>;
}

interface LineStart { stop: TransitStop; stall?: number[] }

type ServiceEntry = [string, ServiceLine];
type Choice = { id: string; service: ServiceLine; trip: Journey };

const footSpeed = modeSpeedUnitsPerMinute("walk", 1);

function serviceKind(mode?: string): Kind | null {
  const name = mode?.trim().toLowerCase();
  return name === "bus" ? "bus" : ["rail", "train", "tram"].includes(name ?? "") ? "rail" : null;
}

// How lines run: the behavior's tuning per line kind, the tick length and the street scale.
interface LineRun { behavior: BehaviorSettings; scale: number; minutes: number }

function declareLine(world: TransitWorld, line: TransitLine, mode: TransitMode, run: LineRun, starts: LineStart[], managed: boolean) {
  const terminal = managed && line.terminal, depot = managed && line.depot;
  const { scale, minutes } = run, { speed, dwell } = lineTuning(run.behavior, mode);
  const stops = line.stops.map(stop => ({
    id: stop.id, dwell_ticks: stop.id === terminal ? Math.max(2, Math.ceil(dwell / minutes)) : 1,
    travel_ticks: Math.max(1, Math.round(stop.path.length / (speed * scale * minutes))),
    path: stop.stations || serviceStations(stop.path),
  }));
  world.services ??= {};
  if (Object.hasOwn(world.services, line.id)) throw Error("The service name " + line.id + " is already in use.");
  world.services[line.id] = {
    mode, ...(terminal && { terminal }),
    ...(depot && { hours: { ...simulatedHours(SERVICE_HOURS, world), depot: depot.stop } }),
    stops,
  } as ServiceLine;
  world.bodies ??= {};
  for (const [i, entry] of starts.entries()) {
    const id = line.id.replace(/^(bus|rail)-line\//, mode + "/") + "/" + (i + 1);
    if (Object.hasOwn(world.bodies, id)) throw Error("The service vehicle name " + id + " is already in use.");
    const stall = depot ? entry.stall : undefined;
    const parked = !!(depot && stall && closedAtStart(world));
    const stop = stops.find(s => s.id === (parked ? depot.stop : entry.stop.id))!;
    // A depot bus keeps a stall for the night. A run that starts outside service
    // hours begins parked there; otherwise the bus starts at its stop in service.
    world.bodies[id] = {
      at: parked && stall ? [...stall] : stop.path[0]!.slice(1), size: transitSize(mode, scale),
      service: { line: line.id, start: stop.id }, ...(stall ? { stall: [...stall] } : {}),
    };
  }
}

// Service hours read as local time. The simulated clock counts from the start of the run,
// which begins at the world's local_minute.
function simulatedHours({ from, to }: { from: string; to: string }, world: TransitWorld) {
  const start = Math.round(world.variables?.local_minute?.initial ?? 0);
  const shift = (time: string) => {
    const [h = 0, m = 0] = time.split(":").map(Number), minute = (((h * 60 + m - start) % 1440) + 1440) % 1440;
    return String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0");
  };
  return { from: shift(from), to: shift(to) };
}

function closedAtStart(world: TransitWorld): boolean {
  const { from, to } = simulatedHours(SERVICE_HOURS, world);
  return from > to ? "00:00" < from && "00:00" >= to : "00:00" < from || "00:00" >= to;
}

function legacyBuses(world: TransitWorld, lines: TransitLine[], run: LineRun) {
  for (const line of lines) {
    const count = Math.ceil(line.stops.length / 6);
    const starts = Array.from({ length: count }, (_, i): LineStart => ({ stop: line.stops[Math.floor(i * line.stops.length / count)]! }));
    declareLine(world, line, "bus", run, starts, false);
  }
  return lines.length > 0;
}

function installSelected(world: TransitWorld, options: TransitOptions, router: TransitRouter, run: LineRun) {
  const { scale } = run;
  const existing = new Set<Kind | null>(Object.values(world.services || {}).map(service => serviceKind(service.mode)));
  let changed = false;
  if (options.rail && !existing.has("rail")) {
    const trains = railDispatches(router.railLines, options.rail.mode, scale, Object.values(world.bodies || {}));
    if (!trains) throw Error("The rail platforms are occupied. Free a platform for the " + options.rail.mode + ".");
    for (const { line, stop } of trains) {
      declareLine(world, line, options.rail.mode, run, [{ stop }], true);
      changed = true;
    }
  }
  if (options.buses && !existing.has("bus")) {
    const lines = router.busLines, launches = busDispatches(lines, scale, Object.values(world.bodies || {}));
    const count = busFleet(lines, launches.length, options.buses.count, lineTuning(run.behavior, "bus").fleet);
    if (count > launches.length) throw Error("This street layout has space for up to " + launches.length + " buses.");
    const byLine = new Map<TransitLine, LineStart[]>();
    for (const { line, stop, stall } of launches.slice(0, count)) {
      if (!byLine.has(line)) byLine.set(line, []);
      byLine.get(line)!.push(stall ? { stop, stall } : { stop });
    }
    for (const [line, starts] of byLine) {
      declareLine(world, line, "bus", run, starts, true);
      changed = true;
    }
  }
  return changed;
}

function sameStop(native: { path: number[][] } | undefined, stop: { ride: number[] }) {
  const at = native?.path[0];
  return !!at && stop.ride.every((v, i) => Math.abs(v - at[i + 1]!) < .001);
}

function chooseService(services: ServiceEntry[], router: TransitRouter, kind: Kind, from: string, to: string): Choice | undefined {
  const lines = kind === "bus" ? router.busLines : router.railLines;
  let best: Choice | undefined;
  const candidates = services.filter(([, service]) => serviceKind(service.mode) === kind);
  for (const line of lines) {
    const trip = router.transitJourney(kind, from, to, { line: line.id });
    if (!trip || (best && trip.cost >= best.trip.cost)) continue;
    const matches = candidates.filter(([, service]) => [trip.board, trip.alight].every(stop =>
      sameStop(service.stops.find(s => s.id === stop.id), stop)));
    // A copied source can rename the line. If two renamed lines share
    // endpoints, only an explicit native ride can tell them apart.
    const match = matches.find(([id]) => id === line.id) || (matches.length === 1 && matches[0]);
    if (match) best = { id: match[0], service: match[1], trip };
  }
  return best;
}

function recordStations(session: TransitSession, world: TransitWorld, router: TransitRouter) {
  for (const [id, service] of Object.entries(world.services || {})) {
    if (!service.terminal) continue;
    const kind = serviceKind(service.mode);
    const lines: TransitLine[] = kind === "bus" ? router.busLines : kind === "rail" ? router.railLines : [];
    const line = lines.find(candidate => candidate.stops.every((stop, i) =>
      stop.id === service.stops[i]?.id && sameStop(service.stops[i], stop)));
    if (!line) continue;
    const names: Record<string, string> = {}, platforms = new Map<string, number>();
    for (const stop of line.stops) {
      if (!platforms.has(stop.physicalId)) platforms.set(stop.physicalId, platforms.size + 1);
      const number = platforms.get(stop.physicalId)!;
      names[stop.id] = stop.id === service.terminal ? service.mode[0]!.toUpperCase() + service.mode.slice(1) + " station"
        : (kind === "bus" ? "Stop " : "Platform ") + number;
    }
    (session.transitStopLabels ??= {})[id] = names;
  }
}

// A source owns its existing service timetable and bodies. An explicit
// package can add another transport mode without changing that timetable.
// The project's behavior tunes the lines it adds.
export function installTransitServices(world: TransitWorld, session: TransitSession, getStreets: () => TransitStreets | undefined,
  readTickMinutes: () => number, authored?: boolean, behavior: BehaviorSettings = {}): boolean {
  const options = session.publicTransport, existing = world.services;
  const pending = Object.entries(world.routes || {}).filter(([, route]) => {
    const kind = serviceKind(route.mode);
    return kind && !route.walk && !route.clearance && route.ride === undefined && (kind === "bus" || options || Object.values(existing || {}).some(s => serviceKind(s.mode) === kind));
  });
  if (!options && (authored || existing !== undefined) && !pending.length && !Object.values(existing || {}).some(s => s.terminal)) return false;
  const streets = getStreets();
  if (!streets) {
    if (!options || !pending.length) return false;
    for (const [, route] of pending) route.ride = { blocked: true };
    return true;
  }
  const { city, router, locate } = streets, scale = city.residentScale || 1, minutes = readTickMinutes();
  const run: LineRun = { behavior, scale, minutes };
  let changed = false;
  if (options) changed = installSelected(world, options, router, run);
  else if (existing === undefined && (!authored || pending.length)) changed = legacyBuses(world, router.busLines, run);
  recordStations(session, world, router);
  if (!pending.length) return changed;
  const active = new Set(Object.values(world.bodies || {}).map(b => b.service?.line));
  const services = Object.entries(world.services || {}).filter(([id]) => active.has(id));
  const drivers = new Map<string, string | undefined>(), unmapped = new Set(session.unmapped);
  for (const rule of Object.values(world.rules || {}))
    for (const action of rule.do || [])
      if (action.action === "move" && action.route && !drivers.has(action.route)) drivers.set(action.route, action.agent);
  for (const [id, route] of pending) {
    const endpoint = (place: string): Located | undefined =>
      unmapped.has(place) ? undefined : locate(session.anchors?.[place] || place, drivers.get(id) || "");
    const from = endpoint(route.from), to = endpoint(route.to);
    const choice = from?.siteId && !from.offstage && to?.siteId && !to.offstage &&
      chooseService(services, router, serviceKind(route.mode)!, from.siteId, to.siteId);
    if (!choice) { route.ride = { blocked: true }; continue; }
    const { trip, service } = choice;
    const ticks = (length: number) => length <= 0 ? 0 : Math.max(1, Math.round(length / (footSpeed * scale * minutes)));
    if (options && !authored && serviceKind(service.mode) === "rail") route.mode = service.mode;
    route.ride = { line: choice.id, board: trip.board.id, alight: trip.alight.id,
      access_ticks: ticks(busFootDistance(from, trip.access, true)), exit_ticks: ticks(busFootDistance(to, trip.egress, false)) };
  }
  return true;
}
