// Maps an agent's indoor home spot or routine activity to a physical room name ("bedroom", "bathroom", "kitchen",
// "living room") for realistic room-to-room acoustics, indoor walking, room-aware presence, and in-sight home signs.
import { cookPortions, EXTRA_PORTION_SEC, workHint, workPeriod } from "./society-work-progress.ts";
import { HOME_SURFACES, householdSurfaceArea, pantryStaple } from "@noopolis/model";
import type { PlaceKind } from "./society-bodies.ts";

export { ROOM_WALK_SECONDS, UNAVAILABLE_DURING_ROOM_WALK, walkingSecondsLeft } from "./society-indoor-walk.ts";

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
  if (clean === "kitchen" || clean === "cocina" || clean === "kitchen table" || clean === "dining table" || clean === "fridge" || clean === "refrigerator") return "kitchen";
  if (["balcony", "balcony door", "window", "sewing table", "sewing machine", "door", "doorway", "front door", "doormat", "entrance"].includes(clean)) return "living room";
  if (clean === "living room" || clean === "living" || clean === "sofa" || clean === "desk") return "living room";
  if (clean === "bedroom" || clean === "bed" || clean === "dormitorio") return "bedroom";
  if (clean === "bathroom" || clean === "bath" || clean === "toilet" || clean === "baño") return "bathroom";
  return undefined;
}

/** Resolves an agent's physical room inside a home from sleep state, explicit spot, or live routine activity.
 * The world assigns unplaced residents to the living room. Unknown objects have no inferred room. */
export function homeRoomOf(placeKind: PlaceKind | undefined, spot?: string, activity?: string, sleeping?: boolean): HomeRoom | undefined {
  if (placeKind !== "home") return undefined;
  if (sleeping) return "bedroom";
  const s = (spot ?? "").toLowerCase();
  const surface = householdSurfaceArea(s);
  if (surface) return surface;
  if (s) {
    if (/bed|dormitorio|child/.test(s)) return "bedroom";
    if (/bath|baño|toilet/.test(s)) return "bathroom";
    if (/living|sofa|balcony|window|desk|sewing|tv|doorway|entrance|^open room$/.test(s)) return "living room";
    if (/kitchen|cocina|dining|table|stove|fridge|sink/.test(s)) return "kitchen";
  }
  return activity ? ACT_ROOM[activity] : undefined;
}

/** At home, the doorway and the sofa are locations within the same room. Shops still require an exact spot. */
export function withinReach(
  entry: { place: string; spot?: string | undefined; openingItem?: string }, placeId: string | undefined,
  spot: string | undefined, room: string | undefined,
) {
  if (entry.place !== placeId) return false;
  if (entry.openingItem && !entry.spot && spot === "entrance") return true;
  if (entry.spot && room) return homeRoomOf("home", entry.spot) === room || entry.spot === spot;
  return (entry.spot ?? "") === (spot ?? "");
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
    { label: "kettle", aliases: ["kettle", "mate", "thermos", "coffee maker", "coffee", "tea"], actions: ["boil water", "make mate", "make coffee", "make tea", "pour cup"], caffeine: true },
    { label: "stove", aliases: ["stove", "burner", "oven"], actions: ["cook", "heat food"] },
    { label: "fridge", aliases: ["fridge", "refrigerator"], actions: ["check fridge", "get snack"] },
    { label: "table", aliases: ["table", "kitchen table", "dining table", "counter"], actions: ["eat", "unpack groceries", "wipe groceries", "write list", "cut cardboard"] },
  ],
  bathroom: [
    { label: "sink", aliases: ["sink", "washbasin", "faucet", "tap", "bathroom sink"], actions: ["wash hands", "brush teeth", "wash face"] },
    { label: "shower", aliases: ["shower", "bath"], actions: ["take shower"] },
  ],
  bedroom: [
    { label: "bed", aliases: ["bed", "mattress"], actions: ["get up", "sleep", "nap", "lie down"], sleep: true },
  ],
  "living room": [
    { label: "window", aliases: ["balcony", "balcony door", "living room window"], actions: ["open", "close", "look outside", "applaud"] },
    { label: "tv", aliases: ["tv", "television", "news"], actions: ["watch", "turn off"] },
    { label: "sofa", aliases: ["sofa", "couch", "chair"], actions: ["rest", "read"] },
    { label: "desk", aliases: ["desk", "laptop", "computer", "notebook"], actions: ["use laptop", "write"] },
    { label: "sewing table", aliases: ["sewing table", "sewing machine", "singer", "masks"], actions: ["sew mask", "hem"] },
    { label: "cello case", aliases: ["cello", "instrument"], actions: ["open", "close", "tune", "practice", "play"] },
  ],
};

