// Residents a mind steers (an LLM or custom code body in a profile run): Simfile agents that move only by their own
// body acts (`affordance:go`, and `affordance:board` / `affordance:leave` on the city's lines), with no scripted trips.
// Mechanical bodies keep the routine the world already runs.
import { tripSites, worldUnitsPerMeter, type Society } from "@noopolis/model";
import type { LiveWorld } from "./live-routines.ts";
import { orderedTrips } from "./live-goals.ts";
import type { SessionSettings } from "./live-types.ts";

const STEERED_ACCESS = "mind-steered";

/** The project with its steered residents' trips taken out: each starts at home and waits for its mind. */
export function withoutSteeredTrips(project: Society): Society {
  const steered = new Set(project.liveSession?.agents);
  if (!steered.size) return project;
  return { ...project, people: project.people.map((person) => steered.has(person.id) ? { ...person, trips: [] } : person) };
}

/**
 * Where each steered resident is when the session opens: where their own day has them then, the place their next
 * trip sets off from, so a waitress whose shift began before the opening starts at work, not at home.
 */
export function steeredStarts(project: Society, opening: number): Record<string, string> {
  const steered = new Set(project.liveSession?.agents), sites = tripSites(project), starts: Record<string, string> = {};
  for (const person of project.people) {
    const from = steered.has(person.id) ? orderedTrips(person, sites, opening)[0]?.from : undefined;
    if (from) starts[person.id] = from;
  }
  return starts;
}

/**
 * Declares the steered residents as agents granted `affordance:go`, walking at a person's pace (1.34 m/s) along the
 * network to any place, and every place they may walk to.
 */
export function installSteeredAgents(project: Society, world: LiveWorld, residentScale = 1, starts: Record<string, string> = {}): boolean {
  const people = new Set(project.people.map((person) => person.id));
  const steered = (project.liveSession?.agents ?? []).filter((id) => people.has(id));
  if (!steered.length) return false;
  world.access = { ...world.access, [STEERED_ACCESS]: { senses: ["sense:here"], affordances: ["affordance:go", "affordance:board", "affordance:leave"] } };
  world.actors ??= {};
  const walkSpeed = Math.min(3, Math.max(0.3, Math.round(1.34 * worldUnitsPerMeter(residentScale) * 1000) / 1000));
  for (const id of steered) world.actors[id] = { ...world.actors[id], policy: "agent", access: STEERED_ACCESS, walk_speed: walkSpeed };
  world.places ??= {};
  for (const site of tripSites(project)) {
    if (site.id === project.rootGroupId || world.places[site.id]) continue;
    world.places[site.id] = { label: site.name, ...("kind" in site && site.kind === "park" && { kind: "square" }) };
  }
  for (const id of steered) if (starts[id] && world.places[starts[id]]) (world.presence ??= {})[id] = starts[id];
  installStopRoutes(project, world);
  return true;
}

/**
 * Places with the transit-stop bundle become stops: a bus and a train route between every two of them, which the
 * city's services give a ride (board and alight stops) like a resident's commute. A rider boards at the stop serving
 * its place and stays aboard until it leaves at a stop that serves another.
 */
function installStopRoutes(project: Society, world: LiveWorld): void {
  const stops = project.teams.filter((team) => team.bundles?.some((entry) => entry.bundle === "transit-stop")).map((team) => team.id).sort();
  if (stops.length < 2) return;
  world.routes ??= {};
  for (const [index, from] of stops.entries()) {
    for (const to of stops.slice(index + 1)) {
      for (const mode of ["bus", "train"]) world.routes["stop-" + mode + "-" + from + "-" + to] ??= { from, to, direction: "bidirectional", travel_ticks: 1, mode };
    }
  }
}

/** A line that boards at a place, and where it leads from there: each place it reaches, with the stop to wait at and
 *  the ticks from door to door, without the wait. */
export interface BoardingLine { line: string; name: string; to: Record<string, { stop: string; ticks: number }> }
/** What a mind run shows of the city's lines: the lines a rider boards at each place, and every stop's name. */
export interface BoardingLines { lines: Record<string, BoardingLine[]>; stops: Record<string, Record<string, string>> }

interface RideRoute { from?: string; to?: string; direction?: string; travel_ticks?: number;
  ride?: { line?: string; board?: string; alight?: string; access_ticks?: number; exit_ticks?: number; blocked?: boolean } }

const capital = (text: string): string => text.replace(/^\w/, (first) => first.toUpperCase());

/** The compiled world's ride routes, as the lines that board at each place of the run (both ends of a two-way route).
 *  A real line goes by its public name ("Tram M1"), and "bus-line/skin-metropolis" reads "Bus line". */
export function boardingLines({ settings, worldFiles, transitStops }: {
  settings?: Pick<SessionSettings, "transitLines" | "transitHubs"> | undefined;
  worldFiles?: Record<string, string> | undefined; transitStops?: Record<string, Record<string, string>> | undefined;
}): BoardingLines {
  const text = Object.entries(worldFiles ?? {}).find(([name]) => name.endsWith("/routes.json"))?.[1];
  const parsed = text ? JSON.parse(text) as { routes?: Record<string, RideRoute> } & Record<string, RideRoute> : {};
  const lines: BoardingLines["lines"] = {};
  const nameOf = (line: string): string => {
    const real = settings?.transitLines?.[line];
    return real ? capital(real.mode) + " " + real.ref : capital((line.split("/")[0] ?? line).replace(/-/g, " "));
  };
  const add = (from: string | undefined, to: string | undefined, line: string, stop: string | undefined, ticks: number): void => {
    // A station is a place of the map, where nobody lives or works.
    if (!from || !to || !stop || settings?.transitHubs?.[from]) return;
    const list = (lines[from] ??= []);
    let entry = list.find((known) => known.line === line);
    if (!entry) list.push(entry = { line, name: nameOf(line), to: {} });
    if (ticks < (entry.to[to]?.ticks ?? Infinity)) entry.to[to] = { stop, ticks };
  };
  for (const route of Object.values(parsed.routes ?? parsed)) {
    const line = route.ride?.blocked ? undefined : route.ride?.line;
    if (!line) continue;
    const ticks = (route.ride?.access_ticks ?? 0) + (route.travel_ticks ?? 0) + (route.ride?.exit_ticks ?? 0);
    add(route.from, route.to, line, route.ride?.board, ticks);
    if (route.direction === "bidirectional") add(route.to, route.from, line, route.ride?.alight, ticks);
  }
  return { lines, stops: transitStops ?? {} };
}
