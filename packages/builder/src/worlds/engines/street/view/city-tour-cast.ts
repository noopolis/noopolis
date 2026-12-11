// The people a city tour follows and the steps of their day it can show. The cast is two or three of the design's people
// whose next hour holds the most: a trip across town by tram or bus, a trip to work, a cafe they sit in with someone, and
// a tie to someone already in the cast (a partner, a colleague). Each frame then says which step of their day each one is
// in: at home about to leave, on foot, waiting at a stop, riding, walking the last stretch, arrived at work, or talking
// in a cafe. Nothing here keeps time or chooses a chapter (city-tour-plot.ts); it reads the design and the frame.
import { normalizeLiveFrame, type LiveAgent } from "../../../core/index.ts";
import { agentCaption, agentSubject, stopSubject, type LifeKind, type Moment, type MomentKind, type MomentPerson,
  type MomentSubject, type MomentWorld } from "./city-moments.ts";

/** The kinds of step a followed person's day is told in: their own, and a ride and a cafe chat as the city tells them. */
export type StepKind = LifeKind | Extract<MomentKind, "ride" | "chat">;

const TRANSIT = /tram|bus|metro|subway|train|ferry/i;
const EATING = new Set(["cafe", "restaurant", "bar", "pub", "bakery", "canteen", "coffee", "food"]);
// How long before a trip leaves its person counts as getting ready at home, how late a person may still leave on it (the
// world starts a walk at the door a few minutes after the plan), and how far ahead the cast is chosen.
export const HOME_LEAD = 4, LATE = 12;
const HORIZON = 50, CAST = 3;
const firstName = (name: string): string => name.split(/\s+/)[0] || name;

/** A clock "HH:MM" in minutes of the day. */
export const minuteOf = (clock: string): number => {
  const [h = 0, m = 0] = clock.split(":").map(Number);
  return h * 60 + m;
};

/** The minute of the day a frame shows, if it says. */
export function frameMinute(frame: unknown): number | undefined {
  const live = normalizeLiveFrame(frame);
  return live?.localMinute ?? live?.daylight?.minute;
}

/** Minutes from `minute` until a person's next trip leaves; Infinity with none left today. */
export function nextDeparture(person: MomentPerson | undefined, minute: number): number {
  let best = Infinity;
  for (const trip of person?.trips ?? []) {
    const wait = minuteOf(trip.departure) - minute;
    if (wait >= 0 && wait < best) best = wait;
  }
  return best;
}

// Whether the agent sits in an eating place with someone else there.
function company(agent: LiveAgent, agents: readonly LiveAgent[], world: MomentWorld): LiveAgent | undefined {
  const place = !agent.moving && agent.place ? world.place(agent.place) : undefined;
  if (!place || !EATING.has(place.use ?? "")) return undefined;
  return agents.find(a => a.id !== agent.id && !a.moving && a.place === agent.place && world.person(a.id));
}

/** The trip a person is due to set out on from where they are now: leaving within `HOME_LEAD` minutes, or due within the
 *  last `LATE`. */
export function dueTrip(person: MomentPerson, place: string | undefined, minute: number): NonNullable<MomentPerson["trips"]>[number] | undefined {
  return person.trips?.find(trip => {
    const wait = minuteOf(trip.departure) - minute;
    return trip.from === place && wait <= HOME_LEAD && wait >= -LATE;
  });
}

/** Whether a person missed a trip: it was due from where they still stand more than `LATE` minutes ago, within the hour. */
export function missed(person: MomentPerson, agent: LiveAgent | undefined, minute: number): boolean {
  return !!agent && !agent.moving && !!person.trips?.some(trip => {
    const late = minute - minuteOf(trip.departure);
    return trip.from === agent.place && late > LATE && late < 60;
  });
}

/** How much a person's next `HORIZON` minutes hold for the tour, from their trips and where the frame shows them. */
export function dayScore(id: string, agent: LiveAgent | undefined, agents: readonly LiveAgent[], world: MomentWorld, minute: number): number {
  const person = world.person(id);
  if (!person) return 0;
  let score = 0;
  for (const trip of person.trips ?? []) {
    const wait = minuteOf(trip.departure) - minute;
    if (wait < -(trip.minutes ?? 20) || wait > HORIZON) continue;
    // Across town by tram or bus is a trip of many steps; to work it ends somewhere to look in on.
    score += 2 + (TRANSIT.test(trip.mode) ? 4 : 0) + ((trip.minutes ?? 0) >= 20 ? 3 : 0) + (trip.to === person.work ? 2 : 0) +
      2 * (1 - Math.max(0, wait) / HORIZON);
  }
  if (agent?.stage) score += 5;
  if (agent && company(agent, agents, world)) score += 6;
  return person.child ? score / 2 : score;
}

/** Two or three people with the most to show in the next hour, best first; someone tied to one already chosen counts more,
 *  so the story can say who they are to each other. Someone sitting in a cafe with company comes first, so the story has
 *  a place where people talk as well as people on their way. */
export function pickCast(ids: readonly string[], frame: unknown, world: MomentWorld, size = CAST, cast: string[] = []): string[] {
  const minute = frameMinute(frame);
  if (minute === undefined) return [];
  const agents = normalizeLiveFrame(frame)?.agents ?? [], byId = new Map(agents.map(a => [a.id, a]));
  const scored = ids.filter(id => !missed(world.person(id) ?? { name: id }, byId.get(id), minute)).map(id => ({ id, score: dayScore(id, byId.get(id), agents, world, minute) })).filter(c => c.score > 0);
  const social = scored.filter(c => { const a = byId.get(c.id); return !!a && !!company(a, agents, world); }).sort((a, b) => b.score - a.score)[0];
  if (social && !cast.length) cast.push(social.id);
  while (cast.length < size) {
    const tied = (id: string): number => cast.some(other => world.tie?.(id, other)) ? 4 : 0;
    const best = scored.filter(c => !cast.includes(c.id)).sort((a, b) => b.score + tied(b.id) - a.score - tied(a.id))[0];
    if (!best) break;
    cast.push(best.id);
  }
  return cast;
}

