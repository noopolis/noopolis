import { spotDistance, reachOf } from "@noopolis/model";
import type { WorldView } from "./society-bodies.ts";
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
    case "hand": return "offered " + String(e.item) + (typeof e.to === "string" ? " to " + world.nameOf(e.to) : "");
    case "bank": return /pay basket/i.test(String(e.action)) ? "paid for " + String(e.item || "shopping") + at : "";
    case "phone": return typeof e.to === "string" ? "texted " + world.nameOf(e.to) + " “" + String(e.text).slice(0, 120) + "”" : "";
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
  return [...physical.reverse(), ...remarks.reverse()].join(" | ");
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
  const near: string[] = [], far: string[] = [];
  for (const other of world.state.keys()) {
    if (id === other || world.placeOf(other) !== place || world.sleeping(other)) continue;
    const close = place.kind === "home" ? world.nextTo(id, other)
      : spotDistance(world.earshot(id), world.earshot(other)) <= reachOf("normal", 1, place.setup.quiet);
    (close ? near : far).push(world.nameOf(other));
  }
  return [
    spot ? "Here: " + spot + "." : "",
    far.length ? "Farther away: " + far.join(", ") + ". Ordinary speech might not reach them." : "",
    near.length ? "In talking range: " + near.join(", ") + "." : "No awake person within ordinary talking range.",
  ].filter(Boolean).join(" ");
}
