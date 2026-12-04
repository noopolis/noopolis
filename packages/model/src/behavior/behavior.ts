// Behavior is how a world runs, apart from how it looks. A registry preset (behaviors/<slug>) bundles
// it; a project references one as behavior/<slug> and its own settings override the preset's.
import { z } from "zod";
import {
  lineDefaults, lineKindIds, transportKindIds, transportTuningSchema, type LineKindId, type TransportKindId, type TransportTuning,
} from "../skins/transport-kinds.ts";
import { corridorAccessRules, corridorRegistry, type CorridorAccessRule } from "../world/corridors.ts";

export const privateModeIds = ["walk", "bicycle", "car", "horse", "cart", "boat"] as const;
// The kinds that run as lines along declared corridor classes.
export const corridorLineIds = ["bus", "tram", "train", "boat"] as const;
export type CorridorLineId = (typeof corridorLineIds)[number];

const kindRecord = <T extends z.ZodType>(value: T) => z.partialRecord(z.enum(transportKindIds), value);
const minuteOfDay = z.number().int().min(0).max(1440);
const accessRuleSchema = z.enum(corridorAccessRules);
// A rule that holds only between two minutes of the day (wrapping past midnight when the start is later).
const timedRuleSchema = z.strictObject({ rule: accessRuleSchema, hours: z.tuple([minuteOfDay, minuteOfDay]) });
const knownClass = (id: string): boolean => !!corridorRegistry.get(id);

export const behaviorSettingsSchema = z.strictObject({
  // The private travel modes residents may take. A trip in another mode takes its equivalent
  // (a car becomes a cart) or walks.
  travelModes: z.array(z.enum(privateModeIds))
    .refine((modes) => modes.includes("walk") && new Set(modes).size === modes.length, "Keep walking available and name each mode once.")
    .optional(),
  // How each line kind runs.
  transport: z.partialRecord(z.enum(lineKindIds), transportTuningSchema).optional(),
  // The share of trips each mode takes, 0 to 1, together at most 1.
  modeShare: kindRecord(z.number().min(0).max(1)).optional(),
  // Cruising speed per mode in km/h.
  speedKmh: kindRecord(z.number().positive()).optional(),
  // Access rules per corridor class and mode, narrowing what physically fits there (never widening it).
  corridors: z.record(z.string().refine(knownClass, "Name a corridor class from the registry."),
    kindRecord(z.union([accessRuleSchema, timedRuleSchema]))).optional(),
  // The corridor classes each line kind runs along.
  lines: z.partialRecord(z.enum(corridorLineIds), z.strictObject({ runsOn: z.array(z.string().refine(knownClass)).min(1) })).optional(),
}).refine((settings) => !settings.transport?.train?.fleet && !settings.transport?.tram?.fleet,
  "Rail runs one vehicle per track; set a fleet for buses only.")
  .refine((settings) => Object.values(settings.modeShare ?? {}).reduce((sum, share) => sum + share, 0) <= 1 + 1e-9,
    "Mode shares add up to at most 1.")
  .refine((settings) => Object.entries(settings.lines ?? {}).every(([kind, line]) =>
    line.runsOn.every((id) => corridorRegistry.get(id)?.fits.some((mode) => mode === kind))),
  "A line runs only on corridor classes its vehicles physically fit.");
export type BehaviorSettings = z.infer<typeof behaviorSettingsSchema>;

const behaviorRef = /^behavior\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:@(\d+\.\d+\.\d+))?$/;
export const behaviorRefSchema = z.string().regex(behaviorRef, "Reference a behavior preset as behavior/<slug>.");

// Finds a preset's settings by slug (and pinned version); undefined when there is none.
export type BehaviorPresets = (slug: string, version?: string) => BehaviorSettings | undefined;

/** The preset's settings with a project's own laid over them, kind by kind and field by field. */
export function mergeBehavior(preset: BehaviorSettings | undefined, own: BehaviorSettings | undefined): BehaviorSettings {
  const transport: Partial<Record<LineKindId, TransportTuning>> = {};
  for (const kind of lineKindIds) {
    const tuning = { ...preset?.transport?.[kind], ...own?.transport?.[kind] };
    if (Object.keys(tuning).length) transport[kind] = tuning;
  }
  const travelModes = own?.travelModes ?? preset?.travelModes;
  const corridors: NonNullable<BehaviorSettings["corridors"]> = {};
  for (const id of new Set([...Object.keys(preset?.corridors ?? {}), ...Object.keys(own?.corridors ?? {})]))
    corridors[id] = { ...preset?.corridors?.[id], ...own?.corridors?.[id] };
  // Shares are replaced whole, so the merged shares still add up to at most 1.
  const modeShare = own?.modeShare ?? preset?.modeShare;
  const speedKmh = { ...preset?.speedKmh, ...own?.speedKmh }, lines = { ...preset?.lines, ...own?.lines };
  const some = (value: object | undefined): boolean => !!value && Object.keys(value).length > 0;
  return {
    ...(travelModes ? { travelModes: [...travelModes] } : {}), ...(some(transport) ? { transport } : {}),
    ...(modeShare && some(modeShare) ? { modeShare: { ...modeShare } } : {}), ...(some(speedKmh) ? { speedKmh } : {}),
    ...(some(corridors) ? { corridors } : {}), ...(some(lines) ? { lines } : {}),
  };
}

interface BehaviorSource { behavior?: string | undefined; behaviorSettings?: BehaviorSettings | undefined }

