// The body that needs no model: mechanical rules, fixed or seeded. Every body, the LLM agent too, acts through the same few actions: go to a place, wait where it is, or talk to someone. Fixed rules are
// the world's own routine, so that body only reports it; every other body's go moves its walker.
import { clockTime, nextOpening, openAt, type BankingSettings, type CivicView, type Clothes, type Item, type OpenWindow, type Senses, type WeatherNow } from "@noopolis/model";
import { IN_WORLD } from "./in-world.ts";
import type { Riding, Transit } from "./society-transit.ts";

export type MindBody = "mechanical" | "llm";
export type MindRules = "deterministic" | "stochastic";
export type PlaceKind = "home" | "shop" | "park" | "work";

export interface MindPlace {
  id: string; name: string; kind: PlaceKind;
  /** When visitors may come, as minutes of the day (opening-hours.ts); none means any time. */
  hours?: readonly OpenWindow[];
}

export interface AgentMindSpec {
  id: string;
  name: string;
  body: MindBody;
  rules: MindRules;
  voice: boolean;
  home: string;
  /** The day its home and workplace give it: each leg's minute of the day and where it goes (whereabouts.ts). */
  day?: { at: number; to: string }[];
  /** Its household's meals at home (home-meals.ts): it is home at the kitchen table for each. */
  meals?: { kind: string; start: number; end: number }[];
  /** What it holds when the run starts; a phone reaches the internet anywhere. */
  items?: Item[];
  /** Its body's hearing: a human when unset. */
  senses?: Senses;
  /** What its bank account opens with, while Banking is installed. */
  bank?: BankingSettings;
  /** What it wears when the run starts, while the Clothing package is installed. */
  clothes?: Clothes;
  /** The people it knows by sight and name (its ties and groups), so it names them when it half hears them. */
  knows?: string[];
  /** What the person does, as the profile says ("Student"). */
  role?: string;
  /** The person's age in years, when set (used for clinical vulnerability in contagion scenes). */
  age?: number | undefined;
  /** The profile's storyline: who the person is, for its inner council. */
  story?: string;
  /** The profile's goal and instructions: what an LLM body works toward. */
  brief?: string;
  /** Where it works and what is done there, then its goal and instructions: what room talk and councils keep to. */
  duties?: string;
  /** The profile's voice (SOUL.md): how everything said by or about the agent sounds. */
  soul?: string;
  /** Its inner parts, which argue privately before it says a line aloud (`society-council.ts`). */
  parts?: { name: string; voice: string }[];
  /** A body fixed at its post (whereabouts.ts `isStationary`): it never goes anywhere, even to another spot. */
  stationary?: boolean;
}

export interface Whereabouts { sleeping?: boolean; activity?: string | undefined; place?: string; to?: string; moving: boolean; riding?: Riding | undefined }

/** What a body sees of the live world: the clock, the places and where each agent is. */
export interface WorldView {
  time: string;
  minute: number;
  /** Zero-based simulated day of the run (0 on day 1, increments across midnight). */
  day?: number | undefined;
  /** The live frame the run last observed; the world record stamps each entry with it. */
  tick?: number | undefined;
  /** Simulated seconds per tick when known (e.g. 5, 15, 60) so sensory timing scales cleanly from tick 0. */
  simSecondsPerTick?: number | undefined;
  places: readonly MindPlace[];
  where(agentId: string): Whereabouts;
  /** The city's lines, when the live world has any. */
  transit?: Transit | undefined;
  /** The weather outdoors, when the world has weather. */
  weather?: WeatherNow | undefined;
  /** The rulebook now: its sentences, who must be home and which places are shut. */
  civic?: CivicView | undefined;
}

/** A body act for the live world: walk to a place, board a line at the stop serving this place, or get off. */
export type BodyGo = { act_id: string } & ({ to: string } | { action: "board"; line: string } | { action: "leave"; to?: string });

export type BodyAction =
  | { kind: "go"; to: string; text: string; reason: string }
  | { kind: "board"; line: string; text: string; reason: string }
  | { kind: "wait"; text: string; reason: string }
  | { kind: "talk"; with: string; text: string; reason: string };

/** A stable 32-bit hash: seeded draws replay the same for the same seed. */
export const hash = (text: string): number => {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
};

/** A place's name; a room of a place ("cafe/common") goes by the place's, and one the run does not list by none. */
export const placeName = (view: Pick<WorldView, "places">, id: string | undefined): string => knownPlace(view, id) ?? "somewhere";
const knownPlace = (view: Pick<WorldView, "places">, id: string | undefined): string | undefined =>
  view.places.find((place) => place.id === id || place.id === id?.split("/")[0])?.name;

