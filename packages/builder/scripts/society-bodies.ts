// The body that needs no model: mechanical rules, fixed or seeded. Every body, the LLM agent too, acts through the same few actions: go to a place, wait where it is, or talk to someone. Fixed rules are
// the world's own routine, so that body only reports it; every other body's go moves its walker.
import { clockTime, nextOpening, openAt, type BankingSettings, type CivicView, type Clothes, type Item, type OpenWindow, type ParentContact, type PersonalTie, type Senses, type WeatherNow } from "@noopolis/model";
import { IN_WORLD } from "./in-world.ts";
import type { Riding, Transit } from "./society-transit.ts";

export type MindBody = "mechanical" | "llm";
export type MindRules = "deterministic" | "stochastic";
export type PlaceKind = "home" | "shop" | "park" | "work";

export interface MindPlace {
  id: string; name: string; kind: PlaceKind;
  /** Shared building cluster id when multiple places sit in one multi-floor apartment block. */
  building?: string | undefined;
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
  day?: { at: number; to: string; by?: string }[];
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
  /** Its own ties as the design states them: kind, strength 1 to 5 when rated, note and direction. */
  ties?: readonly PersonalTie[];
  /** A few words for its character, as the profile lists them. */
  traits?: readonly string[];
  /** What it wants, in the profile's own words. Private: nobody else gets it, and it stays out of the world log. */
  goal?: string;
  /** Explicit parent ties with any titles supplied by the profile. */
  parents?: ParentContact[];
  /** "he" or "she" for the closest family, where the design itself says it. The family knows it. */
  pronouns?: Readonly<Record<string, "he" | "she">>;
  /** The saved record of this private life as the world holds it, before any check. */
  life?: unknown;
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

/** Where the other body is, seen by the walker: at its side, a step ahead or behind on the same way, or going past. */
export type EncounterRelation = "together" | "ahead" | "behind" | "passing";
export interface NearbyEncounter {
  id: string;
  where: string;
  relation?: EncounterRelation | undefined;
  distanceM?: number | undefined;
}

export interface Whereabouts {
  sleeping?: boolean; activity?: string | undefined; place?: string; from?: string; to?: string; progress?: number; moving: boolean;
  /** Current 3D vertical elevation (scene units), used for cross-floor stairwell rendezvous. */
  y?: number | undefined;
  riding?: Riding | undefined;
  nearby?: readonly NearbyEncounter[] | undefined;
}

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
  /** Exact monotonic simulated seconds elapsed since day 0 00:00 (live browser clock). */
  simTimeSec?: number | undefined;
  /** Live playback speed is display metadata. Schedule attention using the simulated clock. */
  simRate?: number | undefined;
  places: readonly MindPlace[];
  where(agentId: string): Whereabouts;
  /** The city's lines, when the live world has any. */
  transit?: Transit | undefined;
  /** The weather outdoors, when the world has weather. */
  weather?: WeatherNow | undefined;
  applause?: string | undefined;
  /** The rulebook now: its sentences, who must be home and which places are shut. */
  civic?: CivicView | undefined;
}

/** A body act for the live world: walk to a place, maybe with others setting out too, board a line at the stop serving this place, or get off. */
export type BodyGo = { act_id: string } & ({ to: string; with?: string[]; replan?: true } | { action: "board"; line: string; stop?: string } | { action: "leave"; to?: string });

export type BodyAction =
  | { kind: "go"; to: string; with?: string[]; text: string; reason: string }
  | { kind: "board"; line: string; stop?: string; text: string; reason: string }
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

// A constrained endpoint chooses a single verb. Keep the person's entire
// profile, but leave multi-call instructions to native tool sessions.
const singleAction =
  " Choose your next step from what you know here. Attend to your own needs, commitments and schedule."
  + " Check results. Saying you will do something leaves it to be done. An offer stays with its owner until taken."
  + " Act with objects in reach. Move to another room or shelf to see it. Use go with @name to travel together. At a shop take puts goods in your basket. Pay at checkout."
  + " Silence is ordinary. Wait to keep working or let a conversation end. If you have something to say, use your own age, language and relationship to the listener. Default to everyday English."
  + " Speak only to people here. Text a distant contact. Put only spoken words in speech, with names as you would say them."
  + " Familiar people often leave things unsaid. A fragment can be enough. Bring up your own concerns as they occur to you.";

type Person = Pick<AgentMindSpec, "name" | "age" | "role" | "brief" | "story" | "parts" | "soul">;