/** Points a project at a behavior preset (behavior/<slug>), or back at today's defaults when empty. */
export function setBehavior(project: BehaviorSource, ref: string | undefined): void {
  if (ref) project.behavior = behaviorRefSchema.parse(ref);
  else delete project.behavior;
}

/** A project's effective behavior: its preset, then its own settings. */
export function projectBehavior(project: BehaviorSource, presets: BehaviorPresets): BehaviorSettings {
  if (project.behavior === undefined) return mergeBehavior(undefined, project.behaviorSettings);
  const match = behaviorRef.exec(project.behavior);
  if (!match) throw Error("Reference a behavior preset as behavior/<slug>.");
  const [, slug = "", version] = match;
  const preset = presets(slug, version);
  if (!preset) throw Error("No behavior preset named " + project.behavior + ".");
  return mergeBehavior(preset, project.behaviorSettings);
}

/** How a line kind runs under a behavior: the preset's tuning over today's defaults. */
export function lineTuning(behavior: BehaviorSettings, kind: LineKindId): TransportTuning & { speed: number; dwell: number } {
  const tuning = behavior.transport?.[kind], defaults = lineDefaults[kind];
  return { ...tuning, speed: tuning?.speed ?? defaults.speed, dwell: tuning?.dwell ?? defaults.dwell };
}

export type CorridorRuleReason = "physical" | "policy" | "hours" | "allowed";
export interface CorridorDecision {
  allowed: boolean;
  rule: CorridorAccessRule;
  oneWay: boolean;
  priority: boolean;
  reason: CorridorRuleReason;
}

const decision = (rule: CorridorAccessRule, reason: CorridorRuleReason): CorridorDecision =>
  ({ allowed: rule !== "forbid", rule, oneWay: rule === "oneway", priority: rule === "priority", reason });
// Whether a minute of the day falls in [start, end), wrapping past midnight when the start is later.
function within([start, end]: readonly [number, number], minute: number): boolean {
  const at = ((minute % 1440) + 1440) % 1440;
  return start <= end ? at >= start && at < end : at >= start || at < end;
}

/**
 * How one mode may use one corridor class. A mode the class does not physically fit is forbidden whatever the
 * behavior says; otherwise the behavior's rule holds (a timed rule only within its hours, or always when no minute
 * is given), else the class's default, else "allow".
 */
export function effectiveCorridorRule(corridorClass: string, mode: TransportKindId, behaviorSettings?: BehaviorSettings,
  minuteOfDay?: number): CorridorDecision {
  const definition = corridorRegistry.get(corridorClass);
  if (!definition?.fits.includes(mode)) return decision("forbid", "physical");
  const fallback = definition.defaultAccess?.[mode] ?? "allow";
  const policy = behaviorSettings?.corridors?.[corridorClass]?.[mode];
  if (policy === undefined) return decision(fallback, fallback === "allow" ? "allowed" : "policy");
  if (typeof policy !== "string" && minuteOfDay !== undefined && !within(policy.hours, minuteOfDay)) return decision(fallback, "hours");
  const rule = typeof policy === "string" ? policy : policy.rule;
  return decision(rule, rule === "allow" ? "allowed" : "policy");
}

// One cell of a resolved corridor table: a rule, or a rule with the minutes of the day it holds [rule, start, end].
export type ResolvedCorridorCell = CorridorAccessRule | readonly [CorridorAccessRule, number, number];
export type ResolvedCorridorTable = Record<string, Partial<Record<TransportKindId, ResolvedCorridorCell>>>;

/**
 * The compact access table of some corridor classes under a behavior, in registry order: each class lists only the
 * modes it physically fits, so a mode it omits is forbidden. Unknown classes are left out.
 */
export function resolvedCorridorTable(corridorClasses: Iterable<string>, behaviorSettings?: BehaviorSettings): ResolvedCorridorTable {
  const wanted = new Set(corridorClasses), table: ResolvedCorridorTable = {};
  for (const definition of corridorRegistry.all) {
    if (!wanted.has(definition.id)) continue;
    const row: Partial<Record<TransportKindId, ResolvedCorridorCell>> = {};
    for (const mode of definition.fits) {
      const policy = behaviorSettings?.corridors?.[definition.id]?.[mode];
      const { rule } = effectiveCorridorRule(definition.id, mode, behaviorSettings);
      row[mode] = policy !== undefined && typeof policy !== "string" ? [rule, policy.hours[0], policy.hours[1]] : rule;
    }
    table[definition.id] = row;
  }
  return table;
}

const listed = (words: readonly string[]): string =>
  words.length > 1 ? words.slice(0, -1).join(", ") + " and " + words.at(-1) : words.join("");

/** One plain line on what a behavior changes (its travel modes and corridor rules); undefined for today's defaults. */
export function behaviorSummary(settings: BehaviorSettings): string | undefined {
  const ruled = Object.keys(settings.corridors ?? {}).length;
  const parts = [
    settings.travelModes && "travel by " + listed(settings.travelModes),
    ruled && "access rules on " + ruled + " corridor kind" + (ruled === 1 ? "" : "s"),
  ].filter((part): part is string => !!part);
  const line = parts.join("; ");
  return line ? line.charAt(0).toUpperCase() + line.slice(1) + "." : undefined;
}

/** Each ruled corridor kind and its rules, one per line ("quay: bicycle priority, car oneway"). */
export function corridorRuleLines(settings: BehaviorSettings): string[] {
  return Object.entries(settings.corridors ?? {}).map(([id, rules]) => id + ": " + Object.entries(rules).map(([mode, rule]) =>
    mode + " " + (typeof rule === "string" ? rule : rule.rule + " " + rule.hours.join("-"))).join(", "));
}