/** What the tour has seen of a person since it last told a step at work: on their way, and aboard a vehicle. */
export interface StepSeen { arrived?: boolean; rode?: boolean }

/** Which step of their day the frame shows a person in, or none (asleep, at work for hours, nothing to tell). Standing at
 *  a stop is a wait on the way out and the start of the last stretch once they `rode` there. */
export function stepOf(agent: LiveAgent, person: MomentPerson, agents: readonly LiveAgent[], world: MomentWorld, minute: number,
  { arrived = false, rode = false }: StepSeen = {}): StepKind | undefined {
  if (agent.moving) {
    if (agent.stage === "waiting") return "wait";
    if (agent.stage === "riding") return "ride";
    if (agent.stage === "egress") return "arrive";
    if (agent.stage) return "walk";
    // From a stop to somewhere that is not one is the last stretch; between two stops it is a change on foot.
    const transit = (place: string | undefined): boolean => !!place && world.place(place)?.use === "transit";
    return transit(agent.from) && !transit(agent.to) ? "arrive" : "walk";
  }
  if (!agent.place) return undefined;
  if (world.place(agent.place)?.use === "transit") return rode ? "arrive" : "wait";
  if (company(agent, agents, world)) return "chat";
  if (agent.place === person.home && dueTrip(person, agent.place, minute)) return "home";
  if (agent.place === person.work && arrived) return "work";
  return undefined;
}

// The spot a waiting person is shown at: their stop on the line they wait for, else the hub they stand at.
function waitSpot(agent: LiveAgent, world: MomentWorld): MomentSubject | undefined {
  if (agent.service && agent.board) {
    const spot = stopSubject(world, agent.service, agent.board);
    if (spot.at) return spot;
  }
  const at = agent.place ? world.hubAt?.(agent.place) : undefined, name = agent.place ? world.place(agent.place)?.name : undefined;
  return at && agent.place ? { type: "spot", id: "hub/" + agent.place, name: name ?? agent.place, span: 2.1, at } : undefined;
}

// The vehicle a person rides, seen from the street: the camera rides alongside it rather than among the seats.
function rideSubject(agent: LiveAgent, world: MomentWorld): MomentSubject | undefined {
  const id = typeof agent.vehicleId === "string" ? agent.vehicleId : undefined;
  if (!id || !agent.service) return undefined;
  return { type: "vehicle", id, vehicleId: id, name: world.line(agent.service)?.label ?? "the tram", span: 1.9 };
}

/** The subject a step is shown on: the stop a person waits at, the vehicle they ride, or the person. */
export function stepSubject(kind: StepKind, agent: LiveAgent, id: string, name: string, world: MomentWorld): MomentSubject | undefined {
  return kind === "wait" ? waitSpot(agent, world) : kind === "ride" ? rideSubject(agent, world) ?? agentSubject(id, name) : agentSubject(id, name);
}

/** Whether a person is on their way: moving, or standing at a stop between two legs. */
export const onTheWay = (agent: LiveAgent | undefined, world: MomentWorld): boolean =>
  !!agent && (agent.moving || (!!agent.place && world.place(agent.place)?.use === "transit"));

/** What a step shows now, in words. */
export function stepCaption(kind: StepKind, agent: LiveAgent, person: MomentPerson, world: MomentWorld, with_?: string): string {
  const name = firstName(person.name), here = agent.place ? world.place(agent.place)?.name : undefined;
  if (kind === "home") return name + " gets ready to leave home";
  if (kind === "work") return name + " is at work" + (here ? " at " + here : "");
  if (kind === "chat") return name + (with_ ? " and " + firstName(with_) + " are together at " : " is at ") + (here ?? "a cafe");
  if (kind === "wait" && !agent.moving) return name + " waits at " + (here ?? "the stop");
  if (kind === "arrive" && !agent.moving) return name + " gets off at " + (here ?? "the stop");
  return agentCaption(agent, world) ?? name + " is on the way";
}

/** The step of a cast member's day the frame shows, as a moment the tour can tell; `seen` as in `stepOf`. */
export function castStep(id: string, frame: unknown, world: MomentWorld, seen: StepSeen = {}): Moment | undefined {
  const person = world.person(id), minute = frameMinute(frame), agents = normalizeLiveFrame(frame)?.agents ?? [];
  const agent = agents.find(a => a.id === id);
  if (!person || !agent || agent.offstage || minute === undefined) return undefined;
  const kind = stepOf(agent, person, agents, world, minute, seen);
  if (!kind) return undefined;
  const other = kind === "chat" ? company(agent, agents, world) : undefined, partner = other && world.person(other.id)?.name;
  const subject = stepSubject(kind, agent, id, person.name, world);
  if (!subject) return undefined;
  // A step is told once: the trip it belongs to, or the place it happens in, names it. A wait is the stop it happens at,
  // before and after the line is called.
  const key = "life/" + id + "/" + kind + "/" + (kind === "wait" ? agent.from ?? agent.place : agent.moving ? agent.departedAt ?? agent.from : agent.place);
  return { kind, key, who: id, subject, caption: stepCaption(kind, agent, person, world, partner), score: 0,
    ...(agent.board && { stop: agent.board }),
    ...(other && agent.place && { place: agent.place, people: [id, other.id], talking: false }) };
}
