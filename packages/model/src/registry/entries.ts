// Registry entries: one manifest per folder packages/registry/<kinds>/<slug>/entry.json.
// Kinds: a society is a world with several organizations in it, an organization is one chain of
// command (it may carry a default world), a team is one group with no world, a layout is a world's physical
// morphology, a skin is a costume (looks only), a behavior is how a world runs and a blueprint bundles one
// layout, one skin and optionally one behavior into a one-click world preset.
import { z } from "zod";
import { behaviorSettingsSchema } from "../behavior/behavior.ts";
import { populationSettingsSchema } from "../population/schema.ts";
import { validatePopulation } from "../population/validate.ts";
import { transportKindIds, transportNetworks } from "../skins/transport-kinds.ts";
import { corridorArtSchema, furnitureDressingSchema, houseTypes, networkDressingSchema, placeDressingsSchema, transportDressingSchema } from "../skins/skin-dressing.ts";
import { characterDressingSchema } from "../skins/character-dressing.ts";
import { bodyLooksSchema } from "../skins/body-looks.ts";

// The drawing engines a skin can name. The builder keeps one implementation of each.
export const engineIds = ["street", "building", "hierarchy"] as const;
export type EngineId = (typeof engineIds)[number];

export const REGISTRY_FORMAT = "noopolis.registry.v2";
export const registryKinds = ["society", "organization", "team", "layout", "skin", "behavior", "population", "blueprint"] as const;
export type RegistryKind = (typeof registryKinds)[number];
export const kindFolders: Readonly<Record<RegistryKind, string>> = Object.freeze({
  society: "societies", organization: "organizations", team: "teams", layout: "layouts", skin: "skins", behavior: "behaviors",
  population: "populations", blueprint: "blueprints",
});
// Older CLI spellings of the kinds.
export const kindAliases: Readonly<Record<string, RegistryKind>> = Object.freeze({
  societies: "society", org: "organization", organisation: "organization", organizations: "organization",
  teams: "team", layouts: "layout", skins: "skin", behaviors: "behavior", populations: "population", blueprints: "blueprint",
});

const slug = z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use a lowercase, hyphenated slug.");
const semver = /^\d+\.\d+\.\d+$/;
// kind/slug, optionally pinned: organization/local-newsroom@0.1.0
const refPattern = /^(society|organization|team|layout|skin|behavior|population|blueprint)\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:@(\d+\.\d+\.\d+))?$/;
export const entryRefSchema = z.string().regex(refPattern, "Reference an entry as kind/slug or kind/slug@version.");
const refTo = (kind: RegistryKind) => entryRefSchema.refine((ref) => ref.startsWith(kind + "/"), "Reference a " + kind + ".");

export interface EntryRef { kind: RegistryKind; slug: string; version?: string }
export function parseEntryRef(ref: string): EntryRef {
  const match = refPattern.exec(ref);
  if (!match) throw Error("Not an entry reference: " + ref);
  const [, kind, name = "", version] = match;
  return { kind: z.enum(registryKinds).parse(kind), slug: name, ...(version ? { version } : {}) };
}

const jsonRecord = z.record(z.string(), z.json());

// A procedural world: the generator name and its small inputs are the source, not the expanded project.
export const generatedWorldSchema = z.strictObject({
  generator: slug,
  params: jsonRecord.optional(),
  seed: z.string().optional(),
});
// Another entry placed into an authored world. A society's teams, people and relations come in at
// the start or the end of the world's own; top-level groups move under `parent`.
export const includeSchema = z.strictObject({
  ref: entryRefSchema,
  at: z.enum(["start", "end"]).optional(),
  parent: z.string().optional(),
  relationPrefix: z.string().optional(),
});
// Field values set on included groups and people, by id.
export const overridesSchema = z.strictObject({
  teams: z.record(z.string(), jsonRecord).optional(),
  people: z.record(z.string(), jsonRecord).optional(),
});
// An authored world: project.json beside the manifest, optionally composed from other entries.
export const authoredWorldSchema = z.strictObject({
  file: z.literal("project.json"),
  includes: z.array(includeSchema).optional(),
  overrides: overridesSchema.optional(),
});
export const worldSchema = z.union([generatedWorldSchema, authoredWorldSchema]);