/** Keep the profile, private tensions, voice and contacts in both modes. */
export const bodyPrompt = (spec: Person, contacts: string, systemHint = "", structured = false): string =>
  "You are " + spec.name + (structured && spec.age !== undefined ? ", age " + spec.age : "") + (spec.role ? ", " + spec.role : "") + ", living in a city."
  + (spec.brief ? " " + spec.brief : "")
  + (spec.story ? " Background: " + spec.story : "")
  + (spec.parts?.length ? " Inner tensions: " + spec.parts.map((p) => p.name + " (" + p.voice + ")").join(" ") : "")
  + (systemHint ? " " + systemHint : "")
  + (structured ? singleAction : nativeActions)
  + (contacts ? " Contacts around the city: " + contacts + "." : "")
  + (structured ? "" : " Address people aloud only when they are here. Alone in a room, never call say aloud. Act with go/use/wait or text someone elsewhere.")
  + voiceRule(spec);

const nativeActions =
  " You are a real person living this day, not an assistant or script."
  + " Your job, duties and schedule take priority when they are due. Plans can change. Check what you have already done, what you actually hold, and what you agreed to. A finished errand stays finished unless something changes."
  + " Rely on what you can see or remember. When one person is meant, address them with to, even family. If unsure where something is, look or ask. A scene detail does not mean an item can be picked up. An offer stays with the giver until the other person takes it."
  + " With familiar people, leave shared context unsaid. Ordinary talk has lots of fragments and pauses. React to one thing. A tiny answer can stand alone. Tell a story or explain at length when it matters. If an activity needs time, you can talk while it continues. A promise, a pending task or an offer still needs follow-through before you can count it as done."
  + " Each wake tells you where you are (or what just changed here). Act with your verbs: read what is new, say things (aloud, to an @name, on a network, or on:'phone' with text only, no attachments), go, leave, wait, use (exact thing/action names), hand (or to:'door' to set items down), take. New speech, signs, texts, and Agora posts already appear directly in each wake. Only call read to check older history."
  + " Combine verbs in one turn if needed (e.g. hand + say, or say + go); calling say, wait, or go finishes your turn. Every spoken line MUST call say (never write speech as plain text without calling say). Inside say(text), write ONLY the exact words spoken out loud. Never narrate your own movements, gestures, sipping, chewing, or looks (use go/use/hand/take for physical actions)."
  + " You do NOT have to reply to every remark. Call wait() with no `for` for ordinary quiet pauses, or wait(for: ...) only when genuinely waiting for a person or event."
  + " At home take only what is offered or left in reach. Hearing about an item does not put it there. If you cannot find it, ask, improvise with something you have or move on. Speak about your surroundings in your own words."
  + " At home, normal speech carries within the same room, including the areas of an open studio. To talk to someone in a separate room, walk there first with go(to: room) or wait quietly. Never shout across closed bathroom or bedroom doors for casual chat. Never speak aloud to someone listed as asleep."
  + " Inside your home, room objects (kettle, stove, fridge, sink, shower, bed, book, tv, sofa) work via use in their room; use(thing: 'bed', action: 'sleep') when ready to sleep or nap. Treat morning/evening habit cues as natural impulses you may follow or skip."
  + " On waking up, act like a real sleepy person: stretch, use the bathroom, walk to the kitchen for coffee/mate, a quiet 'morning' once you see each other, or silence. Never announce your day's errands out loud to an empty room, and never launch into arguments or interrogations the moment someone wakes up; let ordinary morning life unfold first."
  + " While walking, if you bump into a neighbor on the stairs, hallway, or street, you can greet them aloud or keep moving if you're in a rush. To head out together with someone here, use go(to: '<place> with @name'), or go(to: 'with @name') to join them (name several to go as a group: 'with @name and @other'); you walk single file on the stairs and side by side on the street, and can chat naturally aloud along the way."
  + " Across a distance, move closer or call out with volume set to shout if you need to be heard. You can also wait or text."
  + " Inside a shop, you only see the shelves of the section you walk to (use go between sections), pick items/brands with take into your basket (or hand to 'shelf' to put something back), and pay at checkout; browse brands and prices when you have time or budget pressure, or grab your list fast if you're in a rush. Normal talk carries clearly within the same aisle, so chat naturally with neighbors there; speak up to reach across aisles."
  + " Use the everyday language of your profile and the setting, defaulting to conversational English."
  + " You already know your own home's rooms and doors. Check the clock and what actually happened since a plan was made. Keep people informed if a change affects them. Only tell them a favor is done once it is. Call `say` at most once. Let a finished exchange end. With someone you know, you can bring up something that matters to you or return to it after a pause. You can also just enjoy the quiet together. Never recite receipts, rules or missing controls. Tell time the way people do ('in a bit', 'around ten', 'back soon'), not to the minute ('09:45'), and look at a shelf or object before commenting on what is there.";
