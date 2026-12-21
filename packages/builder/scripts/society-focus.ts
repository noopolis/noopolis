// What a person is busy with, for every line a model says for them: where their day has them now and next, and what
// the place in front of them shows (its rules, its signs and what it offers). Left with only a name and a room, a small
// model drifts into free association; with the job, the moment and the room it talks about the work at hand.
import { clockTime } from "@noopolis/model";
import { placeName, type AgentMindSpec, type WorldView } from "./society-bodies.ts";
import type { WorldEntry, WorldPlace } from "./society-world.ts";

/** The rule that keeps talk on the matter at hand: work, role and the moment first, a little small talk allowed. */
export const FOCUS = "Talk like people in the middle of their day: mostly about what you are doing here and now: your job and duties if you work"
  + " here, else what brought you here, and your schedule. A little small talk now and then is fine. Keep to real, concrete things: no daydreams,"
  + " fantasies, made-up wonders or poetry.";

/** A place on a schedule by name; an organization's shared room ("org/common") is its common room. */
const stop = (view: Pick<WorldView, "places">, id: string): string => placeName(view, id) + (id.endsWith("/common") ? " common room" : "");

/** Minutes ahead a next stop is worth naming: further off, people only recite it. */
const SOON = 60;

/** Where the person's planned day has them now and where it takes them next within SOON minutes, or nothing without a
 * planned day. */
export function nowDoing(spec: Pick<AgentMindSpec, "day">, view: Pick<WorldView, "minute" | "places">): string {
  const day = [...spec.day ?? []].sort((a, b) => a.at - b.at);
  if (!day.length) return "";
  const current = day.filter((leg) => leg.at <= view.minute).at(-1), next = day.find((leg) => leg.at > view.minute && leg.at - view.minute <= SOON);
  return [
    current ? "Your schedule has you at " + stop(view, current.to) + " since " + clockTime(current.at) + "."
      : "Your planned day has not started yet.",
    next ? "Next on your schedule, at " + clockTime(next.at) + ": " + stop(view, next.to) + "." : "",
  ].filter(Boolean).join(" ");
}

/** What the agent's place shows it: the house rules, the signs it can read and what its things offer. */
export function placeScene(place: WorldPlace | undefined, at: { outside?: boolean | undefined; spot?: string | undefined }): string {
  if (!place) return "";
  const signs = place.setup.signs.filter((sign) => !at.outside && (sign.big || !sign.at || sign.at === at.spot)).map((sign) => sign.text);
  const offers = place.setup.things.map((thing) => thing.label + " (" + thing.actions.map((action) => action.name).join(", ") + ")").filter((text) => !text.endsWith("()"));
  return [
    place.setup.rules.trim() && "House rules: " + place.setup.rules.trim(),
    signs.length && "You can see: " + signs.join(" "),
    offers.length && "Here: " + offers.join("; ") + ".",
  ].filter(Boolean).join(" ");
}

/** The named things talk in a place can turn to: what its things make or hand out (a café's menu), each once. */
export const placeSubjects = (place: WorldPlace | undefined): string[] =>
  [...new Set((place?.setup.things ?? []).flatMap((thing) => thing.actions.map((action) => action.gives?.label ?? "")).filter(Boolean))];

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** What happened at a place after minute `since` that talk there would pick up: drinks and dishes made, ready, served or
 * handed over. `placeOf` finds where an entry's agent is when the entry names no place. */
export function placeNews(record: readonly WorldEntry[], place: string, since: number, nameOf: (id: string) => string, placeOf: (id: string) => string | undefined): string[] {
  const out: string[] = [];
  for (let i = record.length - 1; i >= 0; i -= 1) {
    const entry = record[i];
    if (!entry || entry.minute <= since) break;
    const who = entry.agent ? nameOf(entry.agent) : "";
    const at = text(entry["place"]) || (entry.agent ? placeOf(entry.agent) ?? "" : "");
    if (!who || (at !== place && at.split("/")[0] !== place)) continue;
    if (entry.kind === "served") out.push(who + " served a " + text(entry["item"]));
    else if (entry.kind === "ready") out.push(who + "'s " + text(entry["item"]) + " is ready");
    else if (entry.kind === "hand") out.push(who + " handed over a " + text(entry["item"]) + " to " + nameOf(text(entry["to"])));
    else if (entry.kind === "used" && entry["thing"]) out.push(who + " used the " + text(entry["thing"]) + ": " + text(entry["action"]));
  }
  return out.reverse();
}