const common = {
  slug,
  name: z.string().min(1),
  description: z.string(),
  version: z.string().regex(semver),
  // Library position within the registry; lower comes first.
  order: z.number().int(),
  tags: z.array(slug),
};

// How projects created from an entry run, when not today's defaults, and the layout their world is laid out
// on when it is not the skin engine's default layout.
const runs = {
  behavior: refTo("behavior").optional(), layout: refTo("layout").optional(), population: refTo("population").optional(),
  // The simulation packages a project created from it starts with installed; the simulation decides what agents may use.
  packages: z.array(z.enum(["clothing", "banking"])).optional(),
  // The bodies its crowd and residents wear when its world names none: a real city's people with a few robots.
  bodyLooks: bodyLooksSchema.optional(),
};

// A place among Our picks, the first tab of the preset chooser: its position and one plain line about it.
const picked = {
  pick: z.strictObject({ order: z.number().int(), line: z.string().min(1).max(90).regex(/^[^\n]+$/, "Keep it to one line.") }).optional(),
};

export const societyEntrySchema = z.strictObject({
  kind: z.literal("society"), ...common, skin: refTo("skin"), ...runs, ...picked, world: worldSchema,
});

export const organizationEntrySchema = z.strictObject({
  kind: z.literal("organization"), ...common, skin: refTo("skin"), ...runs, ...picked,
  // A Spawnfile source folder (an exported noopolis.json or a team Spawnfile), or a default world.
  source: z.literal("source").optional(),
  world: worldSchema.optional(),
}).refine((e) => !!e.source !== !!e.world, "An organization has either a source/ folder or a default world.");

export const teamEntrySchema = z.strictObject({
  kind: z.literal("team"), ...common, skin: refTo("skin"), ...runs,
  world: authoredWorldSchema.optional(),
  // A team that is a group inside an organization entry.
  subteam: z.strictObject({ of: refTo("organization"), id: z.string().min(1) }).optional(),
}).refine((e) => !!e.world !== !!e.subteam, "A team has either a project.json or a subteam reference.");

export const skinEntrySchema = z.strictObject({
  kind: z.literal("skin"), ...common,
  // Which engine draws it, with which art set, and optional generic house style for grid lots.
  look: z.strictObject({ engine: z.enum(engineIds), artSet: slug, houseType: z.enum(houseTypes).optional() }),
  picker: z.strictObject({ tab: z.string().min(1), icon: z.string().min(1) }),
  // The entry the Library shows as this skin's example.
  preview: entryRefSchema,
  // Words the costume uses instead of the world model's: bus becomes chariot.
  vocabulary: z.record(z.string(), z.string()),
  // How each transport kind's vehicles are dressed: the same road line can be a bus or a chariot.
  // A kind may name the vehicle model it is drawn as (a bus drawn as a carriage) on the same path and timing.
  transport: z.partialRecord(z.enum(transportKindIds), transportDressingSchema),
  // How each network is drawn: rail drawn as water is a canal, and its vehicles run where the rails were;
  // a road may be laid in stone.
  networks: z.partialRecord(z.enum(transportNetworks), networkDressingSchema),
  // The street furniture's style by kind: lamps, stops, stations and crossings.
  furniture: furnitureDressingSchema.optional(),
  // How each corridor class is painted (alleys in clinker, bike paths in red). Never read by routing.
  corridorArt: corridorArtSchema.optional(),
  // How each civic place kind is dressed: its name and building model (a city hall drawn as a curia).
  places: placeDressingsSchema.optional(),
  // How agents are dressed: an outfit per civic role, per kind of workplace, and civilian variants.
  characters: characterDressingSchema.optional(),
});

// A layout: a world's physical morphology (parcels, streets, canals), drawn by one engine. Never looks.
export const layoutEntrySchema = z.strictObject({
  kind: z.literal("layout"), ...common, engine: z.enum(engineIds),
});

// A blueprint: a one-click world preset bundling one layout, one skin and optionally one behavior.
export const blueprintEntrySchema = z.strictObject({
  kind: z.literal("blueprint"), ...common, layout: refTo("layout"), skin: refTo("skin"), behavior: refTo("behavior").optional(),
  population: refTo("population").optional(),
});

// A behavior preset: reusable settings for how a world runs. A skin never carries any.
export const behaviorEntrySchema = z.strictObject({
  kind: z.literal("behavior"), ...common, settings: behaviorSettingsSchema,
});

