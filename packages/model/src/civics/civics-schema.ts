// A project's civic order: the roles agents hold (rank, reporting line, permissions and how a skin dresses them),
// the government and the house it sits in, and the rulebook, a versioned civic code written in the ADICO grammar
// of institutions (Crawford and Ostrom): Attributes (who), Deontic (must, may, must not), aIm (the action),
// Conditions (when and where) and Or else (the sanction). The agenda lists the changes and violation reports the
// browser run plays, each made by one agent at a clock time on a day of the run.
import { z } from "zod";
import { characterRoleIds } from "../skins/character-dressing.ts";
import { populationClockSchema, weekdaySchema } from "../population/schema.ts";

// Rule and role ids become Simfile identifiers: lowercase words joined by single hyphens.
export const civicIdPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const civicId = z.string().regex(civicIdPattern, "Use lowercase letters, digits and single hyphens, starting with a letter.").max(48);
const label = (max: number) => z.string().trim().min(1).max(max);

// read: read the rulebook. enact: add, amend and repeal rules (a direct government; proposals come later).
// enforce: report violations. judge: read the reports and rule on them.
export const civicPermissions = ["read", "enact", "enforce", "judge"] as const;
export type CivicPermission = (typeof civicPermissions)[number];

export const deontics = ["must", "may", "must-not"] as const;
export type Deontic = (typeof deontics)[number];

export const civicRoleSchema = z.strictObject({
  id: civicId,
  name: label(60),
  // 1 is the highest rank. A role reports to a role of higher rank, or to no one.
  rank: z.int().min(1).max(99),
  reportsTo: civicId.nullable(),
  // The costume a skin gives the role's holders. Looks only.
  dress: z.enum(characterRoleIds),
  permissions: z.array(z.enum(civicPermissions)).max(civicPermissions.length),
});
export type CivicRole = z.infer<typeof civicRoleSchema>;

// What the city does about a rule, beyond its text. "home": the people it applies to stay home between two times
// (quiet hours). "closed": a place is shut on the chosen days (none means every day) between two times; the same
// time twice means all day. Times are 24-hour clock times.
export const ruleEffectSchema = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("home"), from: populationClockSchema, to: populationClockSchema }),
  z.strictObject({ kind: z.literal("closed"), place: z.string().min(1), days: z.array(weekdaySchema).max(7), from: populationClockSchema, to: populationClockSchema }),
]);
export type RuleEffect = z.infer<typeof ruleEffectSchema>;

// The text of a rule: its ADICO statement under a short title, and what the city does about it, if anything.
export const ruleTextSchema = z.strictObject({
  id: civicId,
  title: label(80),
  // Role ids the rule applies to; none means everyone.
  attributes: z.array(civicId).max(16),
  deontic: z.enum(deontics),
  aim: label(240),
  conditions: z.string().trim().max(240),
  orElse: z.string().trim().max(240),
  effect: ruleEffectSchema.optional(),
});
export type RuleText = z.infer<typeof ruleTextSchema>;

// A rule in force at the start of the run, with the version of its text.
export const civicRuleSchema = ruleTextSchema.extend({ version: z.int().min(1).max(999) });
export type CivicRule = z.infer<typeof civicRuleSchema>;

// When a change happens: the day of the run (0 is the first day, a Monday) and a 24-hour clock time on it.
const change = { id: civicId, day: z.int().min(0).max(999), time: populationClockSchema, by: z.string().min(1) };

// An item saved before changes had clock times named a tick; it reads as that many minutes into the first day.
const fromTick = (value: unknown): unknown => {
  if (!value || typeof value !== "object" || !("tick" in value) || typeof value.tick !== "number" || "day" in value) return value;
  const { tick, ...rest } = value, minute = Math.max(0, Math.floor(tick));
  return { ...rest, day: Math.floor(minute / 1440),
    time: String(Math.floor((minute % 1440) / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0") };
};

export const lawChangeSchema = z.preprocess(fromTick, z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("enact"), ...change, rule: ruleTextSchema }),
  z.strictObject({ kind: z.literal("amend"), ...change, rule: ruleTextSchema }),
  z.strictObject({ kind: z.literal("repeal"), ...change, ruleId: civicId }),
  z.strictObject({ kind: z.literal("report"), ...change, ruleId: civicId, subject: z.string().min(1).optional(), note: z.string().trim().max(240) }),
]));
export type LawChange = z.infer<typeof lawChangeSchema>;
export type LawChangeKind = LawChange["kind"];

export const governmentSchema = z.strictObject({
  name: label(80),
  // The team that is the government; its building is the government house.
  seat: z.string().min(1),
});
export type Government = z.infer<typeof governmentSchema>;

// Abstract, non-graphic simulated activity kinds representing events and behaviors, never permanent identities.
export const simulatedActivityKinds = [
  "peaceful-cannabis-use",
  "aggressive-incident",
  "reported-robbery",
  "everyday-errand",
  "quiet-conversation",
  "carrying-parcel",
] as const;
export type SimulatedActivityKind = (typeof simulatedActivityKinds)[number];

