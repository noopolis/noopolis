// Population by rules (docs/population.md): trait categories, nested groups, routines, place choice,
// visitor streams and route planner configuration. Every design type is z.infer of a schema here.
import { z } from "zod";

export const populationIdPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
export const populationIdSchema = z.string().regex(populationIdPattern, "Use a lowercase, hyphenated identifier starting with a letter.");

export const populationRefPattern = /^population\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:@(\d+\.\d+\.\d+))?$/;
export const populationRefSchema = z.string().regex(populationRefPattern, "Reference a population preset as population/<slug>.");

export const populationWeekdays = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"] as const;
export const weekdaySchema = z.enum(populationWeekdays);
export type PopulationWeekday = z.infer<typeof weekdaySchema>;

export const populationClockSchema = z.string().regex(/^(?:[01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour clock time such as \"08:30\".");

export const timeSpreadSchema = z.union([
  populationClockSchema,
  z.strictObject({
    mean: populationClockSchema,
    sd: z.number().finite().min(0),
    min: populationClockSchema.optional(),
    max: populationClockSchema.optional(),
  }),
  z.strictObject({
    from: populationClockSchema,
    to: populationClockSchema,
  }),
]);
export type TimeSpread = z.infer<typeof timeSpreadSchema>;

export const durationSpreadSchema = z.union([
  z.number().finite().min(0),
  z.strictObject({
    mean: z.number().finite().min(0),
    sd: z.number().finite().min(0),
    min: z.number().finite().min(0).optional(),
    max: z.number().finite().min(0).optional(),
  }),
  z.strictObject({
    from: z.number().finite().min(0),
    to: z.number().finite().min(0),
  }),
]);
export type DurationSpread = z.infer<typeof durationSpreadSchema>;

export const speedSpreadSchema = z.union([
  z.number().finite().min(0.3).max(3),
  z.strictObject({
    mean: z.number().finite().min(0.3).max(3),
    sd: z.number().finite().min(0),
  }),
  z.strictObject({
    from: z.number().finite().min(0.3).max(3),
    to: z.number().finite().min(0.3).max(3),
  }),
]);
export type SpeedSpread = z.infer<typeof speedSpreadSchema>;

export const traitValueSchema = z.strictObject({
  id: populationIdSchema,
  label: z.string().min(1),
  share: z.number().finite().min(0).max(1),
  likes: z.record(z.string().min(1), z.number().finite()).optional(),
  crowdAversion: z.number().finite().min(0).optional(),
  walkSpeedMultiplier: z.number().finite().positive().optional(),
  marginMinutes: z.number().finite().min(0).optional(),
  modes: z.record(z.string().min(1), z.number().finite().nonnegative()).optional(),
  usePlanner: z.boolean().optional(),
});
export type TraitValue = z.infer<typeof traitValueSchema>;

export const traitGivenSchema = z.strictObject({
  category: populationIdSchema,
  shares: z.record(populationIdSchema, z.record(populationIdSchema, z.number().finite().min(0).max(1))),
});
export type TraitGiven = z.infer<typeof traitGivenSchema>;

export const traitCategorySchema = z.strictObject({
  id: populationIdSchema,
  label: z.string().min(1),
  pick: z.enum(["one", "some"]),
  values: z.array(traitValueSchema).min(1),
  given: traitGivenSchema.optional(),
  addon: z.string().min(1).optional(),
});
export type TraitCategory = z.infer<typeof traitCategorySchema>;

export const anchorSpecSchema = z.strictObject({
  places: z.array(populationIdSchema).min(1).optional(),
  affordance: z.string().min(1),
  kinds: z.array(z.string().min(1)).min(1).optional(),
  districts: z.array(populationIdSchema).min(1).optional(),
  weightBy: z.enum(["capacity", "even"]).optional(),
});
export type AnchorSpec = z.infer<typeof anchorSpecSchema>;

/** Inbound riders start on `board` (a map-edge stop on `lines`) and alight at `hub` each morning. */
export const railOriginSchema = z.strictObject({
  hub: populationIdSchema,
  board: populationIdSchema,
  portal: populationIdSchema,
  lines: z.array(populationIdSchema).min(1),
  sources: z.array(z.string().min(1)).min(1).optional(),
});
export type RailOrigin = z.infer<typeof railOriginSchema>;

/** Outbound riders live in the map and take `lines` from `hub` to `alight` each morning, returning in the evening. */
export const railDepartSchema = z.strictObject({
  hub: populationIdSchema,
  alight: populationIdSchema,
  portal: populationIdSchema,
  lines: z.array(populationIdSchema).min(1),
  sources: z.array(z.string().min(1)).min(1).optional(),
});
export type RailDepart = z.infer<typeof railDepartSchema>;

export const placeChoiceSchema = z.strictObject({
  affordance: z.array(z.string().min(1)).min(1),
  maxMinutes: z.number().finite().positive().optional(),
  distance: z.number().finite().min(0).optional(),
  candidates: z.number().int().positive().optional(),
});
export type PlaceChoice = z.infer<typeof placeChoiceSchema>;

export const activityTakesSchema = z.union([
  z.number().finite().positive(),
  z.strictObject({ about: z.number().finite().positive(), error: z.number().finite().min(0) }),
]);
export type ActivityTakes = z.infer<typeof activityTakesSchema>;

export const activityWaypointSchema = z.union([
  populationIdSchema,
  z.strictObject({ at: populationIdSchema, detourMinutes: z.number().finite().min(0) }),
]);
export type ActivityWaypoint = z.infer<typeof activityWaypointSchema>;

const activityFields = {
  id: populationIdSchema,
  need: z.string().min(1),
  at: z.union([z.literal("home"), z.literal("work"), placeChoiceSchema]),
  start: timeSpreadSchema,
  stay: durationSpreadSchema,
  notBefore: timeSpreadSchema.optional(),
  earlyMinutes: z.number().finite().min(0).optional(),
  lateMinutes: z.number().finite().min(0).optional(),
  giveUpMinutes: z.number().finite().min(0).optional(),
  takes: activityTakesSchema.optional(),
  through: z.array(activityWaypointSchema).min(1).optional(),
  chance: z.number().finite().min(0).max(1).optional(),
  days: z.array(weekdaySchema).min(1).optional(),
  when: z.record(populationIdSchema, z.array(populationIdSchema).min(1)).optional(),
};

export const activitySchema = z.strictObject(activityFields);
export type PopulationActivity = z.infer<typeof activitySchema>;

export const activityRemoveSchema = z.strictObject({
  id: populationIdSchema,
  remove: z.literal(true),
});

export const activityPatchSchema = z.strictObject({
  id: populationIdSchema,
  need: activityFields.need.optional(),
  at: activityFields.at.optional(),
  start: activityFields.start.optional(),
  stay: activityFields.stay.optional(),
  notBefore: activityFields.notBefore,
  earlyMinutes: activityFields.earlyMinutes,
  lateMinutes: activityFields.lateMinutes,
  giveUpMinutes: activityFields.giveUpMinutes,
  takes: activityFields.takes,
  through: activityFields.through,
  chance: activityFields.chance,
  days: activityFields.days,
  when: activityFields.when,
});

export const activityChangeSchema = z.union([activityRemoveSchema, activitySchema, activityPatchSchema]);
export type ActivityChange = z.infer<typeof activityChangeSchema>;

export const groupSizeSchema = z.union([
  z.strictObject({ count: z.number().int().positive().max(1_000_000) }),
  z.strictObject({ share: z.number().finite().positive().max(1) }),
]);
export type GroupSize = z.infer<typeof groupSizeSchema>;

export const groupRoutineSchema = z.strictObject({
  preset: z.string().min(1).optional(),
  activities: z.array(activityChangeSchema).optional(),
});

export const travelGroupKinds = ["couple", "family", "friends", "tour"] as const;
export const travelGroupKindSchema = z.enum(travelGroupKinds);
export type TravelGroupKind = z.infer<typeof travelGroupKindSchema>;

export const travelGroupSizeSchema = z.union([
  z.number().int().min(2).max(50),
  z.strictObject({
    from: z.number().int().min(2).max(50),
    to: z.number().int().min(2).max(50),
  }),
]);
export type TravelGroupSize = z.infer<typeof travelGroupSizeSchema>;

export const travelGroupSplitSchema = z.enum(["never", "on_capacity", "on_wait"]);
export type TravelGroupSplit = z.infer<typeof travelGroupSplitSchema>;

export const travelGroupRejoinSchema = z.enum(["at_destination", "next_node", "manual"]);
export type TravelGroupRejoin = z.infer<typeof travelGroupRejoinSchema>;

export const travelGroupShareSchema = z.strictObject({
  id: populationIdSchema,
  kind: travelGroupKindSchema,
  share: z.number().finite().positive().max(1),
  size: travelGroupSizeSchema,
  cohesion: z.number().finite().positive().optional(),
  split: travelGroupSplitSchema.optional(),
  rejoin: travelGroupRejoinSchema.optional(),
  guide: z.boolean().optional(),
});
export type TravelGroupShare = z.infer<typeof travelGroupShareSchema>;

export const populationGroupSchema = z.strictObject({
  id: populationIdSchema,
  label: z.string().min(1),
  parent: populationIdSchema.optional(),
  size: groupSizeSchema,
  traits: z.record(populationIdSchema, z.record(populationIdSchema, z.number().finite().min(0).max(1))).optional(),
  home: anchorSpecSchema.optional(),
  railOrigin: railOriginSchema.optional(),
  railDepart: railDepartSchema.optional(),
  work: anchorSpecSchema.optional(),
  routine: groupRoutineSchema.optional(),
  dress: populationIdSchema.optional(),
  flowWindowSeconds: z.number().int().positive().max(600).optional(),
  walkSpeed: speedSpreadSchema.optional(),
  marginMinutes: durationSpreadSchema.optional(),
  learn: z.number().finite().min(0).max(1).optional(),
  modes: z.record(z.string().min(1), z.number().finite().nonnegative()).optional(),
  replan: z.boolean().optional(),
  travelGroups: z.array(travelGroupShareSchema).optional(),
  addons: z.record(z.string(), z.unknown()).optional(),
  /** Where the group's size and habits come from: published figures, one citation each. */
  sources: z.array(z.string().min(1)).min(1).optional(),
});
export type PopulationGroup = z.infer<typeof populationGroupSchema>;

export const routePlannerSpecSchema = z.strictObject({
  id: populationIdSchema.optional(),
  latencyMinutes: z.number().finite().min(0).optional(),
  refreshMinutes: z.number().finite().positive().optional(),
  errorMinutes: z.number().finite().min(0).optional(),
});
export type RoutePlannerSpec = z.infer<typeof routePlannerSpecSchema>;

export const visitorStreamSchema = z.strictObject({
  id: populationIdSchema,
  group: populationIdSchema,
  perDay: z.number().finite().positive(),
  byHour: z.array(z.number().finite().min(0)).length(24),
  enter: z.array(populationIdSchema).min(1),
  stay: durationSpreadSchema,
  lodging: z.strictObject({ share: z.number().finite().min(0).max(1) }).optional(),
  regulars: z.strictObject({ share: z.number().finite().min(0).max(1), everyDays: durationSpreadSchema }).optional(),
});
export type VisitorStream = z.infer<typeof visitorStreamSchema>;

/**
 * A share of each home-and-work pair of places that steps out for a while each day beyond its routine: lunch, an
 * evening out, a night shift. Arrivals centre on `at`, spread `spreadMinutes` either side; `from` is where it sets
 * out from (`home`, the default, or `work`).
 */
export const populationOutingSchema = z.strictObject({
  id: populationIdSchema,
  label: z.string().min(1),
  share: z.number().finite().positive().max(1),
  at: populationClockSchema,
  spreadMinutes: z.number().finite().min(0),
  stayMinutes: z.number().finite().positive(),
  from: z.enum(["home", "work"]).optional(),
  /** Where the outing's share and hour come from: published figures, one citation each. */
  sources: z.array(z.string().min(1)).min(1).optional(),
});
export type PopulationOuting = z.infer<typeof populationOutingSchema>;

export const walkingDaySchema = z.strictObject({
  walkingMinutes: z.array(z.number().nonnegative()).length(6),
  flexible: z.array(populationIdSchema),
  streets: z.array(z.strictObject({
    sensor: z.string().min(1), estimated: z.boolean().optional(), approachSeconds: z.number().nonnegative().optional(), groups: z.array(populationIdSchema).min(1),
    line: z.tuple([z.number(), z.number(), z.number(), z.number()]),
    crossings: z.array(z.number().nonnegative()).length(24),
  })).min(1),
});

export const populationSettingsSchema = z.strictObject({
  seed: z.string().min(1).optional(),
  scale: z.number().finite().positive().optional(),
  planner: routePlannerSpecSchema.optional(),
  footDetail: z.enum(["adaptive", "full"]).optional(),
  /** Move unsensed people as link counts. The camera does not change the run. */
  flowGroups: z.boolean().optional(),
  walkingDay: walkingDaySchema.optional(),
  categories: z.array(traitCategorySchema).optional(),
  groups: z.array(populationGroupSchema).optional(),
  visitors: z.array(visitorStreamSchema).optional(),
  /** The city's daily rhythm beyond each group's routine. Without it, nobody steps out but for their routine. */
  outings: z.array(populationOutingSchema).optional(),
  /** Where the population's size comes from: published figures, one citation each. */
  sources: z.array(z.string().min(1)).min(1).optional(),
  excluded: z.record(populationIdSchema, z.array(z.number().int().nonnegative())).optional(),
});
export type PopulationSettings = z.infer<typeof populationSettingsSchema>;

export type PopulationPresets = (slug: string, version?: string) => PopulationSettings | undefined;
