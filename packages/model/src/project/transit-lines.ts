// Real public transport line declarations and legacy bus/rail migration for @noopolis/model.
// Replaces the single generic bus/rail toggle with a data-driven list of lines (mode, name, colour,
// stops, headway by time of day, vehicle model and capacity), while keeping older projects valid.
import { z } from "zod";

export const transitLineModes = ["bus", "tram", "subway", "train", "ferry"] as const;
export type TransitLineMode = (typeof transitLineModes)[number];

const hexColour = /^#[0-9a-fA-F]{6}$/;
const clockTime = /^(?:[01]\d|2[0-3]):[0-5]\d$/;

export const transitHeadwaySchema = z.strictObject({
  /** Peak rush-hour headway in minutes. */
  peak: z.number().positive(),
  /** Daytime off-peak headway in minutes. */
  offPeak: z.number().positive(),
  /** Optional late-evening / night headway in minutes. */
  night: z.number().positive().optional(),
});
export type TransitHeadway = z.infer<typeof transitHeadwaySchema>;

export const transitStopSpecSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  at: z.tuple([z.number().finite(), z.number().finite()]).optional(),
  dwellSeconds: z.number().positive().optional(),
});
export type TransitStopSpec = z.infer<typeof transitStopSpecSchema>;

export const transitHoursSchema = z.strictObject({
  from: z.string().regex(clockTime, "Use HH:MM time of day."),
  to: z.string().regex(clockTime, "Use HH:MM time of day."),
});
export type TransitHours = z.infer<typeof transitHoursSchema>;

export const transitLineSpecSchema = z.strictObject({
  id: z.string().min(1),
  name: z.string().min(1),
  ref: z.string().min(1).optional(),
  mode: z.enum(transitLineModes),
  colour: z.string().regex(hexColour, "Write a line colour as #rrggbb.").optional(),
  operator: z.string().min(1).optional(),
  stops: z.array(transitStopSpecSchema).optional(),
  headway: transitHeadwaySchema,
  dwellSeconds: z.number().positive().optional(),
  hours: transitHoursSchema.optional(),
  speedKmh: z.number().positive().optional(),
  vehicleModel: z.string().min(1).optional(),
  capacity: z.number().int().positive(),
  fleet: z.number().int().positive().optional(),
  underground: z.boolean().optional(),
});
export type TransitLineSpec = z.infer<typeof transitLineSpecSchema>;

export interface LegacyPublicTransport {
  lines?: TransitLineSpec[] | undefined;
  buses?: { count?: number | undefined } | undefined;
  rail?: { mode?: string | undefined } | undefined;
}

/**
 * Migrates a project's public transport declaration to the line-list format.
 * Projects that already declare `lines` keep them; legacy `{ buses, rail }` projects
 * convert cleanly to equivalent generic bus and rail line specs.
 */
export function migratePublicTransport(input: LegacyPublicTransport | undefined): TransitLineSpec[] {
  if (!input) return [];
  if (Array.isArray(input.lines)) return input.lines.map((line) => transitLineSpecSchema.parse(line));
  const migrated: TransitLineSpec[] = [];
  if (input.buses) {
    migrated.push({
      id: "bus-line",
      name: "City bus",
      mode: "bus",
      headway: { peak: 10, offPeak: 15 },
      dwellSeconds: 20,
      capacity: 75,
      ...(input.buses.count !== undefined ? { fleet: input.buses.count } : {}),
    });
  }
  if (input.rail?.mode) {
    const mode: TransitLineMode = input.rail.mode === "tram" ? "tram" : "train";
    migrated.push({
      id: "rail-line",
      name: mode === "tram" ? "City tram" : "City train",
      mode,
      headway: { peak: 8, offPeak: 12 },
      dwellSeconds: 20,
      capacity: mode === "tram" ? 160 : 400,
    });
  }
  return migrated;
}

/**
 * Derives mode preference weights for a resident's goal_seeker policy from their traits and
 * explicit `travelPreferences`. Higher weight makes a mode more attractive relative to walk (1.0);
 * 0 forbids a mode. A tram weighs as a metro (stated-preference studies find no rail bonus between
 * them once frequency and stops are equal) and a bus a tenth less, so the network, not the weight,
 * decides which line a trip takes.
 */
export function personModePreferences(
  person: { traits?: readonly string[] | undefined; travelPreferences?: Readonly<Record<string, number>> | undefined },
  availableModes: readonly string[],
): Record<string, number> {
  const available = new Set(["walk", ...availableModes]);
  const defaults: Record<string, number> = {
    walk: 1,
    train: 2.3,
    subway: 2.2,
    tram: 2.2,
    bus: 1.98,
    ferry: 1.5,
    bicycle: 0,
    car: 0,
    cart: 0,
    horse: 0,
    boat: 0,
  };
  const traits = (person.traits ?? []).map((t) => t.toLowerCase());
  for (const trait of traits) {
    if (trait.includes("bike") || trait.includes("cycl")) {
      defaults.bicycle = 2.4;
      defaults.tram = 1.6;
      defaults.bus = 1.4;
    }
    if (trait.includes("never drives") || trait.includes("car-free")) {
      defaults.car = 0;
    }
    if (trait.includes("transit") || trait.includes("rail") || trait.includes("commuter")) {
      defaults.train = 2.6;
      defaults.subway = 2.5;
      defaults.tram = 2.5;
      defaults.bus = 2.25;
    }
    if (trait.includes("walker") || trait.includes("prefers walking")) {
      defaults.walk = 1.6;
    }
  }
  const merged: Record<string, number> = { ...defaults, ...person.travelPreferences };
  const result: Record<string, number> = {};
  for (const mode of [...available].sort()) {
    const value = merged[mode];
    if (value !== undefined && Number.isFinite(value) && value >= 0) result[mode] = Math.round(value * 100) / 100;
  }
  if (![...available].some((mode) => (result[mode] ?? 1) > 0)) result.walk = 1;
  return result;
}
