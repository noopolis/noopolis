// How a society's live session opens and runs, as a project file saves it.
import { z } from "zod";
import { transitLineSpecSchema } from "./transit-lines.ts";

export const roadChangeSchema = z.object({ tick: z.number(), section: z.string(), closed: z.boolean() });

// A saved forecast may omit fields; normalizeForecast fills them from the default forecast.
export const forecastSchema = z.looseObject({
  mode: z.string().optional(),
  pattern: z.array(z.string()).optional(),
  interval: z.number().optional(),
  chance: z.number().optional(),
});

export const publicTransportSchema = z.looseObject({
  lines: z.array(transitLineSpecSchema).optional(),
  buses: z.looseObject({ count: z.number().optional() }).optional(),
  rail: z.looseObject({ mode: z.string() }).optional(),
});

export const liveSessionSchema = z.looseObject({
  mode: z.string().optional(),
  streetTraffic: z.boolean().optional(),
  weather: z.boolean().optional(),
  daylight: z.boolean().optional(),
  roadChanges: z.array(roadChangeSchema).optional(),
  chance: z.number().optional(),
  ticks: z.number().optional(),
  simSecondsPerTick: z.number().int().positive().optional(),
  speed: z.number().positive().optional(),
  startMinute: z.number().optional(),
  // The calendar date of the run's first day (2020-03-25), for what happens on given dates (public-applause.ts).
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "Use a date such as 2020-03-25.").optional(),
  anchors: z.record(z.string(), z.string()).optional(),
  travelModes: z.array(z.string()).optional(),
  publicTransport: publicTransportSchema.optional(),
  // Which private vehicles residents own or share, their looks and rules (personal-transport.ts).
  personalTransport: z.unknown().optional(),
  // The Banking package's defaults; set while it is installed (bundles/banking.ts).
  banking: z.unknown().optional(),
  // The Clothing package's settings, present only while installed (clothing.ts).
  clothing: z.unknown().optional(),
  parking: z.record(z.string(), z.record(z.string(), z.unknown())).optional(),
  checks: z.array(z.unknown()).optional(),
  // Residents a mind steers: Simfile agents moved only by their own go acts, not the resident planner.
  agents: z.array(z.string()).optional(),
  // Named people choose each act themselves, from what they know and without a model (own-choice.ts).
  ownChoice: z.boolean().optional(),
});
