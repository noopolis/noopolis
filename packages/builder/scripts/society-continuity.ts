import { clockTime, spotDistance, reachOf } from "@noopolis/model";
import type { AgentMindSpec, WorldView } from "./society-bodies.ts";
import type { World, WorldEntry } from "./society-world.ts";

const agreement = /\b(?:I['’]ll|we['’]ll|I(?: am|['’]m) going to|agreed|promise|deal|I won['’]t|we won['’]t|let['’]s)\b/i;
const ago = (minute: number, then: number) => (minute - then + 1440) % 1440;

/** A short literal record of one's own choices. Never infer an agreement from somebody else's speech. */
function episodicNote(world: World, e: WorldEntry): string {
  const where = typeof e.place === "string" ? world.places.get(e.place)?.name : undefined;
  const at = where ? " at " + where : "";
  switch (e.kind) {
    case "leave-item": return "left " + String(e.item) + at + (e.spot ? " (" + String(e.spot) + ")" : "");
    case "take": return "took " + String(e.item) + (typeof e.from === "string" ? " from " + world.nameOf(e.from) : at);
    case "hand": {
      const receipt = world.record.findLast(r => r.kind === "take" && r.from === e.agent && r.transferId && r.transferId === e.transferId);
      const receiver = typeof e.to === "string" ? world.nameOf(e.to) : "";
      if (receipt) return receiver + " took " + String(e.item) + " from you";
      const pending = world.offers.some(o => o.transferId && o.transferId === e.transferId);
      return "offered " + String(e.item) + " to " + receiver + (pending ? " (still held out)" : " (not taken)");
    }
    case "verb": {
      if (e.ok !== false || typeof e.result !== "string") return "";
      const params = e.params && typeof e.params === "object" ? e.params as Record<string, unknown> : {};
      const what = String(params.item ?? params.thing ?? params.to ?? "").slice(0, 45);
      if (e.verb === "take" && what) return "couldn't get " + what + at + ". " + e.result.slice(0, 90);
      return "unsuccessful " + String(e.verb) + " " + what + " — " + e.result.slice(0, 90);
    }
    case "bank": return /pay basket/i.test(String(e.action)) ? "paid for " + String(e.item || "shopping") + at : "";
    case "poured": return "poured " + String(e.item) + at;
    case "phone": return typeof e.to === "string" ? "texted " + world.nameOf(e.to) + " “" + String(e.text).slice(0, 120) + "”" : "";
    case "arrive": return e.tick > 0 ? "arrived" + at : "";
    case "task_end": return e.status === "completed" && /unpack|cook|make |wash hands/.test(String(e.action))
      ? "finished " + String(e.action) + at : "";
    default: return "";
  }
}

/** Re-anchor across long pauses, changes of room, and compressed model history. Common to both clients. */
export function recentExperience(world: World, id: string, minute: number) {
  const record = world.record;
  const physical: string[] = [], remarks: string[] = [];
  for (let i = record.length - 1; i >= 0 && (physical.length < 5 || remarks.length < 2); i--) {
    const e = record[i];
    if (!e || ago(minute, e.minute) > 60) break;
    if (e.agent !== id) continue;
    const text = episodicNote(world, e);
    if (text && physical.length < 5) physical.push(e.time + " " + text);
    if (e.kind === "say" && typeof e.text === "string" && agreement.test(e.text) && remarks.length < 2) {
      remarks.push(e.time + " you said “" + e.text.slice(0, 145) + "”");
    }
  }
  // Retain replies as attributed speech. A refusal, later reversal or suggestion is never an executed action.
  const heard = world.of(id).heard.filter(entry => {
    const age = ago(minute, entry.minute);
    return entry.read && entry.called && entry.band === "clear" && age > 0 && age <= 60
      && (agreement.test(entry.text) || /\b(?:no|don['’]t|won['’]t|instead|anyway|still|already|please|remember|forget)\b/i.test(entry.text));
  }).slice(-2).map(e => clockTime(e.minute) + " " + (e.speaker ?? e.who) + " said to you “" + e.text.slice(0, 145) + "”");
  const passing = world.of(id).heard.findLast(e => e.read && e.band === "clear" && e.place.startsWith("passing:")
    && ago(minute, e.minute) <= 5 && world.placeOf(id));
  const encounter = passing ? [clockTime(passing.minute) + " you heard " + (passing.speaker ?? passing.who) + " on the "
    + passing.place.slice(8) + " say “" + passing.text.slice(0, 120) + "”"] : [];
  return [...physical.reverse(), ...remarks.reverse(), ...heard, ...encounter].join(" | ");
}

/** Estimates an ordinary conversational range from visible geometry. It reveals no listener's private hearing data. */
export function physicalContext(world: World, id: string, view: WorldView) {
  const here = view.where(id);
  if (here.moving) {
    const target = here.to && world.places.get(here.to)?.name;
    return "Already walking" + (target ? " to " + target : "") + ". A pause in conversation lets the trip continue. Choose go only to change route.";
  }
  const place = world.placeOf(id);
  if (!place) return "";
  const spot = world.of(id).spot ?? world.roomOf(id);
  const hot = place.kind === "home" && world.roomOf(id) === "kitchen" && world.homeProps.kettleNote(place.id, world.homeMinute())
    ? world.homeProps.drink(place.id) : undefined;
  const near: string[] = [], far: string[] = [];
  for (const other of world.state.keys()) {
    if (id === other || !world.inSight(id, other) || world.sleeping(other)) continue;
    const close = place.kind === "home" ? world.nextTo(id, other)
      : spotDistance(world.earshot(id), world.earshot(other)) <= reachOf("normal", 1, place.setup.quiet);
    (close ? near : far).push(world.nameOf(other));
  }
  return [
    spot ? "Here: " + spot + "." : "",
    hot ? "There is hot " + hot + " in the kettle. To pass someone a cup, use kettle / pour cup first. Only a filled cup in your hands can be handed over." : "",
    far.length ? "Farther away: " + far.join(", ") + ". Ordinary speech might not reach them." : "",
    near.length ? "In talking range: " + near.join(", ") + "." : "No awake person within ordinary talking range.",
  ].filter(Boolean).join(" ");
}

/** Report plans and actual trips side by side. A trip that really happened early can satisfy a later reminder.
 * Only a matching departure followed by arrival counts. Initial placement and rerouting do not. */
export function visitPlan(world: World, spec: AgentMindSpec, view: WorldView) {
  const plan = [...spec.day ?? []].sort((a, b) => a.at - b.at);
  const reached = new Map<number, string>();
  const visits: WorldEntry[] = [];
  if (!plan.length) return { reached, cue: "" };
  for (let i = world.record.length - 1; i >= 0; --i) {
    const e = world.record[i];
    if (!e || e.minute > view.minute || e.kind === "session") break;
    if (e.agent === spec.id && (e.kind === "go" || e.kind === "arrive")) visits.push(e);
  }
  let departed: WorldEntry | undefined;
  for (const e of visits.reverse()) {
    if (e.kind === "go") { departed = e; continue; }
    if (departed && departed.place === e.place) {
      const minute = departed.minute;
      const leg = plan.filter(l => l.to === e.place && !reached.has(l.at) && Math.abs(l.at - minute) <= 60)
        .sort((a, b) => Math.abs(a.at - minute) - Math.abs(b.at - minute))[0];
      if (leg) reached.set(leg.at, e.time);
    }
    departed = undefined;
  }
  const stops = plan.filter(l => Math.abs(l.at - view.minute) <= 60).map(l => {
    const name = world.places.get(l.to)?.name ?? l.to;
    const actual = reached.get(l.at);
    const status = actual ? "already reached at " + actual : view.where(spec.id).to === l.to ? "on the way" : "planned";
    return clockTime(l.at) + " " + name + " (" + status + ")";
  });
  return { reached, cue: stops.length ? "Your itinerary, subject to change. " + stops.join(" → ") + "." : "" };
}