const normProp = (text: string): string => text.trim().toLowerCase().replace(/^the\s+/, "").replace(/\s+/g, " ");

/** Every name people use for a fixture of a home. */
export const homePropNames = (label: string): readonly string[] =>
  [label, ...Object.values(HOME_ROOM_PROPS).flat().find(prop => prop.label === label)?.aliases ?? []];

/** True only for supermarket groceries (excludes personal items like cigarettes, drawing books, masks, or a single drink). */
export const isGroceryItem = (item: { kind: string; label: string; use?: string | undefined }): boolean =>
  item.kind === "goods" && !item.use && pantryStaple(item.label) !== undefined;

export interface CarriedGood {
  kind: string; label: string; count: number; use?: string | undefined;
  delivery?: { name: string; agent: string } | undefined;
}

export const unpacking = (action: string) => action === "unpack groceries" || action === "unpack all groceries";
export const canUnpack = (item: CarriedGood, actor: string, all = false) =>
  isGroceryItem(item) && (all || !item.delivery || item.delivery.agent === actor);

export function groceryContext(items: readonly CarriedGood[], actor: string) {
  const goods = items.filter(isGroceryItem);
  return { hasGoods: !!goods.length, hasOwn: goods.some(g => canUnpack(g, actor)),
    marked: goods.some(g => !canUnpack(g, actor)) };
}

type Position = "open" | "closed";
type Handling = { agent: string; place: string; prop: string; action: string };
const moves = (action: string) => action === "open" || action === "close";

export function createHomePropMemory() {
  const positions = new Map<string, Map<string, Position>>();
  const kettles = new Map<string, { id:string; action: string; by: string; minute: number; cups: number }>();
  return {
    reset() { positions.clear(); kettles.clear(); },
    // One window and one case per modeled home. Unknown until the
    // first completed operation. The visible position carries no actor.
    finishOpening(place: string, prop: string, action: string) {
      if ((prop !== "window" && prop !== "cello case") || !moves(action)) return;
      const states = positions.get(place) ?? new Map<string, Position>();
      states.set(prop, action === "open" ? "open" : "closed");
      positions.set(place, states);
    },
    openings(place: string | undefined, id: string, tasks: Iterable<Handling>) {
      if (!place) return {};
      const movingWindow = Array.from(tasks).some(t => t.place === place && t.agent !== id && t.prop === "window" && moves(t.action));
      return { positions: positions.get(place), movingWindow };
    },
    record(placeId: string, prop: string, action: string, by: string, minute: number, id = "kettle/"+placeId+"/"+minute) {
      if (prop === "kettle" && action !== "pour cup") kettles.set(placeId, { id, action, by, minute, cups: 4 });
    },
    savedDrinks: () => [...kettles].flatMap(([place,drink]) => drink.cups ? [{place,...drink}] : []),
    restoreDrink(place:string, drink:NonNullable<ReturnType<typeof kettles.get>>) { kettles.set(place,{...drink}); },
    drink(placeId: string) {
      const last = kettles.get(placeId);
      return last?.cups ? last.action.replace(/^make /, "").replace("boil water", "hot water") : undefined;
    },
    cups: (placeId: string) => kettles.get(placeId)?.cups ?? 0,
    pour(placeId: string) {
      const last = kettles.get(placeId);
      if (last && last.cups > 0) last.cups--;
    },
    kettleNote(placeId: string, nowMinute: number): string | undefined {
      const last = kettles.get(placeId);
      if (!last?.cups) return undefined;
      const age = nowMinute - last.minute;
      if (age < 0 || age > 15) return undefined;
      const action = last.action.replace(/^make /, "made ").replace(/^boil /, "boiled ");
      return "hot, " + last.by + (age < 1 ? " just " + action : " " + action + " " + Math.floor(age) + "m ago");
    },
  };
}

