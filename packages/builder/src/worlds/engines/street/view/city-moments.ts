// The moments a city tour can show, found in the live frame alone: riders getting on and off at a stop, people together
// in a cafe, someone on a bus or tram, someone on the way to work, and a vehicle full of riders heading to a stop where
// they can change. Nothing here keeps time, draws chance or places anyone: each moment names a body the frame carries.
import { normalizeLiveFrame, type LiveAgent } from "../../../core/index.ts";

/** A moment of the city, or a step of one person's day the tour follows (city-tour-cast.ts): at home before they leave,
 * on foot, waiting at a stop, at work once they arrive. A followed person's ride and cafe talk keep the city's kinds. */
export type MomentKind = "board" | "chat" | "ride" | "commute" | "journey" | LifeKind;
export type LifeKind = "home" | "walk" | "wait" | "arrive" | "work";

/** What the camera shows: a named person or a vehicle it follows, or a still spot on the ground (a stop) it holds on.
 * `span` widens the shot past the follow's own, so the crowd round the subject shows too. */
export interface MomentSubject {
  type: "agent" | "vehicle" | "spot"; id: string; name: string; vehicleId?: string;
  at?: readonly [number, number]; span?: number;
}

export interface Moment {
  kind: MomentKind;
  /** The same moment found again in a later frame has the same key. */
  key: string;
  caption: string;
  subject: MomentSubject;
  score: number;
  /** The stop it happens at, by id: where a boarding's vehicle comes in, the change a journey rides toward. */
  stop?: string;
  /** The vehicle it is about, by id, when the shot opens on something else (the stop where someone named waits). */
  vehicle?: string;
  /** Where people are together, by place id, who (the pair the shot names first) and whether they talk. */
  place?: string;
  people?: readonly string[];
  talking?: boolean;
  /** The person whose day this step belongs to, when the tour follows someone. */
  who?: string;
}

/** A person as the tour names them: where they work and live, their role, the story the design tells of them and the trips
 * of their day (`departure` "HH:MM"). */
export interface MomentPerson {
  name: string; work?: string | null | undefined; child?: boolean;
  role?: string | undefined; story?: string | undefined; home?: string | undefined;
  trips?: readonly { departure: string; from: string; to: string; mode: string; minutes?: number | undefined }[] | undefined;
}

/** What the finder knows of the city besides the frame: names for people, places, lines and stops. */
export interface MomentWorld {
  person(id: string): MomentPerson | undefined;
  place(id: string): { name: string; use?: string | undefined } | undefined;
  line(service: string): { label: string; mode: string } | undefined;
  stop(service: string, stop: string): string | undefined;
  /** A stop past the edge of the map: a train bound there leaves town. */
  edge(service: string, stop: string): boolean;
  /** The next `count` stop ids of a vehicle heading to `nextStop`, `nextStop` first. */
  stopsAhead(service: string, nextStop: string, count: number): string[];
  /** The first of the next `within` stops of a vehicle heading to `nextStop` that another line also calls at, by name. */
  transferAhead(service: string, nextStop: string, within?: number): string | undefined;
  /** Whether the view draws this vehicle now; one it does not (a live train behind the timetable trains) is never seen. */
  drawn?(vehicleId: string): boolean;
  /** Where a line's stop stands on the ground plan (world x and z). */
  stopAt?(service: string, stop: string): readonly [number, number] | undefined;
  /** Where a transfer hub (a place people wait at) stands on the ground plan. */
  hubAt?(place: string): readonly [number, number] | undefined;
  /** What `b` is to `a` in a word ("partner", "family", "colleague"), when the design ties them. */
  tie?(a: string, b: string): string | undefined;
}

/** A vehicle as the live frame reports it. */
export interface MomentVehicle {
  id: string; mode: string; service: string; stop?: string | undefined; nextStop?: string | undefined;
  boarding: number; alighting: number; riders: readonly string[]; underground: boolean;
  /** Out of sight: underground, or not drawn by the view. */
  hidden: boolean;
  /** Where it is on the ground plan (world x and z), and how far along the way to its next stop (0 to 1). */
  x: number; z: number; progress: number;
}

