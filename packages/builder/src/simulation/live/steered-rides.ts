// The rides the residents a mind steers can take between the places of their own day, on the city's real lines. Each
// one walks from where they stand to the line's real stop, rides, and walks on from the stop near where they go.
// The world only says which lines lead there. Whether to ride stays each person's own choice.
import { tickMinutes, tripSites, type Society } from "@noopolis/model";
import { ferryPiers, STATION_ACCESS_SECONDS, walkReach } from "../../worlds/contract/index.ts";
import { orderedTrips } from "./live-goals.ts";
import type { LiveWorld } from "./live-routines.ts";
import type { SessionSettings } from "./live-types.ts";
import { walkGraph, type WalkLink } from "./opening-walks.ts";
import { lineLoop, linesOf, linesRunning } from "./opening-ways.ts";

/** People seldom walk more than some twenty minutes to a stop. */
const LONGEST_STOP_WALK_SECONDS = 20 * 60;
/** Room between two people who wait beside each other, in people's own scale. */
const WAITING_ROOM = 1.4;
/** A line that takes this much longer than the quickest one is no way people think of. */
const WORTH_KNOWING = 1.3;

interface Network { nodes: number[][]; links: WalkLink[]; foot_places?: Record<string, Record<string, number>>; foot_starts?: Record<string, number> }
interface Stop { line: string; id: string; index: number; node: number; pose: readonly number[] }
interface Ride { line: string; board: Stop; alight: Stop; platform: number; access: number; travel: number; exit: number }

type Course = { via: [number, number][]; by_agent?: Record<string, { via: [number, number][] }> };

const legLengths = (path: readonly number[], nodes: readonly number[][]): number[] => path.slice(1).map((node, i) =>
  Math.hypot(nodes[node]![0]! - nodes[path[i]!]![0]!, nodes[node]![2]! - nodes[path[i]!]![2]!));
const total = (lengths: readonly number[]): number => lengths.reduce((sum, length) => sum + length, 0);

/** One shared walk, and the walk of everybody who stands at a spot of their own. */
function course(shared: readonly number[], own: ReadonlyMap<string, readonly number[]>, nodes: readonly number[][]): Course | undefined {
  const gates = (path: readonly number[]): { via: [number, number][] } | undefined => {
    const legs = legLengths(path, nodes);
    if (!legs.length) return undefined;
    // A sliver for each leg keeps the progress rising over two nodes at one point.
    const sliver = Math.max(1, total(legs)) * 1e-5, whole = total(legs) + legs.length * sliver;
    let walked = 0;
    return { via: [[0, path[0]!], ...legs.map((leg, i): [number, number] =>
      [i === legs.length - 1 ? 1 : Math.round((walked += leg + sliver) / whole * 1e7) / 1e7, path[i + 1]!])] };
  };
  const by_agent = Object.fromEntries([...own].flatMap(([id, path]) => { const walk = gates(path); return walk ? [[id, walk]] : []; }));
  const base = gates(shared) ?? Object.values(by_agent)[0];
  return base && { ...base, ...(Object.keys(by_agent).length && { by_agent }) };
}

