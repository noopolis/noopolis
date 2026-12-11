// What one chapter of a city tour tells, read from the moment and the live frame as the camera heads for it: a title
// (who or what the camera follows), the scene it opens on, the plain facts behind it (who, where, what they do, where
// they are heading) and the authored narration those facts make. A storyteller model gets the same facts
// (city-story-voice.ts); the authored narration is what the card shows when no model answers in time.
import { normalizeLiveFrame, type LiveAgent } from "../../../core/index.ts";
import { lifeFacts, type LifeLink } from "./city-life-facts.ts";
import { capital, frameVehicles, namedAt, type Moment, type MomentKind, type MomentVehicle, type MomentWorld } from "./city-moments.ts";

export interface StoryFacts {
  kind: MomentKind;
  /** Who or what the chapter follows: "Ana and Emre", "Koen Dekker", "Tram 5". */
  title: string;
  /** What the shot shows as the camera lands: the moment's own caption. */
  scene: string;
  /** Plain sentences, each true of the frame the chapter was found in. */
  facts: string[];
  /** The authored narration of the same facts: two to four sentences. */
  authored: string;
}

/** The time of day and the sky, once per part of the day. */
export interface StoryClock { part: string; sentence: string }

/** How the chapter joins the story: the first opens it, later ones follow on; for a followed person's day, who the tour
 *  met before and whom the last chapter was about (city-life-facts.ts). */
export interface StoryLink extends LifeLink { city: string; index: number; clock?: StoryClock | undefined }

const first = (name: string): string => name.split(/\s+/)[0] || name;
const both = (names: readonly string[]): string => names.length > 1 ? names.slice(0, -1).join(", ") + " and " + names.at(-1) : names[0] ?? "";
const HOW: Readonly<Record<string, string>> = { walk: "walks", bicycle: "cycles", bike: "cycles", cycle: "cycles", car: "drives", drive: "drives", taxi: "takes a taxi" };

/** A number of riders as a guide says it. */
export function riders(count: number): string {
  if (count >= 50) return "a crowd of riders";
  if (count >= 15) return "dozens of riders";
  if (count >= 6) return "several riders";
  if (count >= 3) return "a few riders";
  return count === 2 ? "two riders" : "one rider";
}

/** The clock and sky of a frame, in words: "It is 7:12 on a sunny morning." */
export function storyClock(frame: unknown): StoryClock | undefined {
  const live = normalizeLiveFrame(frame), minute = live?.localMinute ?? live?.daylight?.minute;
  if (minute === undefined) return undefined;
  const h = Math.floor(minute / 60) % 24, m = Math.floor(minute % 60);
  const part = h >= 5 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : h >= 17 && h < 21 ? "evening" : "night";
  const w = live?.weather;
  const sky = !w ? "" : w.rain >= .35 ? "rainy " : w.rain >= .05 ? "drizzly " : w.wind > .6 ? "windy " : w.cloud > .45 ? "cloudy "
    : part === "night" || w.sun < .4 ? "clear " : "sunny ";
  return { part, sentence: "It is " + h + ":" + String(m).padStart(2, "0") + " on a " + sky + part + "." };
}

// The opening words that tie a chapter to the one before; the first chapter opens the tour instead.
function lead(link: StoryLink, sentence: string): string {
  if (link.index === 0) return capital(sentence);
  return (link.index % 2 ? "Meanwhile, " : "Elsewhere in " + link.city + ", ") + sentence;
}

// Up to four sentences, the welcome and the clock first, so the last ones give way.
function told(link: StoryLink, ...sentences: (string | false | undefined)[]): string {
  const opening = [link.index === 0 && "Welcome to " + link.city + ".", link.clock?.sentence];
  return [...opening, ...sentences].filter((s): s is string => !!s).slice(0, 4).join(" ");
}

function chatFacts(moment: Moment, agents: readonly LiveAgent[], world: MomentWorld, link: StoryLink): Omit<StoryFacts, "kind" | "scene"> {
  const place = moment.place ? world.place(moment.place)?.name ?? "a cafe" : "a cafe";
  const people = (moment.people ?? []).flatMap(id => { const p = world.person(id); return p ? [{ id, ...p }] : []; });
  const names = people.map(p => first(p.name)), staff = people.filter(p => p.work === moment.place);
  const others = agents.filter(a => !a.moving && a.place === moment.place && !moment.people?.includes(a.id)).length;
  const together = both(names) + (moment.talking ? " talk at " : " are together at ") + place;
  return {
    title: both(names),
    facts: [both(people.map(p => p.name)) + " are at " + place + ".", ...staff.map(p => first(p.name) + " works at " + place + "."),
      moment.talking ? "They are talking." : "They are together, not talking right now.",
      others ? others + (others === 1 ? " other person is " : " other people are ") + "there too." : "No one else is there."],
    authored: told(link, lead(link, together + "."), staff[0] && first(staff[0].name) + " works here.",
      others > 1 && others + " other people are here too.", moment.talking ? "Let's listen in for a moment." : "Let's stay with them for a moment."),
  };
}

