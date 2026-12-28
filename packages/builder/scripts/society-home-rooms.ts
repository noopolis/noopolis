// Maps an agent's indoor home spot or routine activity to a physical room name ("bedroom", "bathroom", "kitchen",
// "living room") for realistic room-to-room acoustics, indoor walking, room-aware presence, and in-sight home signs.
import type { PlaceKind } from "./society-bodies.ts";

export const HOME_ROOMS = ["kitchen", "living room", "bedroom", "bathroom"] as const;
export type HomeRoom = (typeof HOME_ROOMS)[number];

const ACT_ROOM: Readonly<Record<string, HomeRoom>> = {
  sleep: "bedroom", nap: "bedroom", read: "bedroom", bedroom: "bedroom",
  bath: "bathroom", bathroom: "bathroom",
  eat: "kitchen", stove: "kitchen", fridge: "kitchen", sink: "kitchen", work: "kitchen", tinker: "kitchen", cook: "kitchen", kitchen: "kitchen",
  tv: "living room", sofa: "living room", game: "living room", meme: "living room", laugh: "living room",
  window: "living room", applaud: "living room", scroll: "living room", call: "living room", living: "living room",
};

/** Resolves a natural destination phrase ("kitchen", "the bathroom", "living") to a canonical home room name. */
export function resolveHomeRoom(input: string): HomeRoom | undefined {
  const clean = input.trim().toLowerCase().replace(/^the\s+/, "").replace(/\s+/g, " ");
  if (clean === "kitchen" || clean === "cocina") return "kitchen";
  if (clean === "living room" || clean === "living" || clean === "sofa") return "living room";
  if (clean === "bedroom" || clean === "bed" || clean === "dormitorio") return "bedroom";
  if (clean === "bathroom" || clean === "bath" || clean === "toilet" || clean === "baño") return "bathroom";
  return undefined;
}

/** Resolves an agent's physical room inside a home from sleep state, explicit spot, or live routine activity.
 * Defaults awake home residents without a specific room tag to `"living room"` so walls never fall back to 1m. */
export function homeRoomOf(placeKind: PlaceKind | undefined, spot?: string, activity?: string, sleeping?: boolean): HomeRoom | undefined {
  if (placeKind !== "home") return undefined;
  if (sleeping) return "bedroom";
  const s = (spot ?? "").toLowerCase();
  if (s) {
    if (/bed|dormitorio|child/.test(s)) return "bedroom";
    if (/bath|baño|toilet/.test(s)) return "bathroom";
    if (/living|sofa|balcony|window|desk|sewing|tv/.test(s)) return "living room";
    if (/kitchen|cocina|dining|table|stove|fridge|sink/.test(s)) return "kitchen";
  }
  return activity ? ACT_ROOM[activity] : undefined;
}

/** Other rooms inside a home that an agent can walk into using `go`. */
export function homeRoomExits(placeKind: PlaceKind | undefined, currentRoom: string | undefined): HomeRoom[] {
  return placeKind === "home" ? HOME_ROOMS.filter((room) => room !== currentRoom) : [];
}

/** True when a household sign is physically visible from `room` (e.g. fridge notes aren't read from bed or bathroom). */
export function homeSignVisible(signText: string, room: string | undefined): boolean {
  if (!room) return true;
  if (room === "bathroom") return false;
  if (room === "bedroom" && /\b(?:fridge|stove|counter|kitchen|hallway|door|living room|television)\b/i.test(signText)) return false;
  return true;
}

export interface HomePropSpec {
  label: string;
  aliases: readonly string[];
  actions: readonly string[];
  sleep?: boolean;
  caffeine?: boolean;
}