// A simulated camera mounted at a named simulation location (multiple cameras may share one place).
export const locationCameraSchema = z.strictObject({
  id: civicId,
  place: z.string().min(1),
  label: label(80),
});
export type LocationCamera = z.infer<typeof locationCameraSchema>;

// Which simulated cameras an officer with enforce permission may read reports from.
export const cameraAssignmentSchema = z.strictObject({
  officer: z.string().min(1),
  cameraIds: z.array(civicId).max(64),
});
export type CameraAssignment = z.infer<typeof cameraAssignmentSchema>;

// Explicit binding between a simulated activity kind and an in-world rule in the rulebook.
export const incidentRuleBindingSchema = z.strictObject({
  activity: z.enum(simulatedActivityKinds),
  ruleId: civicId,
  places: z.array(z.string().min(1)).max(64).optional(),
  escortAuthorized: z.boolean(),
});
export type IncidentRuleBinding = z.infer<typeof incidentRuleBindingSchema>;

// Optional fictional simulated policing setup: location cameras, officer camera assignments, station and rule bindings.
export const policingConfigSchema = z.strictObject({
  cameras: z.array(locationCameraSchema).max(200),
  assignments: z.array(cameraAssignmentSchema).max(64),
  station: z.string().min(1).optional(),
  incidentRules: z.array(incidentRuleBindingSchema).max(64).optional(),
});
export type PolicingConfig = z.infer<typeof policingConfigSchema>;

// A bounded browser experiment. The enactment time is a ballot deadline. A repeal is a sunset.
export const hearingSchema = z.strictObject({
  proposal: civicId,
  members: z.array(z.strictObject({ actor: label(100), minimum: z.int().min(1).max(64) })).min(2).max(64),
  evidence: z.array(z.strictObject({
    actor: label(100), excerpt: label(240), kind: z.enum(["need", "capacity", "objection", "unverified", "context"]),
  })).min(1).max(64),
  // Activity intentions apply only while physically present. A new destination requests a real walk.
  activities: z.array(z.strictObject({
    actor: label(100), place: label(100), activity: z.enum(simulatedActivityKinds),
    misreadAs: z.enum(simulatedActivityKinds).optional(),
    leaveAfter: z.int().positive().optional(), destination: label(100).optional(),
  })).max(64),
});
export type CouncilHearing = z.infer<typeof hearingSchema>;

export const civicsSchema = z.strictObject({
  roles: z.array(civicRoleSchema).max(64),
  government: governmentSchema.optional(),
  rulebook: z.strictObject({ name: label(80), rules: z.array(civicRuleSchema).max(200) }),
  agenda: z.array(lawChangeSchema).max(500),
  policing: policingConfigSchema.optional(),
  hearing: hearingSchema.optional(),
});
export type Civics = z.infer<typeof civicsSchema>;

// The place kinds a government may sit in: the city hall, drawn as a curia in Rome.
export const governmentPlaceKinds: readonly string[] = ["city-hall"];

// The place kinds a simulated police station may sit in.
export const policeStationPlaceKinds: readonly string[] = ["police-station"];

// The catalog a project uses until it declares its own.
export const defaultCivicRoles: readonly CivicRole[] = Object.freeze([
  { id: "mayor", name: "Mayor", rank: 1, reportsTo: null, dress: "government", permissions: ["read", "enact"] },
  { id: "legislator", name: "Legislator", rank: 2, reportsTo: "mayor", dress: "government", permissions: ["read", "enact"] },
  { id: "judge", name: "Judge", rank: 2, reportsTo: null, dress: "judge", permissions: ["read", "judge"] },
  { id: "police", name: "Police officer", rank: 3, reportsTo: "mayor", dress: "police", permissions: ["read", "enforce"] },
  { id: "civilian", name: "Civilian", rank: 9, reportsTo: null, dress: "civilian", permissions: ["read"] },
] satisfies CivicRole[]);

// The roles of a workplace, from the top: a company or a team uses these alone, a society next to the civic ones.
export const workplaceRoles: readonly CivicRole[] = Object.freeze([
  { id: "ceo", name: "CEO", rank: 1, reportsTo: null, dress: "civilian", permissions: ["read"] },
  { id: "manager", name: "Manager", rank: 2, reportsTo: "ceo", dress: "civilian", permissions: ["read"] },
  { id: "lead", name: "Team lead", rank: 3, reportsTo: "manager", dress: "civilian", permissions: ["read"] },
  { id: "member", name: "Team member", rank: 4, reportsTo: "lead", dress: "civilian", permissions: ["read"] },
] satisfies CivicRole[]);

/** The roles a project starts with: a society's civic roles and then the workplace ones; an organization or a
 * team only the workplace ones. */
export function startingRoles(project: { projectType?: string | undefined }): readonly CivicRole[] {
  return project.projectType === "organization" || project.projectType === "team" ? workplaceRoles : [...defaultCivicRoles, ...workplaceRoles];
}

export const permissionLabels: Readonly<Record<CivicPermission, string>> = {
  read: "Read the rulebook",
  enact: "Enact, amend and repeal rules",
  enforce: "Report violations",
  judge: "Judge reports",
};
