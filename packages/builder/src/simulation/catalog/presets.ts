// The Library's built-in templates, read from the registry (packages/registry) through #registry.
import { organizationExamples, registryEntries, registryProjects } from "#registry";
import { entryRef, legacySocietySlugs, parseEntryRef, setLayout, setSkin } from "@noopolis/model";
import type {
  AuthoredWorld, Include, OrganizationEntry, RegistryEntry, Relation, Society, SocietyEntry, Team, TeamEntry, World,
} from "@noopolis/model";
import { captureTemplate } from "./templates.ts";
import { amsterdamAssembly, amsterdamNdsmSociety, amsterdamPilotSociety, amsterdamSociety, athensSociety, berlinSociety, berlinZehlendorfSociety, buenosAiresAlmagroSociety, cityGridPreview, florenceSociety, metropolisGridPreview, newYorkSociety, parisSociety, pompeiiSociety, romeSociety, tokyoSociety } from "../cities/index.ts";
import type { PlacementFocus, RegistrySource, Template } from "./catalog-types.ts";
import { applyDailyRoutines, installWorldPackage } from "../world/index.ts";
import { evianReplay, evianG7Summit, evianTownSummit, doralG20Summit } from "../summit/index.ts";

const registry: RegistrySource = { organizationExamples, registryEntries, registryProjects };

// A generator's small inputs, as the registry entry stores them.
type GeneratorParams = Readonly<Record<string, unknown>> | undefined;
function forum(params: GeneratorParams): "G7" | "G20" {
  const name = params?.forum;
  if (name !== "G7" && name !== "G20") throw Error("A summit world names its forum: G7 or G20.");
  return name;
}

// Procedural worlds: the registry stores the generator name and its inputs, the builder expands them.
const generators: Record<string, (params: GeneratorParams) => Society> = {
  "amsterdam-assembly": () => amsterdamAssembly(),
  "amsterdam-ndsm": () => amsterdamNdsmSociety(),
  amsterdam: () => amsterdamSociety(),
  "amsterdam-pilot": () => amsterdamPilotSociety(),
  athens: () => athensSociety(),
  berlin: () => berlinSociety(),
  "berlin-zehlendorf": () => berlinZehlendorfSociety(),
  "buenos-aires-almagro": () => buenosAiresAlmagroSociety(),
  florence: () => florenceSociety(),
  "new-york": () => newYorkSociety(),
  paris: () => parisSociety(),
  pompeii: () => pompeiiSociety(),
  rome: () => romeSociety(),
  tokyo: () => tokyoSociety(),
  "summit-world": (params) => (forum(params) === "G7" ? evianG7Summit() : doralG20Summit()),
  "evian-town": () => evianTownSummit(),
  "evian-replay": () => evianReplay(),
};

const byRef = new Map(registry.registryEntries.map((entry) => [entryRef(entry), entry]));
const examples = new Map(registry.organizationExamples.map(({ slug, design }) => [slug, design]));
export const registryEntry = (ref: string): RegistryEntry => {
  const { kind, slug } = parseEntryRef(ref);
  const resolvedSlug = kind === "society" ? legacySocietySlugs[slug] ?? slug : slug;
  const entry = byRef.get(kind + "/" + resolvedSlug);
  if (!entry) throw Error("The registry has no " + ref + ".");
  return entry;
};
type WorldEntry = SocietyEntry | (OrganizationEntry & { world: World });
const hasWorld = (entry: RegistryEntry): entry is WorldEntry =>
  entry.kind === "society" || (entry.kind === "organization" && !!entry.world);
const skinId = (entry: Pick<SocietyEntry | OrganizationEntry | TeamEntry, "skin">): string => parseEntryRef(entry.skin).slug;
const layoutId = (entry: Pick<SocietyEntry | OrganizationEntry | TeamEntry, "layout">): string | undefined => entry.layout && parseEntryRef(entry.layout).slug;
function teamIn(design: Society | undefined, id: string | undefined, label: string): [Society, Team] {
  const team = design?.teams.find((t) => t.id === id);
  if (!design || !team) throw Error(label + " has no group " + id + ".");
  return [design, team];
}

