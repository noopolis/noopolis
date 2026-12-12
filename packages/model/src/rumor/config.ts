// The settings of one lockdown rumor run, the clock and the places. A run starts at 07:00 on Wednesday 25 March 2020,
// the first workday of Argentina's mandatory isolation, and steps in 5 minute ticks.
import { z } from "zod";
import { RUMOR_PLANT } from "./building.ts";

export const RUMOR_TICK_MINUTES = 5;
export const RUMOR_START_MINUTE = 7 * 60;
export const RUMOR_START_DATE = "2020-03-25";
export const RUMOR_TICKS_PER_DAY = (24 * 60) / RUMOR_TICK_MINUTES;

/** How the building group chat carries the rumor: not at all, a post every member reads, or private forwards. */
export const RUMOR_CHAT_MODES = ["off", "group", "forwards"] as const;
export type RumorChatMode = (typeof RUMOR_CHAT_MODES)[number];

export const rumorConfigSchema = z.strictObject({
  /** Distinct people someone must hear it from, within the window, before repeating it. */
  k: z.number().int().min(1).max(5),
  chat: z.enum(RUMOR_CHAT_MODES),
  days: z.number().int().min(1).max(7).default(3),
  windowHours: z.number().positive().max(168).default(24),
  /** How long a repeater keeps telling people. */
  repeatHours: z.number().positive().max(168).default(24),
  /** The chance a repeater tells someone they meet. */
  tellChance: z.number().min(0).max(1).default(0.7),
  /** The chance a repeater in the chat posts or forwards it, once, at its next check. */
  postChance: z.number().min(0).max(1).default(0.5),
  /** Toilet paper packs on the Dia Market shelf at the start; no restock during the run. */
  stock: z.number().int().min(0).max(10_000).default(60),
  plant: z.array(z.string().min(1)).min(1).max(68).default([...RUMOR_PLANT]),
});
export type RumorConfigInput = z.input<typeof rumorConfigSchema>;
export type RumorConfig = z.output<typeof rumorConfigSchema>;

export const parseRumorConfig = (input: unknown): RumorConfig => rumorConfigSchema.parse(input);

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