const pick = (view: WorldView, kind: PlaceKind, key: string): MindPlace | undefined => {
  const choices = view.places.filter((place) => place.kind === kind);
  return choices[hash(key) % Math.max(1, choices.length)];
};

/** Going where one already is, or setting off while on the way, is waiting. */
export function goOrWait(spec: AgentMindSpec, view: WorldView, to: string | undefined, reason: string): BodyAction {
  const here = view.where(spec.id);
  const heading = knownPlace(view, here.to);
  if (here.moving) return { kind: "wait", text: "keeps walking" + (heading ? " to " + heading : ""), reason };
  if (!to || here.place === to) return { kind: "wait", text: "stays at " + placeName(view, here.place), reason };
  return { kind: "go", to, text: "walks to " + placeName(view, to), reason };
}

// A day in four steps: stay, run an errand, stay, go home.
const routine = (spec: AgentMindSpec, view: WorldView, step: number): string | undefined =>
  [undefined, pick(view, "shop", spec.id)?.id, undefined, spec.home][step % 4];

/** Where the agent's day has it at `minute`: home before the first leg, else the last leg it set off on, each leg
 * moved by a seeded few minutes either way so seeded bodies keep the day without marching in step. */
export function plannedPlace(spec: AgentMindSpec, minute: number, seed: string): string | undefined {
  if (!spec.day?.length) return undefined;
  let place: string | undefined = spec.home || undefined;
  for (const leg of [...spec.day].sort((a, b) => a.at - b.at))
    if (minute >= leg.at + (hash(seed + "/" + spec.id + "/" + leg.at) % 21) - 10) place = leg.to;
  return place;
}

/** The rule that shuts a place now, if one does; a room of a place ("cafe/common") goes by the place's. */
export const shutBy = (view: WorldView, place: string | undefined): string | undefined =>
  place === undefined ? undefined : view.civic?.closed[place.split("/")[0] ?? place];

/** Why a visitor finds a place closed at `minute` ("closed until 06:30"), or nothing while it is open or keeps no hours. */
export function closedHours(place: Pick<MindPlace, "hours"> | undefined, minute: number): string | undefined {
  const hours = place?.hours;
  if (!hours?.length || openAt(hours, minute)) return undefined;
  const opens = nextOpening(hours, minute);
  return opens === undefined ? "closed" : "closed until " + clockTime(opens);
}

/** Where the rulebook sends a body now: home while a rule keeps it there or shuts the place it is in, else to its
 * group's meeting while one holds. */
export function ruledAction(spec: AgentMindSpec, view: WorldView): BodyAction | undefined {
  const home = view.civic?.home[spec.id];
  if (home) return goOrWait(spec, view, spec.home, "the rule " + home + " says so");
  const here = view.where(spec.id).place, shut = here === spec.home ? undefined : shutBy(view, here);
  if (shut) return goOrWait(spec, view, spec.home, placeName(view, here) + " is closed by the rule " + shut);
  // A group meeting now takes the member there, unless a rule shuts the place.
  const meet = view.civic?.meet?.[spec.id];
  return meet && !shutBy(view, meet.place) ? goOrWait(spec, view, meet.place, meet.text) : undefined;
}

/** The world's fixed routine, as it walks the agent, or a seeded body's day (a little early or late) or seeded draw,
 * which replays the same for the same seed, kept within the rulebook: home while a rule says so, and never into a
 * place a rule shuts. */
export function mechanicalAction(spec: AgentMindSpec, view: WorldView, beat: number, seed: string): BodyAction {
  const turn = Math.floor(beat / 4);
  if (spec.rules === "deterministic") return goOrWait(spec, view, undefined, "the routine says so");
  const ruled = ruledAction(spec, view);
  if (ruled) return ruled;
  const meal = spec.home ? spec.meals?.find((each) => view.minute >= each.start && view.minute < each.end) : undefined;
  if (meal) return goOrWait(spec, view, spec.home, "it is " + meal.kind + " at home");
  const planned = spec.day?.length;
  const to = planned ? plannedPlace(spec, view.minute, seed) : routine(spec, view, hash(seed + "/" + spec.id + "/" + turn) % 4), shut = shutBy(view, to);
  if (shut) return { kind: "wait", text: "stays at " + placeName(view, view.where(spec.id).place) + ": " + placeName(view, to) + " is closed", reason: "the rule " + shut + " says so" };
  // A drawn errand keeps the shop's hours; a planned day already keeps them, and staff open up early.
  const closed = planned ? undefined : closedHours(view.places.find((place) => place.id === to), view.minute);
  if (closed) return { kind: "wait", text: "stays at " + placeName(view, view.where(spec.id).place) + ": " + placeName(view, to) + " is " + closed, reason: "it keeps its opening hours" };
  return goOrWait(spec, view, to, planned ? "its day says so" : "the seeded rules drew it");
}