function groupTemplate(entry: OrganizationEntry | TeamEntry): Template {
  if (entry.kind === "organization") {
    const design = examples.get(entry.slug);
    if (!design) throw Error("organizations/" + entry.slug + " needs a source/ folder.");
    const template = captureTemplate(...teamIn(design, design.rootGroupId, entryRef(entry)), "preset-" + entry.slug);
    template.marketplaceSlug = entry.slug;
    return template;
  }
  if (entry.subteam) {
    const design = examples.get(registryEntry(entry.subteam.of).slug);
    return captureTemplate(...teamIn(design, entry.subteam.id, entry.subteam.of), "preset-" + entry.slug);
  }
  const project = structuredClone(registry.registryProjects[entryRef(entry)]);
  return captureTemplate(...teamIn(project, project?.teams.find((team) => !team.parentId)?.id, entryRef(entry)), "preset-" + entry.slug);
}

// Templates as captured, before daily routines: what a composed world includes.
const pristine = new Map<string, Template>();
let builtPresets: Template[] | undefined;

/** The Library template of every team and organization entry, built on first use, not as the page loads. */
export const presets = (): Template[] => builtPresets ??= registry.registryEntries
  .filter((entry): entry is OrganizationEntry | TeamEntry =>
    entry.kind === "team" || (entry.kind === "organization" && !entry.world))
  .map((entry) => {
    const template = groupTemplate(entry);
    // A project created from this template names its skin; placing the template elsewhere does not.
    template.skin = skinId(entry);
    const layout = layoutId(entry);
    if (layout) template.layout = layout;
    if (entry.behavior) template.behavior = entry.behavior;
    pristine.set(entryRef(entry), structuredClone(template));
    return template;
  })
  .map((template) => {
    // Routines are laid out in the world the template names: its skin and layout, never a guess.
    const project: Society = { description: "", ...template.projectSettings, ...template, rootGroupId: template.root,
      projectType: template.marketplaceSlug ? "organization" : "team", sceneRenderer: template.skin,
      ...(template.layout && { worldLayout: template.layout }) };
    applyDailyRoutines(project);
    return template;
  });

interface Part { teams: Team[]; people: Society["people"]; relations: Relation[] }
// Another entry's teams, people and relations, placed into a composed world.
function included({ ref, parent, relationPrefix }: Include): Part {
  const entry = registryEntry(ref);
  if (!hasWorld(entry)) presets();
  const kept = hasWorld(entry) ? undefined : pristine.get(entryRef(entry));
  const template = kept && structuredClone(kept);
  const source: Part = template || registryWorld(ref);
  const teams = source.teams.map((team) => {
    if (!parent || team.parentId) return team;
    const moved = { ...team, parentId: parent };
    if (template && team.id === template.root) delete moved.position;
    return moved;
  });
  const relations = relationPrefix ? source.relations.map((r) => ({ ...r, id: relationPrefix + r.id })) : source.relations;
  return { teams, people: source.people, relations };
}

function override<T extends { id: string }>(items: T[], values: Record<string, unknown> | undefined, kind: string): void {
  for (const [id, fields] of Object.entries(values || {})) {
    const item = items.find((x) => x.id === id);
    if (!item) throw Error("The override names a missing " + kind + ": " + id + ".");
    Object.assign(item, structuredClone(fields));
  }
}

function compose(project: Society, { includes = [], overrides = {} }: AuthoredWorld): Society {
  for (const include of includes) {
    const part = included(include);
    const join = <T>(own: T[], added: T[]): T[] => (include.at === "start" ? [...added, ...own] : [...own, ...added]);
    project.teams = join(project.teams, part.teams);
    project.people = join(project.people, part.people);
    project.relations = join(project.relations, part.relations);
  }
  override(project.teams, overrides.teams, "team");
  override(project.people, overrides.people, "person");
  return project;
}

/** A fresh copy of an entry's world as its generator or project.json describes it, before routines. */
export function registryWorld(ref: string): Society {
  const entry = registryEntry(ref);
  if (!hasWorld(entry)) throw Error(ref + " carries no world.");
  const { world } = entry;
  if ("generator" in world) {
    const generate = generators[world.generator];
    if (!generate) throw Error("No world generator named " + world.generator + ".");
    return generate(world.params);
  }
  const project = registry.registryProjects[entryRef(entry)];
  if (!project) throw Error(ref + " has no project.json.");
  return compose(structuredClone(project), world);
}

// Built on first use, not as the page loads: each one generates its world and lays out its daily routines.
let builtSocietyPresets: Template[] | undefined;

