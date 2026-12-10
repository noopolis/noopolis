// The wake (TOOLS_DESIGN.md section 3): the only part of the prompt that changes. Its headings are fixed and print
// "none" when empty, so every turn has the same shape. It shows counts of what is new, plus the line that named the
// agent; `read` stays the one way to perceive the rest. The run and the editor's preview both print it here.
import type { Item } from "./bundle-schema.ts";
import { itemText } from "./items.ts";
import type { PlaceSetup, ThingSetup } from "./place-setup.ts";

export const WAKE_HEADINGS = ["Rules", "People", "Things", "Holding", "Reach", "New", "Exits"] as const;

export interface WakePerson { name: string; at?: string | undefined; since?: string | undefined; staff?: boolean; sitting?: boolean; offers?: string | undefined }

export interface WakeNews {
  heard: number;
  notices: number;
  posts: { network: string; count: number }[];
  messages: number;
  /** The line that named the agent, as heard. */
  called?: string | undefined;
}

export interface WakeInput {
  time: string;
  /** Where it is: a place and its kind, or the place it walks to. */
  place?: { name: string; kind?: string | undefined } | undefined;
  walkingTo?: string | undefined;
  spot?: string | undefined;
  rules: string;
  people: WakePerson[];
  things: string[];
  holding: string[];
  reach: string[];
  news: WakeNews;
  /** What `go` reaches from here: spots in this place, then places in the city. */
  spots: string[];
  places: string[];
  /** Whether `leave` steps out (to the street, off a vehicle). */
  leaveTo?: string | undefined;
  waiting?: string | undefined;
}

const list = (entries: readonly string[]): string => (entries.length ? entries.join(", ") : "none");
const plural = (n: number, one: string, many = one + "s"): string => n + " " + (n === 1 ? one : many);

/** One person in the People line: "Max (staff, next to you, holds out flat white to you)". */
export function personEntry(person: WakePerson, here: string | undefined): string {
  const notes = [
    ...(person.staff ? ["staff"] : []),
    ...(person.at && person.at === here ? ["next to you"] : person.at ? [(person.sitting ? "sitting at " : "at ") + person.at + (person.since ? " since " + person.since : "")] : []),
    ...(person.offers ? ["holds out " + person.offers + " to you"] : []),
  ];
  return person.name + (notes.length ? " (" + notes.join(", ") + ")" : "");
}

/** One thing in the Things line, with the actions `use` takes: "espresso machine at the counter (staff only): make flat white". */
export function thingEntry(thing: ThingSetup, mayStaff: boolean): string {
  const open = thing.actions.filter((action) => action.who === "anyone" || mayStaff);
  const staffOnly = thing.actions.length > 0 && thing.actions.every((action) => action.who === "staff");
  const actions = open.map((action) => action.name + (action.needs.length ? " (" + action.needs.map((need) => need.label + " " + need.count).join(", ") + ")" : ""));
  return thing.label + (thing.at ? " at the " + thing.at : "") + (staffOnly ? " (staff only)" : "") + (actions.length ? ": " + actions.join(" or ") : "");
}

/** A held item in the Holding line, with what it can do: "flat white (drink)". */
export const heldEntry = (item: Item): string => itemText(item) + (item.use ? " (" + item.use + ")" : "");

function newsLine(news: WakeNews): string {
  const parts = [
    ...(news.heard ? [plural(news.heard, "line") + " heard"] : []),
    ...(news.notices ? [plural(news.notices, "notice")] : []),
    ...news.posts.filter((post) => post.count > 0).map((post) => plural(post.count, "post") + " on " + post.network),
    ...(news.messages ? [plural(news.messages, "message") + " to your phone"] : []),
  ];
  const called = news.called ? news.called + ". " : "";
  return parts.length ? called + parts.join(", ") + ". Use read." : news.called ? news.called : "none";
}

function exitsLine(input: WakeInput): string {
  const parts = [
    ...(input.leaveTo ? ["Leave to " + input.leaveTo] : []),
    ...(input.spots.length ? ["Spots here: " + input.spots.join(", ")] : []),
    ...(input.places.length ? ["Places: " + input.places.join(", ")] : []),
  ];
  return parts.length ? parts.join(". ") + "." : "none";
}

/** The wake text, headings in fixed order. */
export function wakeText(input: WakeInput): string {
  const where = input.place
    ? "You are in " + input.place.name + (input.place.kind ? " (" + input.place.kind + ")" : "") + (input.spot ? ", at the " + input.spot : "") + "."
    : input.walkingTo ? "You are on your way to " + input.walkingTo + "." : "You are outside.";
  return [
    input.time + ". " + where + (input.waiting ? " You are waiting for " + input.waiting + "." : ""),
    "Rules: " + (input.rules.trim() || "none"),
    "People: " + list(input.people.map((person) => personEntry(person, input.spot))),
    "Things: " + list(input.things),
    "Holding: " + list(input.holding),
    "Reach: " + list(input.reach),
    "New: " + newsLine(input.news),
    "Exits: " + exitsLine(input),
    "What do you do?",
  ].join("\n");
}

/** The things of a setup as the Things line prints them for an agent who is staff or not. */
export const setupThings = (setup: PlaceSetup, staff: boolean): string[] => setup.things.map((thing) => thingEntry(thing, staff));