/** Adds a ride for each trip of a steered resident's day, both ways, where a line leads there sooner than their feet. */
export function installSteeredRides(planned: Society, world: LiveWorld, session: SessionSettings, residentScale: number): void {
  const network = world.navigation as Network | undefined, services = linesOf(world), fleet = linesRunning(world);
  const steered = new Set(planned.liveSession?.agents), sites = tripSites(planned);
  const legs = new Map<string, { from: string; to: string; people: Set<string> }>();
  for (const person of planned.people) if (steered.has(person.id)) for (const { from, to } of orderedTrips(person, sites, session.startMinute))
    for (const [a, b] of [[from, to], [to, from]] as const) {
      const key = a + "|" + b, leg = legs.get(key) ?? { from: a, to: b, people: new Set<string>() };
      legs.set(key, leg);
      leg.people.add(person.id);
    }
  if (!network?.nodes?.length || !legs.size || !session.transitStopPoses) return;
  const { nodes, links } = network, tickSeconds = tickMinutes(world.clock) * 60;
  const streets = walkReach(nodes, links, ferryPiers(world.services), { streetsOnly: true });
  const graph = walkGraph(nodes, links.filter(([, , kind, options]) => {
    const classes = (typeof kind === "object" ? kind : options)?.classes;
    return (typeof kind !== "string" || kind.startsWith("walk/")) && (classes?.includes("w") ?? true);
  }));
  const nearest = ([x = 0, , z = 0]: readonly number[]): number => {
    let best = streets[0]!, gap = Infinity;
    for (const node of streets) {
      const d = (nodes[node]![0]! - x) ** 2 + (nodes[node]![2]! - z) ** 2;
      if (d < gap) { gap = d; best = node; }
    }
    return best;
  };
  const stops: Stop[] = streets.length ? Object.entries(session.transitStopPoses).flatMap(([line, poses]) => {
    const edges = new Set((session.transitEdgeStops as Record<string, string[]> | undefined)?.[line]);
    return (services[line]?.stops ?? []).flatMap(({ id }, index) => {
      const pose = poses[id];
      return pose && !edges.has(id) ? [{ line, id, index, node: nearest(pose), pose }] : [];
    });
  }) : [];
  const speed = world.actors?.[[...steered].find((id) => world.actors?.[id]) ?? ""]?.walk_speed;
  if (!stops.length || typeof speed !== "number") return;
  const walkTicks = (length: number): number => length / speed / tickSeconds;
  const near = new Map<string, Map<Stop, number>>();
  const stopsNear = (place: string): Map<Stop, number> => {
    let found = near.get(place);
    if (found) return found;
    near.set(place, found = new Map());
    const at = world.places?.[place]?.at;
    if (typeof at === "number") for (const stop of stops) {
      const ticks = walkTicks(graph.length(at, stop.node));
      if (ticks * tickSeconds <= LONGEST_STOP_WALK_SECONDS) found.set(stop, ticks);
    }
    return found;
  };
  /** From one stop of a line's round to another, without the wait for the vehicle. */
  const between = (line: string, board: number, alight: number): number => {
    const round = services[line]!.stops, leg = (at: number): number => round[at]!.travel_ticks ?? 0;
    let ticks = leg(board);
    for (let at = (board + 1) % round.length; at !== alight; at = (at + 1) % round.length) ticks += (round[at]!.dwell_ticks ?? 0) + leg(at);
    return ticks;
  };
  /** Half the time between two vehicles of a line. */
  const wait = (line: string): number => lineLoop(services[line]) / Math.max(1, fleet.get(line) ?? 0) / 2;
  /** The lines worth taking between two places, each by its quickest ride, side of the street included. */
  const ridesOf = (from: string, to: string): Ride[] => {
    const best = new Map<string, Ride>(), sum = (ride: Ride): number => ride.access + wait(ride.line) + ride.travel + ride.exit;
    for (const [board, walk] of stopsNear(from)) for (const [alight, exit] of stopsNear(to)) {
      const { line } = board, mode = services[line]!.mode;
      if (alight.line !== line || alight.node === board.node) continue;
      const platform = mode === "train" || mode === "subway" ? STATION_ACCESS_SECONDS / tickSeconds : 0;
      const ride: Ride = { line, board, alight, platform, access: walk + platform, travel: between(line, board.index, alight.index), exit };
      const known = best.get(line);
      if (!known || sum(ride) < sum(known)) best.set(line, ride);
    }
    const a = world.places?.[from]?.at, b = world.places?.[to]?.at;
    const feet = typeof a === "number" && typeof b === "number" ? walkTicks(graph.length(a, b)) : Infinity;
    const quickest = Math.min(...[...best.values()].map(sum));
    return [...best.values()].filter((ride) => sum(ride) < feet && sum(ride) <= quickest * WORTH_KNOWING);
  };
  const spot = (id: string, place: string): number | undefined =>
    (world.presence?.[id] === place ? network.foot_starts?.[id] : undefined) ?? network.foot_places?.[id]?.[place];
  const bays = new Map<string, number>(), taken = new Map<Stop, number>();
  /** Where one person waits: an own spot beside the stop, so nobody waits in another's way. */
  const bay = (stop: Stop, id: string): number => {
    const key = stop.line + "/" + stop.id + "/" + id, known = bays.get(key);
    if (known !== undefined) return known;
    const slot = taken.get(stop) ?? 0, [x = 0, y = 0, z = 0] = nodes[stop.node]!;
    taken.set(stop, slot + 1);
    const dx = stop.pose[0]! - x, dz = stop.pose[2]! - z, far = Math.hypot(dx, dz), room = WAITING_ROOM * residentScale;
    const [fx, fz] = far > 1e-3 ? [dx / far, dz / far] : [1, 0], side = (slot % 2 ? -1 : 1) * Math.ceil(slot / 2) * room;
    const node = nodes.push([x + fx * room - fz * side, y, z + fz * room + fx * side, 0]) - 1, section = "walk/entry/" + stop.line + "/" + stop.id;
    links.push([stop.node, node, section], [node, stop.node, section]);
    bays.set(key, node);
    return node;
  };
  /** A walk takes as long as the longest way among those who walk it, so nobody has to run. */
  const ticksOf = (shared: readonly number[], own: ReadonlyMap<string, readonly number[]>, walk: unknown, extra = 0): number =>
    Math.max(walk ? 1 : 0, Math.ceil(walkTicks(Math.max(...[shared, ...own.values()].map((path) => total(legLengths(path, nodes))))) + extra));
  world.routes ??= {};
  for (const { from, to, people } of legs.values()) for (const ride of ridesOf(from, to)) {
    const { line, board, alight } = ride, out = new Map<string, number[]>(), on = new Map<string, number[]>();
    for (const id of people) {
      const start = spot(id, from), end = spot(id, to);
      const way = start === undefined ? undefined : graph.path(start, board.node);
      const rest = end === undefined ? undefined : graph.path(alight.node, end);
      if (way) out.set(id, [...way, bay(board, id)]);
      if (rest) on.set(id, rest);
    }
    const shared = graph.path(world.places![from]!.at as number, board.node) ?? [], back = graph.path(alight.node, world.places![to]!.at as number) ?? [];
    const access = course(shared, out, nodes), exit = course(back, on, nodes);
    world.routes["ride-" + line.slice("line-".length) + "-" + from + "-" + to] = {
      from, to, mode: services[line]!.mode ?? "bus", direction: "one_way", travel_ticks: Math.max(1, Math.round(ride.travel)),
      ride: { line, board: board.id, alight: alight.id, access_ticks: ticksOf(shared, out, access, ride.platform), exit_ticks: ticksOf(back, on, exit),
        ...(access && { access }), ...(exit && { exit }) },
    };
  }
}
