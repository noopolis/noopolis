import type { WakeParts } from "@noopolis/model";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import { physicalContext, recentExperience, visitPlan } from "./society-continuity.ts";
import type { HeardLine } from "./society-world-types.ts";
import type { World, WorldEntry } from "./society-world.ts";

export const VERBS = ["read", "say", "go", "leave", "wait", "use", "hand", "take"] as const;
export type Verb = (typeof VERBS)[number];

const EFFECTS: Record<Verb, readonly string[]> = {
  say: ["say", "phone", "post"], use: ["used", "bank", "balance", "dress", "pick"],
  go: ["spot", "go", "leave", "board", "wait"], leave: ["leave"], wait: ["wait"],
  hand: ["hand", "return-item", "leave-item"], take: ["take", "pick", "used"], read: [],
};

/** Context logs (health, cognition, notifications) are never proof that a tool succeeded. */
export function outcomeOf(verb: Verb, ownEvents: readonly WorldEntry[]) {
  return verb === "read" || ownEvents.some(e => EFFECTS[verb].includes(e.kind));
}

export function turnOutcome(recent: readonly WorldEntry[], reply: string) {
  const verbs = recent.filter(e => e.kind === "verb");
  if (!verbs.length) return reply ? "no-action" : "empty";
  if (verbs.some(e => e.ok === true && e.verb !== "wait")) return "acted";
  return verbs.some(e => e.ok === true) ? "wait" : "refused";
}

/** Never evict directed lines to fit the ambient context budget. Retain a question during a long action. */
export function audibleFor(world: World, id: string, minute: number) {
  const unread = world.of(id).heard.filter(e => !e.read && e.band !== "gist");
  const directed = unread.filter(e => e.called || /[?¿？]/u.test(e.text));
  const fresh = unread.filter(e => !directed.includes(e) && (minute - e.minute + 1440) % 1440 <= 2);
  const chosen = new Set([...directed, ...fresh.slice(-4)]);
  return { selected: unread.filter(e => chosen.has(e)) };
}

/** The deliberator gets the same physical affordances as the decision. No off-site inventory. */
export function groundedSituation(parts: WakeParts, world: World, spec: AgentMindSpec, view: WorldView) {
  const { id } = spec;
  const hasPhone = world.of(id).items.some(item => /phone/i.test(item.label));
  const contacts = hasPhone ? [...world.handles].filter(([agent]) => agent !== id && spec.knows?.includes(agent)).map(([, handle]) => "@" + handle) : [];
  const past = recentExperience(world, id, view.minute);
  const atHome = world.placeOf(id)?.kind === "home";
  const reachable = atHome ? world.targets(id).fields["take.item"]?.filter(item => item !== "none") : [];
  const pickups = atHome ? (reachable?.length ? "Within reach to take now: " + reachable.join(", ") + "."
    : "Nothing is laid out or held out for you to take.") : "";
  const context = [physicalContext(world, id, view), pickups, hasPhone ? "" : "You have no phone with you.", visitPlan(world, spec, view).cue, ...world.workInSight(id).notes, past ? "Recent actions and words, including what others told you: " + past : ""].filter(Boolean);
  parts.news.push(...context);
  return [parts.where, ...context, parts.people.length ? "Visible: " + parts.people.join(", ") + "." : "",
    parts.things.length ? "Available here: " + parts.things.join(", ") + "." : "",
    parts.exits.length ? "Exits: " + parts.exits.join(", ") + "." : "",
    contacts.length ? "Phone contacts: " + contacts.join(", ") + "." : "",
    view.where(id).moving ? "Already travelling. Wait for arrival before acting at the destination." : "",
  ].filter(Boolean).join(" ");
}

/** Keep the choice to listen, act or elaborate with the person. Never insert, trim or prescribe a line. */
export function conversationCue(selected: readonly Pick<HeardLine, "called" | "band" | "minute" | "text">[], minute: number) {
  const last = selected.at(-1);
  if (!last || last.band !== "clear" || !last.called || (minute - last.minute + 1440) % 1440 > 1) return "";
  return /[?¿？]/u.test(last.text)
    ? "Answer as you would in person. Often just the missing detail is enough. Explain if it matters."
    : "A quick reaction can be a single word or sound. If the action speaks for itself, just do it. Let a finished exchange end.";
}
