// One step of a followed person's day as a tour chapter (city-tour-cast.ts): the camera stays with them, or at a stop
// holds on the platform they wait on, and the caption says what they do as they do it. The step ends when their day moves
// on (they leave home, reach the stop, get on, get off, arrive): the caption says so, the shot lingers a moment, and the
// next step is a chapter of its own. A step that goes on past its time ends only when the tour has something else to show.
import { normalizeLiveFrame, type LiveAgent } from "../../../core/index.ts";
import { capital, type Moment, type MomentSubject, type MomentWorld } from "./city-moments.ts";
import { frameMinute, stepCaption, stepOf, stepSubject, type StepKind } from "./city-tour-cast.ts";
import type { Chapter, ChapterView } from "./city-story-chapter.ts";

// Bounds in wall-clock time at the tour's pace (city-director.ts). A wait runs until the vehicle comes and takes them.
const MAX_MS: Readonly<Record<StepKind, number>> = { home: 15000, walk: 15000, wait: 40000, ride: 18000, arrive: 15000, work: 13000, chat: 14000 };
const MIN_MS = 7000;
// How long the shot holds once the step is over: long enough to read its last line; a vehicle pulling out with them in it
// gets a little more.
const LINGER_MS = 3000, PULL_OUT_MS = 4500;
const firstName = (name: string): string => name.split(/\s+/)[0] || name;

// The words for the moment a step ends, from what the person does next.
function ending(kind: StepKind, agent: LiveAgent | undefined, next: StepKind | undefined, name: string, world: MomentWorld): string {
  const here = agent?.place ? world.place(agent.place)?.name : undefined, line = agent?.service ? world.line(agent.service)?.label : undefined;
  if (!agent) return name + " is out of sight";
  if (next === "ride") return name + " gets on " + (line ?? "board");
  if (kind === "ride") return name + " gets off" + (agent.alight && agent.service ? " at " + (world.stop(agent.service, agent.alight) ?? "the stop") : "");
  if (next === "wait") return name + " reaches the stop" + (here ? " at " + here : "");
  if (!agent.moving) return name + " arrives" + (here ? " at " + here : "");
  return kind === "home" || kind === "work" || kind === "chat" ? name + " heads out" : capital(name) + " moves on";
}

export function lifeChapter(moment: Moment, world: MomentWorld, start: number, prefix = ""): Chapter {
  const { kind: momentKind, key } = moment, kind = momentKind as StepKind, who = moment.who ?? moment.subject.id;
  const person = world.person(who), name = firstName(person?.name ?? moment.subject.name);
  let caption = prefix + moment.caption, subject: MomentSubject | null = moment.subject, endAt = Infinity, early = false;
  // Where they stood when the step began: still there when it ends, nothing new happened to say.
  let place: string | undefined, seen = false;
  const over = (now: number): boolean => now >= start + MAX_MS[kind] || (now >= endAt && (early || now >= start + MIN_MS));
  const view = (now: number): ChapterView => ({ caption, subject, done: over(now), ongoing: endAt === Infinity,
    closing: endAt !== Infinity || now >= start + MAX_MS[kind] - LINGER_MS });
  return { kind: momentKind, key, step(frame, now) {
    if (endAt !== Infinity) return view(now);
    const agents = normalizeLiveFrame(frame)?.agents ?? [], agent = agents.find(a => a.id === who), minute = frameMinute(frame);
    const step = agent && person && minute !== undefined ? stepOf(agent, person, agents, world, minute, { arrived: kind === "work", rode: kind === "arrive" || kind === "ride" }) : undefined;
    if (!seen) { seen = true; place = agent?.moving ? undefined : agent?.place; }
    // Waiting at a hub and then for the line called there is one wait.
    if (step === kind && agent && person) {
      // A wait at a hub moves to the very stop once the line is called; a ride keeps to the vehicle they are on.
      const shown = kind === "wait" || kind === "ride" ? stepSubject(kind, agent, who, person.name, world) : undefined;
      if (shown && shown.id !== subject?.id && (kind === "ride" || shown.id.startsWith("stop/"))) subject = shown;
      const line = stepCaption(kind, agent, person, world, moment.people?.[1] && world.person(moment.people[1])?.name);
      caption = line === moment.caption ? prefix + line : line;
      return view(now);
    }
    if (!(agent && !agent.moving && agent.place === place)) caption = ending(kind, agent, step, name, world);
    early = true;
    endAt = now + (kind === "wait" && step === "ride" ? PULL_OUT_MS : LINGER_MS);
    // Gone from the frame, the shot holds where it is.
    if (!agent) subject = null;
    return view(now);
  } };
}
