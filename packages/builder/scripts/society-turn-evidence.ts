import { laidOut } from "./society-servings.ts";
import { RECENT } from "./society-recap-history.ts";
import { walkingSecondsLeft } from "./society-home-rooms.ts";
import { addressCue } from "./society-speech-delivery.ts";
import { clockReceipt } from "./society-wait-clock.ts";
import { briefEntries } from "./society-room-contacts.ts";
import { applauseInRange } from "./society-public-sound.ts";
import { APPLAUSE_CUE, SPEECH_UNDERWAY, type WakeParts, type WakeTiming } from "@noopolis/model";
import type { AgentMindSpec, BodyAction, WorldView } from "./society-bodies.ts";
import { physicalContext, recentExperience, visitPlan } from "./society-continuity.ts";
import { hasPhone } from "./society-phone.ts";
import type { HeardLine } from "./society-world-types.ts";
import type { World, WorldEntry } from "./society-world.ts";

/** A sight line is not a receipt. Only count a task cue actually included in this decision. */
export function logWake(world: World, agent: string, beat: number, text: string, presented: readonly HeardLine[], view?: WorldView, timing?: WakeTiming,
  sales: { payment: string; notice: string }[] = []) {
  const tillNotices = sales.filter(s => text.includes(s.notice)).map(s => s.payment);
  const visibleTasks = world.workInSight(agent).entries.filter(e => text.includes(e.text)).map(e => e.taskId);
  const speakingLines = text.includes(SPEECH_UNDERWAY) ? world.speech.inProgress(agent) : [];
  const sound = view && applauseInRange(view, world, agent) && text.includes(APPLAUSE_CUE)
    ? { heardApplause: (view.day ?? 0) + "/" + view.applause } : {};
  const sightIds = briefEntries(world, agent).filter(e => text.includes(e.note)).map(e => e.id);
  world.log("wake", { agent, beat, text, ...(tillNotices.length && { tillNotices }), ...(timing && { timing }), ...clockReceipt(world.of(agent), world.minute()), ...sound, sightIds, speakingLines, heardLines: presented.map(e => e.line), visibleTasks });
}

export const REVIEW_SPEECH = "Nothing said or sent yet. An earlier action in this request failed. Check its result and decide again.";

export const VERBS = ["read", "say", "go", "leave", "wait", "use", "hand", "take"] as const;
export type Verb = (typeof VERBS)[number];

const EFFECTS: Record<Verb, readonly string[]> = {
  say: ["say", "phone-draft", "phone", "post"], use: ["used", "gesture", "bank", "balance", "dress", "pick"],
  go: ["spot", "go", "leave", "board", "wait"], leave: ["leave"], wait: ["wait"],
  hand: ["hand", "return-item", "leave-item"], take: ["take", "pick", "used"], read: [],
};

// Asynchronous completion belongs to the earlier choice to type.
const currentAction = (e: WorldEntry) => e.kind !== "phone" || !e.composed;

const acts = new Set(["go", "leave", "board", "used", "gesture", "hand", "leave-item", "return-item", "take", "phone-draft", "phone", "post", "bank", "pick", "spot"]);
export function physicalTurn(own: readonly WorldEntry[]) {
  return own.some(e => currentAction(e) && acts.has(e.kind));
}

/** Context logs (health, cognition, notifications) are never proof that a tool succeeded. */
export function outcomeOf(verb: Verb, ownEvents: readonly WorldEntry[], readStatus?: string) {
  if (verb === "read") return readStatus === "content" || readStatus === "empty";
  return ownEvents.some(e => currentAction(e) && EFFECTS[verb].includes(e.kind));
}

