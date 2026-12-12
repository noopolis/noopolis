// The settings of one lockdown rumor run, the clock and the places. A run starts at 07:00 on Wednesday 25 March 2020,
// the first workday of Argentina's mandatory isolation, and steps in 5 minute ticks.
import { RUMOR_PLANT } from "./building.ts";

export const RUMOR_TICK_MINUTES = 5;
export const RUMOR_START_MINUTE = 7 * 60;
export const RUMOR_START_DATE = "2020-03-25";
export const RUMOR_TICKS_PER_DAY = (24 * 60) / RUMOR_TICK_MINUTES;

/** How the building group chat carries the rumor: not at all, a post every member reads, or private forwards. */
export const RUMOR_CHAT_MODES = ["off", "group", "forwards"] as const;
export type RumorChatMode = (typeof RUMOR_CHAT_MODES)[number];

export interface RumorConfig {
  /** Distinct people someone must hear it from, within the window, before repeating it. */
  readonly k: number | "recorded";
  readonly chat: RumorChatMode;
  readonly days: number;
  readonly windowHours: number;
  /** How long a repeater keeps telling people. */
  readonly repeatHours: number;
  /** The chance a repeater tells someone they meet. */
  readonly tellChance: number;
  /** The chance a repeater in the chat posts or forwards it, once, at its next check. */
  readonly postChance: number;
  /** Toilet paper packs on the Dia Market shelf at the start; no restock during the run. */
  readonly stock: number;
  readonly plant: readonly string[];
}
export type RumorConfigInput = Pick<RumorConfig, "k" | "chat"> & Partial<RumorConfig>;

export const RUMOR_DEFAULTS: Omit<RumorConfig, "k" | "chat"> = {
  days: 3, windowHours: 24, repeatHours: 24, tellChance: 0.7, postChance: 0.5, stock: 60, plant: RUMOR_PLANT,
};

// Hand-checked rather than a zod schema, so the folder imports nothing and Simfile can typecheck it as copied.
const numberIn = (value: unknown, name: string, min: number, max: number, integer: boolean): number => {
  if (typeof value !== "number" || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) {
    throw new Error(`Rumor setting ${name} must be ${integer ? "an integer" : "a number"} from ${min} to ${max}.`);
  }
  return value;
};

/** Checks a run's settings and fills the defaults, in a fixed key order. */
export function parseRumorConfig(input: unknown): RumorConfig {
  if (typeof input !== "object" || input === null || Array.isArray(input)) throw new Error("Rumor settings must be an object.");
  const raw = new Map(Object.entries(input));
  const known = new Set(["k", "chat", ...Object.keys(RUMOR_DEFAULTS)]);
  for (const key of raw.keys()) if (!known.has(key)) throw new Error(`Unknown rumor setting ${key}.`);
  const chat = raw.get("chat");
  const mode = RUMOR_CHAT_MODES.find((m) => m === chat);
  if (!mode) throw new Error(`Rumor setting chat must be one of ${RUMOR_CHAT_MODES.join(", ")}.`);
  const get = (key: keyof typeof RUMOR_DEFAULTS): unknown => raw.has(key) ? raw.get(key) : RUMOR_DEFAULTS[key];
  const plant = get("plant");
  if (!Array.isArray(plant) || plant.length === 0 || !plant.every((id): id is string => typeof id === "string" && id.length > 0)) {
    throw new Error("Rumor setting plant must list resident ids.");
  }
  return {
    k: raw.get("k") === "recorded" ? "recorded" : numberIn(raw.get("k"), "k", 1, 5, true), chat: mode,
    days: numberIn(get("days"), "days", 1, 7, true),
    windowHours: numberIn(get("windowHours"), "windowHours", 0.1, 168, false),
    repeatHours: numberIn(get("repeatHours"), "repeatHours", 0.1, 168, false),
    tellChance: numberIn(get("tellChance"), "tellChance", 0, 1, false),
    postChance: numberIn(get("postChance"), "postChance", 0, 1, false),
    stock: numberIn(get("stock"), "stock", 0, 10_000, true),
    plant: [...plant],
  };
}

/** Where a resident is during a tick. Home is the default; out is the street, where nobody in the building meets. */
export const RUMOR_PLACES = ["home", "stair-a", "stair-b", "courtyard", "line", "out"] as const;
export type RumorPlace = (typeof RUMOR_PLACES)[number];
/** How a resident heard it: the places where people meet, a meal at home, or the chat. */
export type RumorChannel = "home" | "stair-a" | "stair-b" | "courtyard" | "line" | "chat";

/** The clock reading of a tick, "Wed 07:05". */
export function rumorClock(tick: number): string {
  const minute = RUMOR_START_MINUTE + tick * RUMOR_TICK_MINUTES, day = Math.floor(minute / 1440), m = minute % 1440;
  const name = ["Wed", "Thu", "Fri", "Sat", "Sun", "Mon", "Tue", "Wed"][day] ?? `Day ${day + 1}`;
  return `${name} ${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
}

/** The tick of a clock time on run day `day` (0 is Wednesday), counted from the 07:00 start. */
export const tickAt = (day: number, hour: number, minute = 0): number =>
  day * RUMOR_TICKS_PER_DAY + Math.round((hour * 60 + minute - RUMOR_START_MINUTE) / RUMOR_TICK_MINUTES);