const RAIL = new Set(["train", "subway", "rail"]);
const STREET_RIDES = new Set(["tram", "bus", "ferry"]);
const EATING = new Set(["cafe", "restaurant", "bar", "pub", "bakery", "canteen", "coffee", "food"]);
const HOW: Readonly<Record<string, string>> = { walk: "walks", bicycle: "cycles", bike: "cycles", cycle: "cycles", car: "drives", drive: "drives", taxi: "takes a taxi" };
const text = (v: unknown): string | undefined => (typeof v === "string" && v ? v : undefined);
const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) ? Math.max(0, v) : 0);
const firstName = (name: string): string => name.split(/\s+/)[0] || name;
export const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** The public vehicles of a frame with their stop, counts and riders. */
/** A number of riders as a person would say it, and the verb that agrees with it: "A crowd gets", "A few people get". */
export function crowd(count: number, plural: string, single: string): string {
  if (count >= 50) return "A crowd " + single;
  if (count >= 15) return "Dozens of people " + plural;
  if (count >= 6) return "Several people " + plural;
  if (count >= 3) return "A few people " + plural;
  return count === 2 ? "Two people " + plural : "Someone " + single;
}
const others = (count: number): string => count >= 50 ? " with a crowd" : count >= 15 ? " with dozens of others" : count >= 3 ? " with a few others" : "";

export function frameVehicles(frame: unknown, world?: Pick<MomentWorld, "drawn">): MomentVehicle[] {
  const list = frame && typeof frame === "object" ? (frame as { vehicles?: unknown }).vehicles : undefined;
  const out: MomentVehicle[] = [];
  for (const raw of Array.isArray(list) ? list : []) {
    const v = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
    const id = text(v["id"]), service = text(v["service"]), mode = text(v["mode"]);
    if (!id || !service || !mode) continue;
    const at = Array.isArray(v["at"]) ? v["at"] : [];
    const riders = Array.isArray(v["passengers"]) ? v["passengers"].filter((p): p is string => typeof p === "string") : [];
    const underground = typeof at[1] === "number" && at[1] < -0.5;
    out.push({ id, mode, service, stop: text(v["stop"]), nextStop: text(v["nextStop"]), boarding: count(v["boarding"]),
      alighting: count(v["alighting"]), riders, underground, hidden: underground || world?.drawn?.(id) === false,
      x: typeof at[0] === "number" ? at[0] : NaN, z: typeof at[2] === "number" ? at[2] : NaN,
      progress: typeof v["progress"] === "number" ? v["progress"] : NaN });
  }
  return out;
}

/** The vehicle a rider is on, if any. */
export const riderVehicle = (vehicles: readonly MomentVehicle[], rider: string): MomentVehicle | undefined =>
  vehicles.find(v => v.riders.includes(rider));

const lineLabel = (world: MomentWorld, v: { service: string; mode: string }): string =>
  world.line(v.service)?.label ?? "the " + (v.mode === "subway" ? "metro" : v.mode);

// How much wider than the follow's own shot each subject is framed: a vehicle with the street round it, a stop with its
// platform and the vehicle standing at it, a person with the people near them.
const SPAN = { vehicle: 1.9, spot: 2.1, agent: 1.35 } as const;

export const vehicleSubject = (world: MomentWorld, v: MomentVehicle): MomentSubject =>
  ({ type: "vehicle", id: v.id, vehicleId: v.id, name: lineLabel(world, v), span: SPAN.vehicle });

export const agentSubject = (id: string, name: string): MomentSubject => ({ type: "agent", id, name, span: SPAN.agent });

/** A line's stop, held still. With the vehicle `v` standing there, midway between it and the stop's own place, so both
 * show; without a place on the ground (`at`) there is nothing to hold on. */
export function stopSubject(world: MomentWorld, service: string, stop: string, v?: MomentVehicle): MomentSubject {
  const pose = world.stopAt?.(service, stop), here = v && Number.isFinite(v.x) && Number.isFinite(v.z) ? [v.x, v.z] as const : undefined;
  const at = pose && here ? [(pose[0] + here[0]) / 2, (pose[1] + here[1]) / 2] as const : pose ?? here;
  return { type: "spot", id: "stop/" + service + "/" + stop, name: world.stop(service, stop) ?? stop, span: SPAN.spot, ...(at && { at }) };
}

