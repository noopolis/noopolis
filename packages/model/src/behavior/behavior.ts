// Behavior is how a world runs, apart from how it looks. A registry preset (behaviors/<slug>) bundles
// it; a project references one as behavior/<slug> and its own settings override the preset's.
import { z } from "zod";
import { lineDefaults, lineKindIds, transportTuningSchema, type LineKindId, type TransportTuning } from "../skins/transport-kinds.ts";

export const privateModeIds = ["walk", "bicycle", "car", "horse", "cart", "boat"] as const;

export const behaviorSettingsSchema = z.strictObject({
  // The private travel modes residents may take. A trip in another mode takes its equivalent
  // (a car becomes a cart) or walks.
  travelModes: z.array(z.enum(privateModeIds))
    .refine((modes) => modes.includes("walk") && new Set(modes).size === modes.length, "Keep walking available and name each mode once.")
    .optional(),
  // How each line kind runs.
  transport: z.partialRecord(z.enum(lineKindIds), transportTuningSchema).optional(),
}).refine((settings) => !settings.transport?.train?.fleet && !settings.transport?.tram?.fleet,
  "Rail runs one vehicle per track; set a fleet for buses only.");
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
  return { ...(travelModes ? { travelModes: [...travelModes] } : {}), ...(Object.keys(transport).length ? { transport } : {}) };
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