interface PropContext {
  daily?: boolean;
  care?: boolean;
  pan?: {mess:boolean} | undefined;
  heating?: boolean | undefined;
  positions?: ReadonlyMap<string, Position> | undefined;
  movingWindow?: boolean;
  onBed?: boolean;
  active?: { prop: string; action: string } | undefined;
  laptops?: readonly { id: string; label: string }[]; laptopBusy?: boolean; cuttingBusy?: boolean; cardboard?: readonly { id: string }[]; applause?: boolean; marked?: boolean; hasOwn?: boolean; books?: readonly { id: string; label: string }[]; drawing?: readonly { id: string; label: string }[]; paper?: readonly { id: string }[]; occupied?: ReadonlySet<string>; hasGoods?: boolean; scissors?: boolean; kettleNote?: string | undefined; context?: string | undefined }

function propAvailable(label: string, context: string | undefined): boolean {
  if (label === "cello case") return /\bcello\b/i.test(context ?? "");
  if (context === undefined) return true;
  if (label === "sewing table") return /\b(?:sewing|singer|masks?)\b/i.test(context);
  return true;
}

const pencils: HomePropSpec = {
  label: "pencils", aliases: ["pencils", "colored pencils", "coloured pencils", "pencil", "sketchbook", "drawing", "drawing book", "crayons"],
  actions: ["draw", "sketch"],
};

function roomProps(room: HomeRoom, opts?: PropContext) {
  const props = HOME_ROOM_PROPS[room].map(prop => prop.label==="fridge" && opts?.daily
    ? {...prop,actions:[...prop.actions,"pack lunch"]} : prop.label==="stove" && opts?.pan
    ? {...prop,actions:[opts.pan.mess?"wipe stove":"tend pan"]} : prop.label === "table" && opts?.marked
    ? { ...prop, actions: [...prop.actions, "unpack all groceries"] } : prop);
  if (opts?.care && room==="bathroom") props.push({label:"toilet",aliases:["toilet","wc"],actions:["use toilet"]});
  if (opts?.care && room==="kitchen") props.push({label:"tap",aliases:["tap","kitchen tap"],actions:["drink water"]});
  if (opts?.books?.length || (room === "bedroom" && !opts?.books)) {
    props.push({ label: "book", aliases: ["book", "novel", "paperback", ...opts?.books?.map(item => normProp(item.label)) ?? []], actions: ["read"] });
  }
  if (opts?.drawing?.length && room !== "bathroom") {
    props.push({ ...pencils, aliases: [...pencils.aliases, ...opts.drawing.map(item => normProp(item.label))] });
  }
  return props;
}

export function homeRoomThings(room: string | undefined, opts?: PropContext): string[] {
  return Object.entries(homeRoomPropTargets(room, opts)).map(([label, actions]) => {
    const note = label === "kettle" ? opts?.kettleNote : opts?.positions?.get(label);
    return label + (note ? " (" + note + ")" : "") + ": " + actions.join(", ") + workHint(actions);
  });
}

function unavailable(prop: string, action: string, opts?: PropContext) {
  if (prop==="kettle" && opts?.heating) return "The kettle is still heating.";
  if (prop === "bed" && action === "get up" && !opts?.onBed) return "You are already up.";
  if (moves(action)) {
    if (prop === "window" && opts?.movingWindow) return "The window is being moved.";
    const position = opts?.positions?.get(prop);
    if (position === (action === "open" ? "open" : "closed")) return "The " + prop + " is already " + position + ".";
  }
  if (action === "read" && opts?.books && !opts.books.length) return "You need a book in your hands or on a nearby work surface.";
  if (action === "read" && opts?.active?.action === "read") return "You are already reading.";
  if (prop === "pencils" && opts?.paper && !opts.paper.length) return "You need paper or a sketchbook in hand or on a nearby work surface to draw.";
  if (action === "wipe groceries" && !opts?.hasGoods) return "You aren't carrying any groceries to wipe.";
  if (unpacking(action) && !opts?.hasGoods) return "You aren't carrying any groceries to unpack.";
  if (action === "unpack groceries" && opts?.marked && !opts.hasOwn) return "Everything is marked for someone else. To put it all in this kitchen, use unpack all groceries.";
  if (action === "write list" && !/\b(?:shopping|grocery) list\b/i.test(opts?.context ?? "")) return "There is no shopping list here.";
  if (action === "use laptop" && !opts?.laptops?.length) return opts?.laptopBusy
    ? "That laptop is already in use." : "You need a laptop in hand or on a nearby work surface.";
  if (action === "cut cardboard") {
    if (opts?.cuttingBusy) return "That cardboard is already being cut.";
    if (!opts?.cardboard?.length) return "There is no cardboard in reach. Hold a piece or put it on the table.";
    if (!opts?.scissors) return "You need the scissors to cut cardboard.";
  }
  if (action === "pour cup" && !opts?.kettleNote) return "The kettle has no hot drink ready. Make a drink first.";
  return undefined;
}