/** A plain line for what a named person is doing now, or nothing while they stay put. */
export function agentCaption(agent: LiveAgent, world: MomentWorld): string | undefined {
  const person = world.person(agent.id);
  if (!person || !agent.moving) return undefined;
  const name = firstName(person.name), to = agent.to ? world.place(agent.to)?.name : undefined;
  const toWork = !!agent.to && agent.to === person.work, goal = person.child ? "school" : "work";
  const service = agent.service;
  if (agent.stage && service) {
    const line = lineLabel(world, { service, mode: agent.mode ?? "tram" });
    const board = agent.board ? world.stop(service, agent.board) : undefined, alight = agent.alight ? world.stop(service, agent.alight) : undefined;
    if (agent.stage === "waiting") return name + " waits for " + line + (board ? " at " + board : "");
    if (agent.stage === "riding") return name + " rides " + line + (alight ? " to " + alight : "") + (toWork ? " on the way to " + goal : "");
    if (agent.stage === "access") return name + " walks to " + line + (board ? " at " + board : "");
    return name + " gets off and walks on" + (toWork ? " to " + goal + (to ? " at " + to : "") : to ? " to " + to : "");
  }
  const how = HOW[agent.mode ?? ""] ?? "heads";
  if (toWork) return name + " " + how + " to " + goal + (to ? " at " + to : "");
  return name + " " + how + (to ? " to " + to : " across town");
}

/** Named people the frame shows getting on a vehicle at its stop, or just off it there, by first name. */
export function namedAt(v: MomentVehicle, stop: string, agents: readonly LiveAgent[], world: MomentWorld): { on: string[]; off: string[] } {
  const on: string[] = [], off: string[] = [];
  for (const a of agents) {
    const name = world.person(a.id)?.name;
    if (!name || a.service !== v.service) continue;
    if ((a.stage === "waiting" && a.board === stop) || (a.stage === "riding" && a.vehicleId === v.id && a.board === stop)) on.push(firstName(name));
    else if (a.stage === "egress" && a.alight === stop && (a.stageProgress ?? 0) < 0.3) off.push(firstName(name));
  }
  return { on, off };
}

// A vehicle on its way to a stop, early enough that the camera lands before it gets there: what it carries and who waits.
function boardings(vehicles: readonly MomentVehicle[], agents: readonly LiveAgent[], world: MomentWorld): Moment[] {
  const out: Moment[] = [];
  for (const v of vehicles) {
    // Far enough ahead that the camera lands while the vehicle is still on its way: the stop after the next one, or for
    // a train (a long run between few stations) the next one, early on that run. Never through the edge of the map.
    if (v.stop || v.hidden || !v.nextStop || world.edge(v.service, v.nextStop)) continue;
    const target = RAIL.has(v.mode) ? (v.progress < 0.25 ? v.nextStop : undefined) : world.stopsAhead(v.service, v.nextStop, 2)[1];
    if (!target || world.edge(v.service, target)) continue;
    const stop = world.stop(v.service, target), waiting = stop ? namedAt(v, target, agents, world).on : [];
    if (!stop || (v.riders.length < 8 && !waiting.length)) continue;
    const line = lineLabel(world, v), spot = stopSubject(world, v.service, target);
    // Someone named waits there: the shot opens on them at the stop, and the vehicle comes into it.
    out.push({ kind: "board", key: "board/" + v.id + "/" + target, stop: target, vehicle: v.id, subject: waiting[0] && spot.at ? spot : vehicleSubject(world, v),
      caption: waiting[0] ? waiting[0] + " waits for " + line + " at " + stop : capital(line) + " is coming into " + stop,
      score: v.riders.length * (RAIL.has(v.mode) ? 4 : 1) + waiting.length * 200 });
  }
  return out;
}

/** What happened at a stop, in words: a named person first, else the larger half of the swap. */
export function stopCaption(line: string, stop: string, named: { on: string[]; off: string[] }, off: number, on: number): string {
  if (named.on[0]) return named.on[0] + " gets on " + line + " at " + stop + others(on - 1);
  if (named.off[0]) return named.off[0] + " gets off " + line + " at " + stop + others(off - 1);
  return off >= on ? crowd(off, "get off ", "gets off ") + line + " at " + stop : crowd(on, "get on ", "gets on ") + line + " at " + stop;
}

