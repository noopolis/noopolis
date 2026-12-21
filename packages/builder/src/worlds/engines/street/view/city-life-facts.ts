// What a chapter about one step of a followed person's day tells (city-tour-cast.ts): who they are the first time the
// tour meets them (their work, where they live, who they are to someone met before), what they do now and where they are
// heading, joined to the chapter before it: the same person goes on, someone met earlier comes back, or the story cuts
// to someone new. The storyteller gets the same facts (city-story-voice.ts).
import type { LiveAgent } from "../../../core/index.ts";
import type { Moment, MomentPerson, MomentWorld } from "./city-moments.ts";
import type { StepKind } from "./city-tour-cast.ts";

/** How a chapter about a followed person joins the story: who the tour has met, and whom the chapter before was about. */
export interface LifeLink {
  city: string; index: number; clock?: { sentence: string } | undefined;
  met?: ReadonlySet<string> | undefined; previous?: string | undefined;
  /** Time went by fast since the chapter before. */
  later?: boolean | undefined;
}
export interface LifeFacts { title: string; facts: string[]; authored: string }

const first = (name: string): string => name.split(/\s+/)[0] || name;
const article = (word: string): string => (/^[aeiou]/i.test(word) ? "an " : "a ") + word.toLowerCase();
// The story's own first sentence about a person, if the design tells one.
const storyLine = (person: MomentPerson): string | undefined => person.story?.match(/^[^.!?]+[.!?]/)?.[0];

// Who a person is, in one sentence: their role and where they do it.
function who(person: MomentPerson, world: MomentWorld): string | undefined {
  const work = person.work ? world.place(person.work)?.name : undefined;
  if (!person.role) return undefined;
  return person.name + " is " + article(person.role) + (work ? " at " + work : "") + ".";
}

// What the step shows, as the narration says it, and the line that invites the viewer along.
function step(kind: StepKind, moment: Moment, agent: LiveAgent | undefined, person: MomentPerson, world: MomentWorld): [string, string] {
  const name = first(person.name), to = agent?.to ? world.place(agent.to)?.name : undefined, toWork = !!agent?.to && agent.to === person.work;
  const goal = person.child ? "school" : "work", service = agent?.service;
  const line = service ? world.line(service)?.label ?? "the tram" : undefined;
  const board = service && agent?.board ? world.stop(service, agent.board) : undefined, alight = service && agent?.alight ? world.stop(service, agent.alight) : undefined;
  const here = agent?.place ? world.place(agent.place)?.name : undefined;
  switch (kind) {
    case "home": return [name + " is at home, and " + goal + " starts soon.", "Let's see the day begin."];
    case "walk": {
      const stop = !!agent?.to && world.place(agent.to)?.use === "transit";
      return [name + (agent?.mode === "bicycle" ? " cycles" : " walks") + (stop ? " to the stop at " : to ? " to " : " across town") + (to ?? "") +
        (toWork ? " for " + goal : "") + ".", agent?.mode === "bicycle" ? "Let's follow along." : "Let's walk along."];
    }
    case "wait": return [name + " waits" + (line ? " for " + line : "") + (board ?? here ? " at " + (board ?? here) : " at the stop") + ".",
      "Let's wait on the platform with " + name + "."];
    case "ride": return [name + " rides " + (line ?? "the tram") + (alight ? " toward " + alight : "") + ".", "Let's ride along."];
    case "arrive": {
      const end = to ?? (person.work ? world.place(person.work)?.name : undefined);
      return [name + (here && !agent?.moving ? " gets off at " + here + " and walks" : " walks") + " the last stretch" + (end ? " to " + end : "") + ".",
        "Let's see " + name + " get there."];
    }
    case "work": return [name + " has arrived at " + (here ?? "work") + ".", "Let's look in."];
    case "chat": {
      const other = moment.people?.[1] ? world.person(moment.people[1])?.name : undefined;
      return [name + (other ? " and " + first(other) + " are together at " : " is at ") + (here ?? "a cafe") + ".", "Let's listen in."];
    }
  }
}

// The words that join this chapter to the one before.
function lead(link: LifeLink, id: string, name: string, sentence: string): string {
  const time = link.later ? "A little later, " : "";
  if (link.index === 0 || link.previous === id) return time + sentence;
  if (link.met?.has(id)) return (time || "Meanwhile, ") + "back with " + name + ". " + sentence;
  return (time || "Meanwhile, ") + sentence.replace(/^Meet /, "meet ");
}

/** The facts and the authored narration of a step of a followed person's day, as the frame shows it now. */
export function lifeFacts(moment: Moment, agents: readonly LiveAgent[], world: MomentWorld, link: LifeLink): LifeFacts {
  const id = moment.who ?? moment.subject.id, person = world.person(id) ?? { name: moment.subject.name };
  const agent = agents.find(a => a.id === id), name = first(person.name), fresh = !link.met?.has(id);
  const [now, invite] = step(moment.kind as StepKind, moment, agent, person, world);
  // Who they are to the people met before, in the design's own words.
  const ties = [...link.met ?? []].filter(other => other !== id).flatMap(other => {
    const word = world.tie?.(other, id), them = world.person(other);
    return word && them ? [name + " is " + first(them.name) + "'s " + word + "."] : [];
  });
  const intro = fresh ? who(person, world) : undefined;
  const facts = [storyLine(person), intro, ...ties, now].filter((s): s is string => !!s);
  const opening = [link.index === 0 && "Welcome to " + link.city + ".", link.clock?.sentence].filter((s): s is string => !!s);
  // Met for the first time: who they are, then what they do; met before, the story picks up where it left them.
  const told = fresh
    ? [...opening, lead(link, id, name, "Meet " + person.name + "."), intro?.replace(person.name, name), ties[0], now, invite]
    : [...opening, lead(link, id, name, now), invite];
  return { title: person.name, facts, authored: told.filter((s): s is string => !!s).slice(0, 5).join(" ") };
}