// A population preset: reusable categories, groups and routines for a city's crowd.
export const populationEntrySchema = z.strictObject({
  kind: z.literal("population"), ...common, settings: populationSettingsSchema,
}).superRefine((entry, ctx) => {
  try {
    validatePopulation(entry.settings);
  } catch (error) {
    ctx.addIssue({ code: "custom", message: error instanceof Error ? error.message : String(error), path: ["settings"] });
  }
});

export const registryEntrySchema = z.union([
  societyEntrySchema, organizationEntrySchema, teamEntrySchema, layoutEntrySchema, skinEntrySchema, behaviorEntrySchema,
  populationEntrySchema, blueprintEntrySchema,
]);
export type SocietyEntry = z.infer<typeof societyEntrySchema>;
export type OrganizationEntry = z.infer<typeof organizationEntrySchema>;
export type TeamEntry = z.infer<typeof teamEntrySchema>;
export type SkinEntry = z.infer<typeof skinEntrySchema>;
export type BehaviorEntry = z.infer<typeof behaviorEntrySchema>;
export type PopulationEntry = z.infer<typeof populationEntrySchema>;
export type LayoutEntry = z.infer<typeof layoutEntrySchema>;
export type BlueprintEntry = z.infer<typeof blueprintEntrySchema>;
export type RegistryEntry = z.infer<typeof registryEntrySchema>;
export type World = z.infer<typeof worldSchema>;
export type AuthoredWorld = z.infer<typeof authoredWorldSchema>;
export type Include = z.infer<typeof includeSchema>;

export const registryIndexSchema = z.strictObject({ format: z.literal(REGISTRY_FORMAT), entries: z.array(registryEntrySchema) });
export type RegistryIndex = z.infer<typeof registryIndexSchema>;

export const entryRef = (entry: Pick<RegistryEntry, "kind" | "slug">): string => entry.kind + "/" + entry.slug;
export const entryFolder = (entry: Pick<RegistryEntry, "kind" | "slug">): string => kindFolders[entry.kind] + "/" + entry.slug;

// The skin, layout, blueprint and behavior catalogs each read the same registry.json; it is parsed once.
const parsed = new WeakMap<object, RegistryIndex>();

/** Parses registry.json (read as unknown) and checks every reference resolves and is unique. */
export function parseRegistryIndex(input: unknown): RegistryIndex {
  const known = input && typeof input === "object" ? parsed.get(input) : undefined;
  if (known) return known;
  const index = registryIndexSchema.parse(input);
  const byRef = new Map<string, RegistryEntry>();
  for (const entry of index.entries) {
    if (byRef.has(entryRef(entry))) throw Error("Duplicate registry entry: " + entryRef(entry));
    byRef.set(entryRef(entry), entry);
  }
  for (const entry of index.entries) for (const ref of entryRefs(entry)) resolveRef(byRef, ref, entryRef(entry));
  if (input && typeof input === "object") parsed.set(input, index);
  return index;
}

/** Every reference an entry makes to another entry. */
export function entryRefs(entry: RegistryEntry): string[] {
  if (entry.kind === "skin") return [entry.preview];
  if (entry.kind === "behavior" || entry.kind === "layout" || entry.kind === "population") return [];
  if (entry.kind === "blueprint")
    return [entry.layout, entry.skin, ...(entry.behavior ? [entry.behavior] : []), ...(entry.population ? [entry.population] : [])];
  const refs = [entry.skin, ...(entry.behavior ? [entry.behavior] : []), ...(entry.layout ? [entry.layout] : []),
    ...(entry.population ? [entry.population] : [])];
  if (entry.kind === "team" && entry.subteam) refs.push(entry.subteam.of);
  const world = entry.world;
  if (world && "file" in world) refs.push(...(world.includes ?? []).map((include) => include.ref));
  return refs;
}

export function resolveRef(byRef: ReadonlyMap<string, RegistryEntry>, ref: string, from = "the registry"): RegistryEntry {
  const { kind, slug: name, version } = parseEntryRef(ref);
  const entry = byRef.get(kind + "/" + name);
  if (!entry) throw Error(from + " references a missing entry: " + ref);
  if (version && entry.version !== version) throw Error(from + " pins " + ref + " but the registry has " + entry.version + ".");
  return entry;
}