export function turnOutcome(recent: readonly WorldEntry[], reply: string) {
  const verbs = recent.filter(e => e.kind === "verb");
  if (!verbs.length) return reply ? "no-action" : "empty";
  const actions = verbs.filter(e => e.verb !== "read");
  if (actions.some(e => e.ok === true && e.verb !== "wait" && !(e.verb === "go" && e.effect === "wait"))) return "acted";
  if (actions.some(e => e.ok === true)) return "wait";
  if (actions.length || !verbs.some(e => e.ok === true)) return "refused";
  return verbs.some(e => e.readStatus === "content") ? "observed" : "empty-read";
}

// A model can acknowledge a tool or return free text. Neither is an additional action.
// Speech and object use have already emitted their own events. Only travel and a deliberate
// wait still need to be sent to the body when this decision closes.
export function decisionReceipt(recent: readonly WorldEntry[], reply: string, trip?: BodyAction) {
  const outcome = turnOutcome(recent, reply);
  const labels: string[] = [];
  let start = 0, waited = false;
  for (const [index, event] of recent.entries()) {
    if (event.kind !== "verb") continue;
    const effects = recent.slice(start, index).filter(currentAction);
    start = index + 1;
    if (!event.ok) { labels.push("action refused"); continue; }
    const has = (kind: string) => effects.some(e => e.kind === kind);
    if (event.verb === "wait" || event.effect === "wait") { waited = true; labels.push("waits"); continue; }
    switch (event.verb) {
      case "say": labels.push(has("phone-draft") ? "starts typing" : has("phone") ? "texts" : has("post") ? "posts" : "speaks"); break;
      case "go": case "leave": labels.push(trip?.text ?? (has("leave") ? "steps out" : "moves")); break;
      case "read": labels.push(event.readStatus === "empty" ? "finds no messages" : "reads"); break;
      case "use": {
        const used = effects.find(e => e.kind === "used");
        labels.push(used?.action && used.thing ? String(used.action) + " · " + String(used.thing) : "uses an item");
        break;
      }
      case "hand": labels.push(has("leave-item") ? "puts something down" : has("return-item") ? "returns an item" : "offers an item"); break;
      case "take": labels.push("takes an item"); break;
    }
  }
  const text = labels.join(" / ") || trip?.text || (outcome === "empty" ? "empty reply" : "no action");
  const choice = trip ?? (waited ? { kind: "wait" as const, text: "waits", reason: "its own decision" } : undefined);
  return { choice, text, outcome };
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
  const phone = hasPhone(world, id);
  const contacts = phone ? [...world.handles].filter(([agent]) => agent !== id && spec.knows?.includes(agent)).map(([, handle]) => "@" + handle) : [];
  const finished = parts.news.filter(note => note.startsWith("Finished: "));
  const past = recentExperience(world, id, view.minute, audibleFor(world, id, view.minute).selected, finished);
  const atHome = world.placeOf(id)?.kind === "home";
  const walking = walkingSecondsLeft(world, id) > 0;
  const reachable = atHome ? laidOut(world, id) : [];
  const pickups = atHome ? (reachable.length ? (walking ? "In sight ahead: " : "Within reach to take now: ") + reachable.join(", ") + "."
    : "Nothing is laid out or held out for you to take.") : "";
  const paused = atHome ? world.workProgress.describe(id, world.placeOf(id)?.id ?? "", world.roomOf(id) ?? "", world.seconds()) : [];
  const ongoing = world.speech.inProgress(id).length ? SPEECH_UNDERWAY : "";
  const context = [physicalContext(world, id, view), ...briefEntries(world, id).map(e => e.note), applauseInRange(view, world, id) ? APPLAUSE_CUE : "", ongoing, pickups, ...paused, phone ? "" : "You have no phone with you.", visitPlan(world, spec, view).cue, ...world.workInSight(id).notes, past ? RECENT + past : ""].filter(Boolean);
  parts.news.push(...context);
  return [parts.where, ...finished, ...context, parts.people.length ? "Visible: " + parts.people.join(", ") + "." : "",
    parts.things.length ? (walking ? "Visible ahead: " : "Available here: ") + parts.things.join(", ") + "." : "",
    parts.exits.length ? "Exits: " + parts.exits.join(", ") + "." : "",
    contacts.length ? "Phone contacts: " + contacts.join(", ") + "." : "",
    view.where(id).moving ? "Already travelling. Wait for arrival before acting at the destination." : "",
  ].filter(Boolean).join(" ");
}