function chats(agents: readonly LiveAgent[], world: MomentWorld, spoke: ReadonlySet<string>): Moment[] {
  const together = new Map<string, LiveAgent[]>();
  for (const agent of agents) {
    const place = !agent.moving && agent.place ? world.place(agent.place) : undefined;
    if (!place || !EATING.has(place.use ?? "") || !world.person(agent.id) || !agent.place) continue;
    together.set(agent.place, [...(together.get(agent.place) ?? []), agent]);
  }
  const out: Moment[] = [];
  for (const [placeId, here] of together) {
    if (here.length < 2) continue;
    const talking = here.filter(a => spoke.has(a.id));
    // Speakers first, then guests before the staff who work there.
    const pair = [...here].sort((a, b) => Number(spoke.has(b.id)) - Number(spoke.has(a.id)) ||
      Number(world.person(a.id)?.work === placeId) - Number(world.person(b.id)?.work === placeId)).slice(0, 2);
    const [a, b] = pair.map(p => firstName(world.person(p.id)?.name ?? p.id));
    const name = world.place(placeId)?.name ?? "a cafe";
    out.push({ kind: "chat", key: "chat/" + placeId + "/" + pair.map(p => p.id).join("+"), place: placeId, people: pair.map(p => p.id), talking: talking.length > 0,
      caption: (talking.length ? a + " and " + b + " talk at " : a + " and " + b + " are together at ") + name,
      subject: agentSubject(pair[0]!.id, world.person(pair[0]!.id)?.name ?? pair[0]!.id),
      score: here.length + talking.length * 10 });
  }
  return out;
}

function travellers(agents: readonly LiveAgent[], world: MomentWorld): Moment[] {
  const out: Moment[] = [];
  for (const agent of agents) {
    const person = world.person(agent.id), caption = agentCaption(agent, world);
    if (!person || !caption) continue;
    const subject = agentSubject(agent.id, person.name);
    const toWork = !!agent.to && agent.to === person.work;
    if (agent.stage && agent.stage !== "egress" && STREET_RIDES.has(agent.mode ?? ""))
      out.push({ kind: "ride", key: "ride/" + agent.id + "/" + (agent.departedAt ?? agent.from), caption, subject, score: 4 + Number(toWork) });
    else if (toWork && !agent.stage)
      out.push({ kind: "commute", key: "commute/" + agent.id + "/" + (agent.departedAt ?? agent.from), caption, subject, score: 2 + ((agent.progress ?? 0) < 0.6 ? 1 : 0) });
  }
  return out;
}

function journeys(vehicles: readonly MomentVehicle[], agents: readonly LiveAgent[], world: MomentWorld): Moment[] {
  const out: Moment[] = [];
  for (const v of vehicles) {
    if (v.hidden || v.riders.length < 2 || !v.nextStop || world.edge(v.service, v.nextStop) || (v.stop && world.edge(v.service, v.stop))) continue;
    const station = world.transferAhead(v.service, v.nextStop);
    if (!station) continue;
    const change = world.stopsAhead(v.service, v.nextStop, 2).find(id => world.stop(v.service, id) === station);
    const rider = agents.find(a => a.vehicleId === v.id && world.person(a.id)), aboard = rider && firstName(world.person(rider.id)?.name ?? "");
    out.push({ kind: "journey", key: "journey/" + v.id + "/" + v.nextStop, subject: vehicleSubject(world, v), ...(change && { stop: change }),
      // Trains first: their riders change to the street's trams and buses, which the camera can follow.
      // and a stop before the change, so the camera is there before the riders get off.
      score: (RAIL.has(v.mode) ? 12 : 1) + Math.min(5, v.riders.length / 20) + (world.stop(v.service, v.nextStop) === station ? 0 : 3),
      caption: (aboard ? aboard + " rides " + lineLabel(world, v) + " toward " + station + others(v.riders.length - 1)
        : crowd(v.riders.length, "ride ", "rides ") + lineLabel(world, v) + " toward " + station) });
  }
  return out;
}

/** Every moment the frame shows now, best first within each kind. `spoke` holds people heard speaking lately. */
export function findMoments(frame: unknown, world: MomentWorld, spoke: ReadonlySet<string> = new Set()): Moment[] {
  const agents = normalizeLiveFrame(frame)?.agents ?? [], vehicles = frameVehicles(frame, world);
  return [...boardings(vehicles, agents, world), ...chats(agents, world, spoke), ...travellers(agents, world), ...journeys(vehicles, agents, world)]
    .sort((a, b) => b.score - a.score);
}
