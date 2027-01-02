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
  /** What happened to its money since it last woke: "Brewed paid your wage of 60." */
  notes?: string[] | undefined;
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
  /** The city's lines that board here: `go` to one boards it. */
  lines?: string[] | undefined;
  /** Whether `leave` steps out (to the street, off a vehicle). */
  leaveTo?: string | undefined;
  waiting?: string | undefined;
  /** What it wears, while the Clothing package is installed: "a sweater, trousers and boots". */
  wearing?: string | undefined;
  /** How the weather feels in those clothes outdoors: "You feel cold and wet." */
  feel?: string | undefined;
}

const plural = (n: number, one: string, many = one + "s"): string => n + " " + (n === 1 ? one : many);

/** One person in the People line: "Max (staff, next to you, holds out flat white to you)". */
export function personEntry(person: WakePerson, here: string | undefined): string {
  const loc = person.at
    ? (/^(?:passing|walking|just |right |on the |in the )/i.test(person.at)
      ? person.at
      : (person.sitting ? "sitting at " : "at ") + person.at)
    : undefined;
  const notes = [
    ...(person.staff ? ["staff"] : []),
    ...(person.at && person.at === here ? ["next to you"] : loc ? [loc + (person.since ? " since " + person.since : "")] : []),
    ...(person.offers ? ["holds out " + person.offers + " to you"] : []),
  ];
  return person.name + (notes.length ? " (" + notes.join(", ") + ")" : "");
}

/** One thing in the Things line, with the actions `use` takes: "espresso machine at the counter (staff only): make flat white". */
export function thingEntry(thing: ThingSetup, mayStaff: boolean): string {
  const open = thing.actions.filter((action) => action.who === "anyone" || mayStaff);
  const staffOnly = thing.actions.length > 0 && thing.actions.every((action) => action.who === "staff");
  const actions = open.map((action) => {
    const needs = [...action.needs.map((need) => need.label + " " + need.count), ...(action.shows ?? []).map((shown) => "show " + shown.label),
      ...(typeof action.moves?.sum === "number" ? ["pays " + action.moves.sum] : [])];
    return action.name + (needs.length ? " (" + needs.join(", ") + ")" : "");
  });
  return thing.label + (thing.at ? " at the " + thing.at : "") + (staffOnly ? " (staff only)" : "") + (actions.length ? ": " + actions.join(" or ") : "");
}

/** A held item in the Holding line, with what it can do: "flat white (drink)", "phone (check balance or ...)". */
export const heldEntry = (item: Item, actions: readonly string[] = []): string => {
  const can = [...(item.use ? [item.use] : []), ...actions];
  return itemText(item) + (can.length ? " (" + can.join(" or ") + ")" : "");
};

/** The wake's values, the shape of Daimon's `WorldWake` (daimon.world-verbs.v1): Daimon prints them in a mind run. */
export interface WakeParts {
  time: string;
  where: string;
  rules: string[];
  people: string[];
  things: string[];
  holding: string[];
  reach: string[];
  news: string[];
  exits: string[];
}

function newsEntries(news: WakeNews): string[] {
  const parts = [
    ...(news.heard ? [plural(news.heard, "line") + " heard"] : []),
    ...(news.notices ? [plural(news.notices, "notice")] : []),
    ...news.posts.filter((post) => post.count > 0).map((post) => plural(post.count, "post") + " on " + post.network),
    ...(news.messages ? [plural(news.messages, "message") + " to your phone"] : []),
  ];
  return [...(news.called ? [news.called] : []), ...news.notes ?? [], ...(parts.length ? [parts.join(", ") + ". Use read."] : [])];
}

/** What a wake shows, before it is printed. Exits name what `go` and `leave` reach: "the street (leave)", "counter (here)", "Bus line (board)". */
export function wakeParts(input: WakeInput): WakeParts {
  const where = input.place
    ? "You are in " + input.place.name + (input.place.kind ? " (" + input.place.kind + ")" : "") + (input.spot ? ", at the " + input.spot : "") + "."
    : input.walkingTo ? "You are on your way to " + input.walkingTo + "." : "You are outside.";
  return {
    time: input.time,
    where: where + (input.waiting ? " You are waiting for " + input.waiting + "." : "")
      + (input.wearing ? " You wear " + input.wearing + "." : "") + (input.feel ? " " + input.feel : ""),
    rules: input.rules.trim() ? [input.rules.trim()] : [],
    people: input.people.map((person) => personEntry(person, input.spot)),
    things: input.things,
    holding: input.holding,
    reach: input.reach,
    news: newsEntries(input.news),
    exits: [
      ...(input.leaveTo ? [input.leaveTo + " (leave)"] : []), ...input.spots.map((spot) => spot + " (here)"),
      ...(input.lines ?? []).map((line) => line + " (board)"), ...input.places,
    ],
  };
}

// Daimon's `formatWorldWake`, line for line, so the editor's preview shows what a run prints; a builder test holds the two equal.
const clean = (values: readonly string[]): string[] => values.map((value) => value.replace(/\s+/gu, " ").trim()).filter((value) => value.length > 0);
const sentence = (value: string): string => (/[.!?"]$/u.test(value) ? value : value + ".");
const listed = (values: readonly string[]): string => (clean(values).length ? sentence(clean(values).join(", ")) : "none");
const texts = (values: readonly string[]): string => (clean(values).length ? clean(values).map(sentence).join(" ") : "none");

/** A wake printed under the contract's fixed headings, closing with the question. */
export function formatWake(parts: WakeParts): string {
  const values = [texts(parts.rules), listed(parts.people), listed(parts.things), listed(parts.holding), listed(parts.reach), texts(parts.news), listed(parts.exits)];
  const opening = sentence(parts.time.trim()) + " " + sentence(parts.where.replace(/\s+/gu, " ").trim());
  return [opening, ...WAKE_HEADINGS.map((heading, index) => heading + ": " + values[index]), "What do you do?"].join("\n");
}

/** The wake text, headings in fixed order. */
export const wakeText = (input: WakeInput): string => formatWake(wakeParts(input));

/** The things of a setup as the Things line prints them for an agent who is staff or not. */
export const setupThings = (setup: PlaceSetup, staff: boolean): string[] => setup.things.map((thing) => thingEntry(thing, staff));
