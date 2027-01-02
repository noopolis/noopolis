// What a person is busy with, for every line a model says for them: where their day has them now and next, and what
// the place in front of them shows (its rules, its signs and what it offers). Left with only a name and a room, a small
// model drifts into free association; with the job, the moment and the room it talks about the work at hand.
import { clockTime } from "@noopolis/model";
import { placeName, type AgentMindSpec, type WorldView } from "./society-bodies.ts";
import type { WorldEntry, WorldPlace } from "./society-world.ts";

/** The rule that keeps compact local-model talk grounded in the work at hand. */
export const FOCUS = "Talk like people in the middle of their day: mostly about what you are doing here and now: your job and duties if you work"
  + " here, else what brought you here, and your schedule. Ordinary talk about food, memories, jokes, gossip, or affection is fine too. Keep to real, concrete things: no daydreams,"
  + " fantasies, made-up wonders or poetry.";

/** Natural everyday conversation rule for frontier/endpoint teacher models (`localModel === false`). */
export const FOCUS_TEACHER = "You are a real human being living through this ordinary day, not a character performing a plot, not reciting a biography, and not an assistant."
  + " Everything around you is real: the room, the food, your body, your moods, small jokes, annoyances, and the people you live with or know."
  + " Say one natural thing at a time instead of cramming multiple topics into one speech."
  + " Ease into ordinary moments first (coffee, mate, food, the queue, small jokes, what is right in front of you) rather than dumping your biggest life worry or backstory in the first two lines."
  + " Keep to real, concrete life: no poetry, emojis, markdown, or stage directions.";

/** A place on a schedule by name; an organization's shared room ("org/common") is its common room. */
const stop = (view: Pick<WorldView, "places">, id: string): string => placeName(view, id) + (id.endsWith("/common") ? " common room" : "");

/** Minutes ahead a next stop is worth naming: further off, people only recite it. */
const SOON = 60;

const ACTIVITIES: Readonly<Record<string, string>> = {
  read: "reading a book",
  tv: "watching TV on the sofa",
  game: "playing a video game on the TV",
  sofa: "relaxing on the sofa scrolling the phone",
  meme: "showing something funny on the phone",
  laugh: "laughing at a post on the phone",
  work: "working on the laptop at the table",
  tinker: "fixing an appliance at the table",
  stove: "cooking at the stove",
  cook: "cooking dinner at the stove",
  fridge: "checking what is left in the fridge",
  sink: "washing dishes at the sink",
  eat: "eating a meal at the kitchen table",
  call: "taking a phone call by the window",
  scroll: "checking messages by the window",
  window: "looking out the window at the empty street",
  applaud: "applauding health workers from the balcony at 21:00",
  bath: "washing up in the bathroom",
};

/** Plain-English description of a resident's current home activity, or empty string when unset. */
export const activityPhrase = (activity: string | undefined): string => (activity ? ACTIVITIES[activity] ?? "" : "");

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"] as const;

/** Formats multi-day lockdown clock ("Day 2 (Thu 26 Mar), 14:20"), falling back to `time` on undated runs. */
export function dayStamp(day: number | undefined, time: string, startDate?: string): string {
  if (day === undefined && !startDate) return time;
  const d = Math.max(0, day ?? 0);
  if (startDate && /^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
    const [y = 2020, m = 1, dd = 1] = startDate.split("-").map(Number);
    const dt = new Date(Date.UTC(y, m - 1, dd + d));
    const cal = WEEKDAYS[dt.getUTCDay()] + " " + dt.getUTCDate() + " " + MONTHS[dt.getUTCMonth()];
    return "Day " + (d + 1) + " (" + cal + "), " + time;
  }
  return "Day " + (d + 1) + ", " + time;
}

/** Where the person's planned day has them now and where it takes them next within SOON minutes, plus current home activity. */
export function nowDoing(spec: Pick<AgentMindSpec, "day">, view: Pick<WorldView, "minute" | "places">, activity?: string): string {
  const day = [...spec.day ?? []].sort((a, b) => a.at - b.at);
  const current = day.filter((leg) => leg.at <= view.minute).at(-1), next = day.find((leg) => leg.at > view.minute && leg.at - view.minute <= SOON);
  const doing = activityPhrase(activity);
  return [
    doing ? "Right now you are " + doing + "." : "",
    current ? "Your schedule has you at " + stop(view, current.to) + " since " + clockTime(current.at) + "."
      : day.length ? "Your planned day has not started yet." : "",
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

const OBSERVABLE_HEALTH_NEWS = new Set(["prodrome", "symptoms", "cough", "triage", "recovered", "call_107"]);

/** What happened at a place after minute `since` (monotonic total minutes or day-wrapped) that talk there would pick up:
 * drinks and dishes made, ready, served, offered or taken, activities, and observable health events. `placeOf` finds where
 * an entry's agent is when the entry names no place. Pass monotonic `now` on multi-day runs to resolve midnight wraps. */
export function placeNews(
  record: readonly WorldEntry[],
  place: string,
  since: number,
  nameOf: (id: string) => string,
  placeOf: (id: string) => string | undefined,
  now?: number,
): string[] {
  const out: string[] = [];
  const last = record.at(-1);
  if (!last) return out;
  const ref = now ?? since;
  let day = Math.floor(Math.max(0, ref) / 1440);
  const refMod = ((ref % 1440) + 1440) % 1440;
  if (last.minute < 1440) {
    if (now !== undefined) {
      if (last.minute > refMod) day = Math.max(0, day - 1);
    } else if (refMod - last.minute > 720) {
      day += 1;
    } else if (last.minute - refMod > 720) {
      day = Math.max(0, day - 1);
    }
  }
  let prevMinute = last.minute;
  for (let i = record.length - 1; i >= 0; i -= 1) {
    const entry = record[i];
    if (!entry) break;
    let entryMinute: number;
    if (typeof entry["day"] === "number") {
      entryMinute = entry["day"] * 1440 + entry.minute;
    } else if (entry.minute >= 1440) {
      entryMinute = entry.minute;
    } else {
      if (entry.minute > prevMinute) day -= 1;
      prevMinute = entry.minute;
      entryMinute = day * 1440 + entry.minute;
    }
    if (entryMinute <= since) break;
    const who = entry.agent ? nameOf(entry.agent) : "";
    const at = text(entry["place"]) || (entry.agent ? placeOf(entry.agent) ?? "" : "");
    if (!who || (at !== place && at.split("/")[0] !== place)) continue;
    if (entry.kind === "served") out.push(who + " served a " + text(entry["item"]));
    else if (entry.kind === "ready") out.push(who + "'s " + text(entry["item"]) + " is ready");
    else if (entry.kind === "hand") out.push(who + " offered " + text(entry["item"]) + " to " + nameOf(text(entry["to"])));
    else if (entry.kind === "take" && text(entry["from"])) out.push(who + " took " + text(entry["item"]) + " from " + nameOf(text(entry["from"])));
    else if (entry.kind === "used" && entry["thing"]) out.push(who + " used the " + text(entry["thing"]) + ": " + text(entry["action"]));
    else if (entry.kind === "activity" && text(entry["text"])) out.push(text(entry["text"]));
    else if (entry.kind === "health" && OBSERVABLE_HEALTH_NEWS.has(text(entry["event"])) && text(entry["text"])) out.push(text(entry["text"]));
  }
  return out.reverse();
}