/** The same information must reach deliberation and the following decision. */
export function sensedSituation(parts: WakeParts, world: World, spec: AgentMindSpec, view: WorldView, pause = false) {
  const { selected } = audibleFor(world, spec.id, view.minute);
  const moment = pause && !selected.length && !world.speech.inProgress(spec.id).length
    ? "A moment to yourself. You can follow through on a plan, do something else or enjoy the quiet." : "";
  const situation = groundedSituation(parts, world, spec, view);
  if (moment) parts.news.push(moment);
  return {
    presentNames: parts.people.map(p => p.split(" @")[0] ?? p),
    heardLines: selected.map(e => (e.speaker ?? e.who) + ": " + e.text + addressCue(e)),
    holding: parts.holding, shopNotes: parts.things.filter(t => /reserved|behind till/i.test(t)),
    situation: moment ? situation + " " + moment : situation,
  };
}

export function spokenCue(entry: HeardLine, minute: number, place: string | undefined) {
  const earlier = (minute - entry.minute + 1440) % 1440 > 1 || entry.place !== place;
  return (earlier ? "Earlier, " : "") + (entry.speaker ?? entry.who)
    + (entry.band === "partial" ? " (partly heard)" : "") + " said: “" + entry.text + "”" + addressCue(entry);
}

export const REACTION = "In this exchange, keep it natural. ";

/** Keep the choice to listen, act or elaborate with the person. Never insert, trim or prescribe a line. */
export function conversationCue(selected: readonly Pick<HeardLine, "called" | "band" | "minute" | "text">[], minute: number) {
  const last = selected.at(-1);
  if (!last || last.band !== "clear" || !last.called || (minute - last.minute + 1440) % 1440 > 1) return "";
  return REACTION + (/[?¿？]/u.test(last.text)
    ? "For a simple question, the missing detail alone is an answer. Often just a name, yes or no, a place, a number. Give an explanation when they actually need one."
    : "For an acknowledgment or quick reaction use a single word, a sound, or just the action. Give the other person a chance to go on. Let a finished exchange end.");
}

/** A failed physical attempt is feedback, even when the same turn ended in speech.
 * Offer one chance to reconsider each kind of failure (at most two a minute). A missed
 * pickup must not mask a failed departure. Respect explicit pauses and work in progress.
 */
export function turnRecorder(
  note: (id: string, at: number, spoke: boolean, acted: boolean, waiting?: string) => void,
  wake: (id: string, reason: string, at: number) => void, seconds: (at: number) => number,
  occupied: (id: string) => boolean,
) {
  const blockedAt = new Map<string, { verb: string; at: number }[]>();
  const physical = new Set(["use", "take", "hand", "go", "leave"]);
  return (id: string, at: number, own: readonly WorldEntry[], waitingFor?: string) => {
    note(id, at, own.some(e => e.kind === "say"), physicalTurn(own), waitingFor);
    const last = own.findLast(e => e.kind === "verb" && (physical.has(String(e.verb)) || (e.verb === "wait" && e.ok === true)));
    if (last?.ok !== false || waitingFor || occupied(id) || /^You are already|^You wait/u.test(String(last.result))) return;
    const now = seconds(at), verb = String(last.verb);
    const recent = (blockedAt.get(id) ?? []).filter(e => e.at <= now && now - e.at < 60);
    if (recent.length >= 2 || recent.some(e => e.verb === verb)) return;
    blockedAt.set(id, [...recent, { verb, at: now }]);
    wake(id, "blocked action", at);
  };
}