/** What a world's Library template takes from its entry. */
export type WorldPresetEntry = Pick<WorldEntry, "kind" | "slug" | "skin" | "layout" | "behavior" | "population" | "packages" | "bodyLooks">;

/** A world as the Library offers it: its entry's skin, layout, behavior, population and packages, and its daily routines. */
export function worldPreset(entry: WorldPresetEntry, s: Society): Template {
  setSkin(s, s, skinId(entry));
  const layout = layoutId(entry);
  if (layout) setLayout(s, s, layout);
  if (entry.behavior) s.behavior = entry.behavior;
  if (entry.population) s.population = entry.population;
  // The entry's bodies, unless the world already dresses its own.
  if (entry.bodyLooks) s.bodyLooks ??= structuredClone(entry.bodyLooks);
  for (const id of entry.packages ?? []) installWorldPackage(s, id);
  s.projectType ??= "society";
  applyDailyRoutines(s);
  const template = captureTemplate(s, s, "society-" + entry.slug);
  // Where the Library lists it: an organization may carry a default world.
  template.libraryKind = entry.kind;
  return template;
}

const builtWorlds = new Map<string, Template>();

function worldTemplate(entry: WorldEntry): Template {
  const ref = entryRef(entry), cached = builtWorlds.get(ref);
  if (cached) return cached;
  const template = worldPreset(entry, registryWorld(ref));
  builtWorlds.set(ref, template);
  return template;
}

/** Find a published society template without generating the rest of the catalog. */
export function societyPreset(id: string | undefined): Template | undefined {
  if (!id?.startsWith("society-")) return;
  const entry = registry.registryEntries.find((entry): entry is WorldEntry => hasWorld(entry) && "society-" + entry.slug === id);
  if (entry) return worldTemplate(entry);
}

/** The Library template of every registry entry that carries a world. */
export const societyPresets = (): Template[] => builtSocietyPresets ??= registry.registryEntries.filter(hasWorld).map(worldTemplate);

// A real place's name only sits on its real map: a preview on the generic City or Metropolis grid shows a neutral
// sample instead of the skin's preview entry.
const gridSamples: Record<string, () => Society> = { city: cityGridPreview, metropolis: metropolisGridPreview };
const gridTemplates = new Map<string, Template>();

/** The Library template a skin previews with on `layout`: the neutral sample on a generic grid, else `preview`. */
export function previewTemplate(preview: string, layout: string | null | undefined): Template {
  const sample = layout ? gridSamples[layout] : undefined;
  if (!layout || !sample) return registryTemplate(preview);
  const built = gridTemplates.get(layout);
  if (built) return built;
  const s = sample();
  setSkin(s, s, layout);
  s.projectType = "society";
  applyDailyRoutines(s);
  const template = captureTemplate(s, s, "society-" + s.id);
  gridTemplates.set(layout, template);
  return template;
}

/** The Library template of a society, organization or team entry. */
export function registryTemplate(ref: string): Template {
  const entry = registryEntry(ref);
  const id = (hasWorld(entry) ? "society-" : "preset-") + entry.slug;
  const template = [...societyPresets(), ...presets()].find((t) => t.id === id);
  if (!template) throw Error(ref + " has no Library template.");
  return template;
}

export function presetParent(s: Society, u: PlacementFocus): string | null {
  const id = u.presetParent ?? u.focus;
  return s.teams.some((t) => t.id === id) ? id : null;
}

// The places a Library item can be added inside: the project, then each group by its path.
export function destinations(s: Society): [id: string, name: string][] {
  const names = new Map<string | null, string>([[null, ""]]),
    byId = new Map(s.teams.map((t) => [t.id, t]));
  const path = (t: Team): string => {
    const chain: Team[] = [];
    let next: Team | undefined = t;
    while (next && !names.has(next.id)) {
      chain.push(next);
      next = next.parentId === null ? undefined : byId.get(next.parentId);
    }
    let label = next ? names.get(next.id) ?? "" : "";
    for (const part of chain.reverse()) {
      label = label ? label + " / " + part.name : part.name;
      names.set(part.id, label);
    }
    return names.get(t.id) ?? "";
  };
  const seen = new Map<string, number>();
  return [
    [s.id, s.name],
    ...s.teams.map((t): [string, string] => {
      const label = path(t),
        n = (seen.get(label) || 0) + 1;
      seen.set(label, n);
      return [t.id, n === 1 ? label : label + " (" + n + ")"];
    }),
  ];
}