function travelFacts(moment: Moment, agents: readonly LiveAgent[], world: MomentWorld, link: StoryLink): Omit<StoryFacts, "kind" | "scene"> {
  const agent = agents.find(a => a.id === moment.subject.id), person = world.person(moment.subject.id);
  const full = person?.name ?? moment.subject.name, name = first(full);
  const to = agent?.to ? world.place(agent.to)?.name : undefined, toWork = !!agent?.to && agent.to === person?.work;
  const goal = person?.child ? "school" : "work", service = agent?.service;
  const line = service ? world.line(service)?.label ?? "the " + (agent?.mode ?? "tram") : undefined;
  const board = service && agent?.board ? world.stop(service, agent.board) : undefined, alight = service && agent?.alight ? world.stop(service, agent.alight) : undefined;
  const heading = to ? name + " is heading to " + to + (toWork ? ", for " + goal : "") + "." : undefined;
  const scene = moment.caption.replace(/^Meanwhile, /, "") + ".";
  const facts = [scene, !to || scene.includes(to) ? undefined : heading,
    board && line && name + " gets on " + line + " at " + board + ".", alight && line && name + " gets off " + line + " at " + alight + ".",
    person?.child && name + " is a child."].filter((s): s is string => !!s);
  let opening: string, then: string | undefined, close: string;
  if (agent?.stage === "riding" && line) {
    opening = name + " rides " + line + (alight ? " toward " + alight : "");
    then = board ? name + " got on at " + board + (to ? " and is on the way to " + to : "") + "." : heading;
    close = "Let's ride along.";
  } else if (agent?.stage === "waiting" && line) {
    opening = name + " waits for " + line + (board ? " at " + board : "");
    then = heading;
    close = "Let's wait with " + name + ".";
  } else if (agent?.stage === "access" && line) {
    opening = name + " walks to the stop" + (board ? " at " + board : "") + " to catch " + line;
    then = heading;
    close = "Let's walk along.";
  } else if (agent?.stage && line) {
    opening = name + " has just got off " + line + (alight ? " at " + alight : "");
    then = to ? name + " walks on to " + to + "." : undefined;
    close = "Let's see where " + name + " goes.";
  } else {
    const how = HOW[agent?.mode ?? ""] ?? "heads";
    opening = name + " " + how + (toWork ? " to " + goal + (to ? " at " + to : "") : to ? " to " + to : " across town");
    then = undefined;
    close = how === "walks" ? "Let's walk along for a while." : "Let's follow along for a while.";
  }
  return { title: full, facts, authored: told(link, lead(link, opening + "."), then, close) };
}

function boardFacts(moment: Moment, v: MomentVehicle | undefined, agents: readonly LiveAgent[], world: MomentWorld, link: StoryLink): Omit<StoryFacts, "kind" | "scene"> {
  const line = v ? world.line(v.service)?.label ?? "the " + v.mode : moment.subject.name;
  const target = moment.stop ?? "", stop = (v && world.stop(v.service, target)) ?? "the stop";
  const waiting = v ? namedAt(v, target, agents, world).on : [], aboard = v?.riders.length ?? 0;
  const waits = waiting.length ? both(waiting) + (waiting.length > 1 ? " wait" : " waits") + " at " + stop + "." : undefined;
  return {
    title: capital(line),
    facts: [capital(line) + " is on its way to " + stop + (aboard ? " with " + riders(aboard) + " aboard." : "."), waits ?? "",
      "We wait for it at the " + stop + " stop to see who gets on and off."].filter(Boolean),
    authored: told(link, lead(link, line + " is coming into " + stop + (aboard ? " with " + riders(aboard) + " aboard." : ".")), waits,
      "Let's watch who gets on and off."),
  };
}

function journeyFacts(moment: Moment, v: MomentVehicle | undefined, agents: readonly LiveAgent[], world: MomentWorld, link: StoryLink): Omit<StoryFacts, "kind" | "scene"> {
  const line = v ? world.line(v.service)?.label ?? "the " + v.mode : moment.subject.name;
  const station = v && moment.stop ? world.stop(v.service, moment.stop) : undefined;
  const named = v ? agents.flatMap(a => { const p = a.vehicleId === v.id ? world.person(a.id) : undefined; return p ? [first(p.name)] : []; }) : [];
  const count = v?.riders.length ?? 0, toward = station ? " toward " + station : "";
  return {
    title: capital(line),
    facts: [capital(line) + " is on its way" + (station ? " to " + station : "") + (count ? " with " + riders(count) + " aboard." : "."),
      station ? "At " + station + ", riders can change to other lines." : "", named.length ? both(named) + (named.length > 1 ? " are" : " is") + " aboard." : "",
      "We will follow riders who change there."].filter(Boolean),
    authored: told(link, lead(link, line + " heads" + toward + (count ? " with " + riders(count) + " aboard." : ".")),
      station && "At " + station + ", riders can change to other lines.",
      named[0] ? named[0] + " is one of them. Let's see if " + named[0] + " changes there." : "Let's see if any of them change there."),
  };
}

/** The facts and the authored narration of a moment as the frame shows it now. */
export function storyFacts(moment: Moment, frame: unknown, world: MomentWorld, link: StoryLink): StoryFacts {
  const agents = normalizeLiveFrame(frame)?.agents ?? [];
  const vehicle = moment.vehicle ?? moment.subject.vehicleId, v = vehicle ? frameVehicles(frame, world).find(item => item.id === vehicle) : undefined;
  const scene = moment.caption.replace(/^Meanwhile, /, "");
  const parts = moment.who ? lifeFacts(moment, agents, world, link) : moment.kind === "chat" ? chatFacts(moment, agents, world, link)
    : moment.kind === "board" ? boardFacts(moment, v, agents, world, link)
      : moment.kind === "journey" ? journeyFacts(moment, v, agents, world, link)
        : travelFacts(moment, agents, world, link);
  return { kind: moment.kind, scene, ...parts, facts: [...link.clock ? [link.clock.sentence] : [], ...parts.facts] };
}
