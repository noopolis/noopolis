// Optional stochastic contagion configuration on a society: pathogen parameters, initial carriers,
// transmission probabilities, incubation window, and paramedic/medical responders who make house calls.
import { z } from "zod";

const id = z.string().min(1).max(64);
const prob = z.number().min(0).max(1);
const range = z.tuple([z.number().nonnegative(), z.number().positive()]);

export const contagionSchema = z.object({
  /** Pathogen name for health events and clinical triage notes ("COVID-19"). */
  pathogen: z.string().min(1),
  /** Agent ids already infected when the run starts (exposed days prior to Day 1). */
  initialInfected: z.array(id).default([]),
  /** Optional extra random carrier(s) drawn at run start from a candidate pool. */
  randomInitial: z.object({
    pool: z.array(id).min(1),
    count: z.number().int().min(0).max(10),
  }).strict().optional(),
  /** Baseline per-minute infection probability when a symptomatic agent shares an indoor place. */
  baseSpreadPerMinute: prob,
  /** Relative infectiousness during pre-symptomatic shedding or mild prodrome. */
  asymptomaticFactor: prob.default(0.35),
  /** Relative infectiousness once examined/masked/isolated by a responder. */
  treatedFactor: prob.default(0.08),
  /** Min and max simulated minutes between new exposure and first mild symptoms (e.g. 1–2.5 days). */
  incubationMinutes: z.tuple([z.number().positive(), z.number().positive()]),
  /** Remaining incubation window for pre-lockdown initialInfected carriers (default 4–9 hours). */
  initialSymptomMinutes: range.optional(),
  /** Remaining incubation window for randomInitial pre-lockdown carriers (default 18–40 hours). */
  randomInitialSymptomMinutes: range.optional(),
  /** Final minutes of incubation during which an exposed carrier sheds virus before symptoms appear. */
  presymptomaticMinutes: z.number().nonnegative().default(720),
  /** Min and max minutes spent in mild prodrome (scratchy throat, fatigue) before clear fever/cough. */
  prodromeMinutes: range.default([240, 480]),
  /** Min and max minutes after clear symptoms before calling emergency medical dispatch (faster for severe/elderly). */
  dispatchDelayMinutes: range.default([240, 480]),
  /** Probability that a symptomatic case escalates to severe / urgent care (higher for vulnerable ages). */
  severeChance: prob.default(0.25),
  /** Agent ids who act as medical responders (paramedics) and dispatch to symptomatic residents. */
  responders: z.array(id).default([]),
  /** Place id where idle responders wait between house calls. */
  dispatchBase: id.optional(),
  /** Simulated minutes a responder spends examining and treating a sick resident. */
  visitMinutes: z.number().positive().default(24),
  /** Simulated minutes after triage until a treated patient recovers with immunity. */
  recoveryMinutes: z.number().positive().default(5760),
  /** Age at or above which residents carry elevated severe-symptom risk and priority triage. */
  vulnerableAge: z.number().int().min(1).default(65),
}).strict();

export type ContagionConfig = z.infer<typeof contagionSchema>;
