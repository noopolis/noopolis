// The Library's built-in templates, read from the registry (packages/registry) through #registry.
import { organizationExamples, registryEntries, registryProjects } from "#registry";
import { demo, entryRef, parseEntryRef, setSkin } from "@noopolis/model";
import { captureTemplate } from "./templates.js";
import { canalWard, canalMetropolis } from "./canal-ward.js";
import { applyDailyRoutines } from "../simulation/world/index.ts";
import { summitWorld, evianReplay } from "../simulation/summit/index.ts";

// Procedural worlds: the registry stores the generator name and its inputs, the builder expands them.
const generators = {
  "canal-ward": ({ households = 50 } = {}) => canalWard(households),
  "canal-metropolis": ({ households = 50 } = {}) => canalMetropolis(households),
  "summit-world": ({ forum }) => summitWorld(forum),
  "evian-replay": () => evianReplay(),
  "common-ground": () => demo(),
};

const byRef = new Map(registryEntries.map((entry) => [entryRef(entry), entry]));
const examples = new Map(organizationExamples.map(({ slug, design }) => [slug, design]));
export const registryEntry = (ref) => {
  const { kind, slug } = parseEntryRef(ref);
  const entry = byRef.get(kind + "/" + slug);
  if (!entry) throw Error("The registry has no " + ref + ".");
  return entry;
};
const hasWorld = (entry) => entry.kind === "society" || (entry.kind === "organization" && !!entry.world);
const skinId = (entry) => parseEntryRef(entry.skin).slug;

function groupTemplate(entry) {
  if (entry.kind === "organization") {
    const design = examples.get(entry.slug);
    if (!design) throw Error("organizations/" + entry.slug + " needs a source/ folder.");
    const template = captureTemplate(design, design.teams.find((team) => team.id === design.rootGroupId), "preset-" + entry.slug);
    template.marketplaceSlug = entry.slug;
    return template;
  }
  if (entry.subteam) {
    const design = examples.get(registryEntry(entry.subteam.of).slug);
    return captureTemplate(design, design.teams.find((team) => team.id === entry.subteam.id), "preset-" + entry.slug);
  }
  const project = structuredClone(registryProjects[entryRef(entry)]);
  return captureTemplate(project, project.teams.find((team) => !team.parentId), "preset-" + entry.slug);
}

// Templates as captured, before daily routines: what a composed world includes.
const pristine = new Map();
export const presets = registryEntries
  .filter((entry) => entry.kind === "team" || (entry.kind === "organization" && !entry.world))
  .map((entry) => {
    const template = groupTemplate(entry);
    // A project created from this template names its skin; placing the template elsewhere does not.
    template.skin = skinId(entry);
    pristine.set(entryRef(entry), structuredClone(template));
    return template;
  })
  .map((template) => {
    const project = { ...template.projectSettings, ...template, rootGroupId: template.root,
      projectType: template.marketplaceSlug ? "organization" : "team" };
    applyDailyRoutines(project);
    return template;
  });

// Another entry's teams, people and relations, placed into a composed world.
function included({ ref, parent, relationPrefix }) {
  const entry = registryEntry(ref);
  const template = hasWorld(entry) ? null : structuredClone(pristine.get(entryRef(entry)));
  const source = template || registryWorld(ref);
  const teams = source.teams.map((team) => {
    if (!parent || team.parentId) return team;
    const moved = { ...team, parentId: parent };
    if (template && team.id === template.root) delete moved.position;
    return moved;
  });
  const relations = relationPrefix ? source.relations.map((r) => ({ ...r, id: relationPrefix + r.id })) : source.relations;
  return { teams, people: source.people, relations };
}

function compose(project, { includes = [], overrides = {} }) {
  for (const include of includes) {
    const part = included(include);
    for (const key of ["teams", "people", "relations"])
      project[key] = include.at === "start" ? [...part[key], ...project[key]] : [...project[key], ...part[key]];
  }
  for (const key of ["teams", "people"])
    for (const [id, values] of Object.entries(overrides[key] || {})) {
      const item = project[key].find((x) => x.id === id);
      if (!item) throw Error("The override names a missing " + key.slice(0, -1) + ": " + id + ".");
      Object.assign(item, structuredClone(values));
    }
  return project;
}

/** A fresh copy of an entry's world as its generator or project.json describes it, before routines. */
export function registryWorld(ref) {
  const entry = registryEntry(ref);
  if (!hasWorld(entry)) throw Error(ref + " carries no world.");
  const { world } = entry;
  if (world.generator) {
    const generate = generators[world.generator];
    if (!generate) throw Error("No world generator named " + world.generator + ".");
    return generate(world.params);
  }
  return compose(structuredClone(registryProjects[entryRef(entry)]), world);
}

export const societyPresets = registryEntries.filter(hasWorld).map((entry) => {
  const s = registryWorld(entryRef(entry));
  setSkin(s, s, skinId(entry));
  s.projectType ??= "society";
  applyDailyRoutines(s);
  const template = captureTemplate(s, s, "society-" + entry.slug);
  // Where the Library lists it: an organization may carry a default world.
  template.libraryKind = entry.kind;
  return template;
});

/** The Library template of a society, organization or team entry. */
export function registryTemplate(ref) {
  const entry = registryEntry(ref);
  const id = (hasWorld(entry) ? "society-" : "preset-") + entry.slug;
  const template = [...societyPresets, ...presets].find((t) => t.id === id);
  if (!template) throw Error(ref + " has no Library template.");
  return template;
}

export function presetParent(s, u) {
  const id = u.presetParent ?? u.focus;
  return s.teams.some((t) => t.id === id) ? id : null;
}