export function homeRoomPropTargets(room: string | undefined, opts?: PropContext): Record<string, string[]> {
  if (!room || !(room in HOME_ROOM_PROPS)) return {};
  return Object.fromEntries(roomProps(room as HomeRoom, opts).filter((prop) => !opts?.occupied?.has(prop.label) && propAvailable(prop.label, opts?.context)).map((prop) => {
    // Suggest joining only during the event. A spontaneous clap is still a valid action.
    const actions = prop.actions.filter(action => (action !== "applaud" || opts?.applause) && !unavailable(prop.label, action, opts));
    const open = prop.label === "kettle" && opts?.kettleNote
      ? ["pour cup", ...actions.filter(a => a !== "pour cup" && a !== "boil water")] : actions;
    // The ongoing activity is already shown. Starting it again at this
    // station would be refused. A different use of the same object is possible.
    return [prop.label, open.filter(a => opts?.active?.prop !== prop.label || opts.active.action !== a)] as const;
  }).filter(([, actions]) => actions.length));
}

const surfaces: readonly string[] = HOME_SURFACES;

/** Only offer locations that exist in this room. “Here” always means putting an item down locally. */
export function homeDropTargets(room: string | undefined, props: Readonly<Record<string, readonly string[]>>) {
  return ["here", ...(room === "living room" ? ["doorway"] : []), ...surfaces.filter(s => Object.hasOwn(props, s))];
}

/** Normalize physical destinations separately from @handles. Never carry an object to a different room by fiat. */
export function depositLocation(to: string, home: boolean, room: string | undefined, spot: string | undefined, context?: PropContext) {
  const name = normProp(to).replace(/^(?:on|at|by|onto|in) (?:the )?/, "");
  if (!name || /^(?:here|floor|ground)$/.test(name)) return { spot: spot ?? room };
  const door = /^(?:door|doorway|front door|doormat|mat|landing|outside)$/.test(name);
  const table = /^(?:table|counter)$/.test(name);
  if (!home) return door || table ? { spot } : undefined;
  if (door) return room === "living room" ? { spot: "doorway", at: " at the doorway" }
    : { error: "Go to the living room to reach the front door first." };
  if (name === "pantry" || /^in(?:side)? (?:the )?(?:fridge|refrigerator)$/.test(normProp(to))) return { error: "To store groceries, use the kitchen table to unpack groceries." };
  const surface = ["kitchen table", "dining table", "counter"].includes(name) ? "table"
    : name === "refrigerator" ? "fridge" : name === "couch" ? "sofa" : name;
  if (!surfaces.includes(surface)) return undefined;
  if (!propAvailable(surface, context?.context)) return { error: "There is no " + surface + " here." };
  const required = homeRoomOf("home", surface);
  if (!required) return { error: "You cannot put things there." };
  if (room !== required) return { error: "Go to the " + required + " to reach the " + surface + " first." };
  return { spot: surface, at: " on the " + surface };
}

export function looseItemLocation(spot?: string) {
  if (spot === "doorway") return " at the doorway (take)";
  return spot && surfaces.includes(spot) ? " on the " + spot + " (take)" : " left here (take)";
}

const durationSeconds: Record<string, number> = {
  "use toilet": 120, "drink water": 22, "wash hands": 30, "wash face": 35, "brush teeth": 90, "take shower": 240,
  "boil water": 90, "make mate": 75, "make coffee": 75, "make tea": 75, "pour cup": 20,
  "wipe stove": 40, "tend pan": 1, cook: 180, "heat food": 90, "check fridge": 20, "pack lunch": 60, "get snack": 45, eat: 600, "unpack groceries": 45, "unpack all groceries": 45, "wipe groceries": 60, "write list": 45, "cut cardboard": 90,
  "get up": 15, "lie down": 120, rest: 120, read: 180, "sew mask": 180, hem: 180,
  tune: 60, practice: 300, play: 180, open: 5, close: 5, "look outside": 30, applaud: 60, draw: 180, sketch: 180, "use laptop": 180, write: 180, watch: 240, "turn off": 5,
};