/** What the narrator is told about one action: the time, who, where they were and what they did, in world words only. */
export const narratorPrompt = (time: string, spec: Pick<AgentMindSpec, "name" | "role">, from: string, action: Pick<BodyAction, "text">): string =>
  ["Time: " + time, "Who: " + spec.name + (spec.role ? ", " + spec.role : ""), "At: " + from, "Did: " + spec.name + " " + action.text].join("\n");

/** The narrator's system prompt for one agent's actions, told in that agent's voice when its profile sets one. */
export const narratorSystem = (spec: Pick<AgentMindSpec, "soul">): string =>
  "You narrate a city. Say in one short line, under 20 words, what the person just did, using the time and places given. No preamble. " + IN_WORLD
  + voiceRule(spec, "Narrate in this voice");

/** The agent's voice as a prompt rule after `lead`, or nothing when its profile sets none. */
export const voiceRule = (spec: Pick<AgentMindSpec, "soul">, lead = "Speak in your own voice"): string =>
  spec.soul?.trim() ? "\n\n" + lead + ":\n" + spec.soul.trim() : "";

/** An LLM body's system prompt: who it is, its ties/inner tensions, what its profile asks, how it acts and speaks. */
export const bodyPrompt = (spec: Pick<AgentMindSpec, "name" | "role" | "brief" | "story" | "parts" | "soul">, contacts: string): string =>
  "You are " + spec.name + (spec.role ? ", " + spec.role : "") + ", living in a city."
  + (spec.brief ? " " + spec.brief : "")
  + (spec.story ? " Background: " + spec.story : "")
  + (spec.parts?.length ? " Inner tensions shaping how you feel and choose: " + spec.parts.map((p) => p.name + " (" + p.voice + ")").join(" ") : "")
  + " You are a real human being living through this ordinary day—not an assistant, announcer, or script—with a real body, moods, habits, and ties to the people around you."
  + " Your job, your duties and your schedule come first: what you do and say should move them on."
  + " Each wake tells you where you are: the rules, the people, the things, what you hold, what you reach and what is new."
  + " Act with your verbs: read what is new, say things (aloud, to an @name, or on a network or phone), go to a place or a spot,"
  + " leave, wait, use a thing's actions, hand things to someone next to you, take what is held out to you."
  + " To perform a task, use the listed verb with the exact target and action names."
  + " You are completely autonomous: move (`go`), buy/use things (`use`), hand items (`hand`, or `hand` with `to: 'door'`/`'here'` to leave groceries or items down), phone people (`say` with `on: 'phone'`), talk aloud (`say`), or stay quietly busy (`wait`) whenever it genuinely makes sense for your day. When you make mate, check your balance, walk to another flat, or hand something over, actually call the verb instead of only talking about it—and never mention missing spots or engine mechanics."
  + " You do NOT have to reply to every remark: real people let casual comments, 'thanks', 'deal', or jokes land in comfortable silence while eating, cooking, reading, or working—just call `wait` when nothing needs saying."
  + " When you speak aloud, sound like a real messy human at home or in the neighborhood: short, casual, one natural thought at a time, reacting to what just happened."
  + " Call `say` at most once per wake so the other person can actually answer. Never start a reply by echoing or parroting the previous speaker's words back to them (never 'Flour, yeah', 'Not the green one, okay', 'After the mate, fine', 'Sit.')—jump straight into your own fresh reaction, answer, or next move."
  + " Never repeat what you or another person here just answered, and if you push back or complain, leave it hanging instead of caving in the same turn."
  + " Drop jokes after a beat or two instead of punning forever, skip stiff 'Yes, please' or 'Thank you for asking' with family, treat personal habits as subtle tendencies rather than catchphrases, use natural everyday English suited to Buenos Aires ('Mom'/'Mamá', 'call me', 'cookies', 'math'—avoid Britishisms like 'Mum', 'ring me', 'biscuit', or calling family 'love'), and never recite prices, card receipts, store rules, or disclaimers like 'I cannot confirm from here' unless directly asked."
  + (contacts ? " Contacts around the city: " + contacts + "." : "")
  + " Address people aloud only when they are here. When nobody else is in the room with you, do not call say aloud—just act with go/use/read/wait or phone someone."
  + " Use the phone to reach someone elsewhere (never text someone who is standing in the same room with you). Keep what matters in memory. End with one line saying what you do." + voiceRule(spec)