const HOME_ROOM_PROPS: Readonly<Record<HomeRoom, readonly HomePropSpec[]>> = {
  kitchen: [
    { label: "kettle", aliases: ["kettle", "mate", "thermos", "coffee maker", "coffee", "tea"], actions: ["boil water", "make mate", "make coffee", "make tea"], caffeine: true },
    { label: "stove", aliases: ["stove", "burner", "oven"], actions: ["cook", "heat food"] },
    { label: "fridge", aliases: ["fridge", "refrigerator"], actions: ["check fridge", "get snack"] },
    { label: "table", aliases: ["table", "kitchen table", "dining table", "counter"], actions: ["eat", "unpack groceries"] },
  ],
  bathroom: [
    { label: "sink", aliases: ["sink", "washbasin", "faucet", "tap", "bathroom sink"], actions: ["wash hands", "brush teeth", "wash face"] },
    { label: "shower", aliases: ["shower", "bath"], actions: ["take shower"] },
  ],
  bedroom: [
    { label: "bed", aliases: ["bed", "mattress"], actions: ["get up", "sleep", "nap", "lie down"], sleep: true },
    { label: "book", aliases: ["book", "novel", "notebook"], actions: ["read"] },
  ],
  "living room": [
    { label: "tv", aliases: ["tv", "television", "news"], actions: ["watch", "turn off"] },
    { label: "sofa", aliases: ["sofa", "couch", "chair"], actions: ["rest", "read"] },
    { label: "desk", aliases: ["desk", "laptop", "computer", "notebook"], actions: ["use laptop", "write"] },
    { label: "sewing table", aliases: ["sewing table", "sewing machine", "singer", "masks"], actions: ["sew mask", "hem"] },
    { label: "pencils", aliases: ["pencils", "sketchbook", "drawing", "crayons"], actions: ["draw", "sketch"] },
  ],
};

const normProp = (text: string): string => text.trim().toLowerCase().replace(/^the\s+/, "").replace(/\s+/g, " ");

/** Room-scoped interactive home props shown in `Things:` ONLY when an awake resident is inside that room. */
export function homeRoomThings(room: string | undefined): string[] {
  if (!room || !(room in HOME_ROOM_PROPS)) return [];
  return HOME_ROOM_PROPS[room as HomeRoom].map((prop) => prop.label + ": " + prop.actions.join(", "));
}

/** Grammar target map for room-scoped home props (used by small local browser models). */
export function homeRoomPropTargets(room: string | undefined): Record<string, string[]> {
  if (!room || !(room in HOME_ROOM_PROPS)) return {};
  return Object.fromEntries(HOME_ROOM_PROPS[room as HomeRoom].map((prop) => [prop.label, [...prop.actions]]));
}

export type HomePropMatch =
  | { ok: true; room: HomeRoom; prop: string; action: string; verbText: string; sleep?: "sleep" | "nap"; caffeine?: boolean }
  | { ok: false; text: string };

/** Resolves a home `use(thing, action)` call strictly within the resident's current room (epistemic room scoping). */
export function matchHomeProp(room: string | undefined, thingName: string, said: string): HomePropMatch | undefined {
  const wantThing = normProp(thingName);
  if (!wantThing) return undefined;
  let foundRoom: HomeRoom | undefined;
  let foundSpec: HomePropSpec | undefined;
  for (const r of HOME_ROOMS) {
    const spec = HOME_ROOM_PROPS[r].find((p) => p.label === wantThing || p.aliases.includes(wantThing));
    if (spec) { foundRoom = r; foundSpec = spec; break; }
  }
  if (!foundRoom || !foundSpec) return undefined;
  if (room && room !== foundRoom) {
    return { ok: false, text: "The " + foundSpec.label + " is in the " + foundRoom + ". Walk to " + foundRoom + " first." };
  }
  const wantAct = normProp(said);
  const action = foundSpec.actions.find((a) => a === wantAct)
    ?? foundSpec.actions.find((a) => wantAct.includes(a) || a.includes(wantAct))
    ?? (foundSpec.sleep && /\b(?:go to sleep|bed|asleep|rest)\b/.test(wantAct) ? "sleep" : undefined)
    ?? (foundSpec.caffeine && /\b(?:boil|mate|coffee|tea|water)\b/.test(wantAct) ? foundSpec.actions[0] : undefined);
  if (!action) {
    return { ok: false, text: "The " + foundSpec.label + " can: " + foundSpec.actions.join(", ") + "." };
  }
  const sleep = foundSpec.sleep && (action === "sleep" || action === "nap") ? action : undefined;
  const verbText = action === "sleep" ? "gets into bed to sleep"
    : action === "nap" ? "lies down for a nap"
      : "uses the " + foundSpec.label + " (" + action + ")";
  return { ok: true, room: foundRoom, prop: foundSpec.label, action, verbText, ...(sleep && { sleep }), ...(foundSpec.caffeine && { caffeine: true }) };
}

/** Acoustic sleep-arousal strength (0..1) from speech volume, shared bedroom, and direct naming. */
export function sleepArousalStrength(volume: "whisper" | "normal" | "shout", sameRoom: boolean, named: boolean): number {
  if (volume === "shout") return 0.85;
  if (!sameRoom) return 0;
  if (named) return 0.8;
  return volume === "normal" ? 0.45 : 0.15;
}