export type HomePropMatch =
  | { ok: true; portions?: number; durationSec: number; selected: boolean; room: HomeRoom; prop: string; action: string; verbText: string; sleep?: "sleep" | "nap"; caffeine?: boolean }
  | { ok: false; text: string };

/** Resolves a home `use(thing, action)` call strictly within the resident's current room (epistemic room scoping). */
export function matchHomeProp(room: string | undefined, thingName: string, said: string, opts?: PropContext): HomePropMatch | undefined {
  const wantThing = normProp(thingName);
  if (!wantThing) return undefined;
  let foundRoom: HomeRoom | undefined;
  let foundSpec: HomePropSpec | undefined;
  for (const r of [...HOME_ROOMS].sort((a, b) => Number(b === room) - Number(a === room))) {
    const spec = roomProps(r, r === room ? opts : { books: [] }).find((p) => propAvailable(p.label, opts?.context) && (p.label === wantThing || p.aliases.includes(wantThing)));
    if (spec) { foundRoom = r; foundSpec = spec; break; }
  }
  if (!foundRoom || !foundSpec) {
    if (wantThing === "book" && /^read/.test(normProp(said))) return { ok: false, text: "You need a book in your hands or on a nearby work surface." };
    if (pencils.aliases.includes(wantThing) && /^(?:draw|sketch)\b/.test(normProp(said))) {
      return { ok: false, text: "You need pencils or crayons in hand or on a nearby work surface to draw." };
    }
    return undefined;
  }
  if (room && room !== foundRoom) {
    return { ok: false, text: "The " + foundSpec.label + " is in the " + foundRoom + ". Walk to " + foundRoom + " first." };
  }
  const wantAct = /^pour(?: mate| coffee| tea)?$/.test(normProp(said)) ? "pour cup" : normProp(said);
  const asked = foundSpec.label === "window" ? wantAct.replace(/^(?:clap|clap hands|clap along|join (?:the )?applause)(?= for |$)/u, "applaud") : wantAct;
  const action = foundSpec.actions.find((a) => a === asked)
    ?? foundSpec.actions.find(a => asked.startsWith(a + " ") || (wantAct.length > 1 && a.startsWith(wantAct + " ")))
    ?? (foundSpec.sleep && /\b(?:go to sleep|bed|asleep|rest)\b/.test(wantAct) ? "sleep" : undefined)
    ?? (foundSpec.caffeine && /^(mate|coffee|tea)$/.test(wantAct) ? "make " + wantAct : undefined);
  const missing = action && unavailable(foundSpec.label, action, opts);
  if (missing) return { ok: false, text: missing };
  if (!action) {
    return { ok: false, text: "The " + foundSpec.label + " can: " + (homeRoomPropTargets(foundRoom, opts)[foundSpec.label] ?? []).join(", ") + "." };
  }
  const sleep = foundSpec.sleep && (action === "sleep" || action === "nap") ? action : undefined;
  const verbText = action === "sleep" ? "gets into bed to sleep"
    : action === "nap" ? "lies down for a nap"
      : "uses the " + foundSpec.label + " (" + action + ")";
  const portions = cookPortions(action, wantAct);
  const period = workPeriod(action, wantAct, (durationSeconds[action] ?? 0) + EXTRA_PORTION_SEC * (portions - 1));
  if ("error" in period && period.error !== undefined) return { ok: false, text: period.error };
  return { ok: true, durationSec: period.durationSec, selected: period.selected, room: foundRoom, prop: foundSpec.label, action, verbText, ...(portions > 1 && { portions }), ...(sleep && { sleep }), ...(foundSpec.caffeine && { caffeine: true }) };
}

/** Acoustic sleep-arousal strength (0..1) from speech volume, shared bedroom, and direct naming. */
export function sleepArousalStrength(volume: "whisper" | "normal" | "shout", sameRoom: boolean, named: boolean): number {
  if (volume === "shout") return 0.85;
  if (!sameRoom) return 0;
  if (named) return 0.8;
  return volume === "normal" ? 0.45 : 0.15;
}
