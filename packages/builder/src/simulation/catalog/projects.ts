import { hasCityCars } from "../../worlds/contract/index.ts";
import { applyBlueprint, blueprintRegistry, chosenSkin, emptySociety, knownBlueprint, ownLayout, reidProject, setLayout, setSkin, teamFields, uid, validateSociety } from "@noopolis/model";
import type { Society, Team } from "@noopolis/model";
import { isProjectKind, projectKinds, type ProjectKind } from "./project-kinds.ts";
import { presets, previewTemplate, societyPresets, registryEntry, registryTemplate } from "./presets.ts";
import { captureTemplate } from "./templates.ts";
import { isPlaceStart, startInPlace } from "./world-starts.ts";
import type { LibraryItem, ProjectLibrary, Template } from "./catalog-types.ts";

export const projectRoot = (s: Society): Society | Team => s.teams.find((t) => t.id === s.rootGroupId) || s;

// Where the Library lists a template: its registry kind, else its document type.
export const libraryKind = (template: LibraryItem): string => template.libraryKind || templateType(template);

// A blank project in a world preset (blueprint), a place to start in (world-starts.ts) or a skin; the preset sets
// layout and skin together.
/** A new project of a kind on a world, laid out in one `area` of a real city's map when given. */
export function blankProject(name: string, type = "society", world = "", area?: string): Society {
  if (!isProjectKind(type)) throw Error("Choose a project type.");
  const project = emptySociety(name);
  project.projectType = type;
  if (type === "society") project.liveSession = { publicTransport: {} };
  if (type !== "society") {
    const root = { ...teamFields(uid(name), name), groupType: projectKinds[type].name };
    project.teams.push(root);
    project.rootGroupId = root.id;
  }
  if (knownBlueprint(world)) applyBlueprint(project, project, world);
  else if (type !== "team" && isPlaceStart(world)) startInPlace(project, world);
  else if (world) setSkin(project, project, world);
  if (type === "society" && hasCityCars(project)) (project.liveSession ??= {}).accidents = true;
  if (area && type === "society") project.mapArea = { area };
  // A new simulation's people look like people unless its world picks other bodies.
  if (type === "society") project.bodyLooks ??= { mix: [{ look: "people", share: 1 }] };
  return project;
}

/** A new simulation from the starter chooser: Metropolis starts populated with mechanical residents; other worlds use blankProject. */
export function startSimulation(name: string, type = "society", world = "", area?: string): Society {
  if (type === "society" && world === "metropolis") {
    const project = projectFromTemplate(previewTemplate("", "metropolis"), name);
    project.bodyLooks ??= { mix: [{ look: "people", share: 1 }] };
    return project;
  }
  return blankProject(name, type, world, area);
}

export function templateType(template: LibraryItem): ProjectKind {
  if (template.societyPreset) return isProjectKind(template.societyPreset.projectType) ? template.societyPreset.projectType : "society";
  if (template.marketplaceSlug) return "organization";
  const root = template.teams?.find((t) => t.id === template.root);
  return root?.groupType === "Organization" ? "organization" : "team";
}

export function availableProjectName(data: ProjectLibrary, base: string): string {
  let name = base;
  for (let i = 2; data.societies.some((project) => project.name === name); i++) name = base + " " + i;
  return name;
}

export function copyProject(project: Society, name: string): Society {
  const copy = structuredClone(project);
  copy.name = name;
  return reidProject(copy, uid(name));
}

export function projectFromTemplate(template: Template | undefined, name = template?.name): Society {
  if (!template || name === undefined) throw Error("Choose a preset from the Library.");
  const type = templateType(template);
  if (template.societyPreset) {
    const s = copyProject(template.societyPreset, name);
    s.projectType = type;
    validateSociety(s);
    return s;
  }
  const { teams, people, relations } = structuredClone(template);
  const root = teams.find((t) => t.id === template.root);
  if (!root) throw Error("This template is missing its root group.");
  root.name = name;
  delete root.position;
  const s: Society = {
    ...emptySociety(name, root.description),
    ...structuredClone(template.projectSettings || {}),
    projectType: type,
    rootGroupId: root.id,
    ...(template.worldFiles ? { worldFiles: structuredClone(template.worldFiles) } : {}),
    ...(template.follows ? { follows: structuredClone(template.follows) } : {}),
    ...(typeof root.cityLandscape === "string" && root.cityLandscape ? { cityLandscape: root.cityLandscape } : {}),
    teams,
    people,
    relations,
  };
  if (template.skin && !chosenSkin(s)) setSkin(s, s, template.skin);
  if (template.layout && !ownLayout(s, s)) setLayout(s, s, template.layout);
  if (template.behavior && !s.behavior) s.behavior = template.behavior;
  validateSociety(s);
  return s;
}

export function reusableProjects(data: ProjectLibrary, exclude?: string): Template[] {
  return data.societies
    .filter((s) => s.id !== exclude)
    .map((s) => captureTemplate(s, projectRoot(s), "project:" + s.id));
}

export function projectTemplates(data: ProjectLibrary, exclude?: string): Template[] {
  return [...societyPresets(), ...presets(), ...reusableProjects(data, exclude), ...data.favourites];
}

/**
 * The project document a registry entry creates, with a stable id: <kind>-<slug>. A skin shows its preview, on the
 * layout of the world preset of its name when there is one (as the Library card applies it), else as looks only.
 * A world preset shows its skin's preview with the preset applied. A layout or behavior entry makes no project.
 */
export function registryDocument(ref: string): Society {
  const entry = registryEntry(ref);
  if (entry.kind === "layout" || entry.kind === "behavior" || entry.kind === "population") throw Error(ref + " makes no project; apply it to one.");
  const preview = entry.kind === "blueprint" ? registryEntry(entry.skin) : entry;
  const blueprint = entry.kind === "blueprint" || entry.kind === "skin" ? blueprintRegistry.get(entry.slug) : undefined;
  const project = projectFromTemplate(preview.kind === "skin" ? previewTemplate(preview.preview, blueprint?.layout) : registryTemplate(ref));
  if (blueprint) applyBlueprint(project, project, blueprint.id);
  else if (entry.kind === "skin") setSkin(project, project, entry.slug);
  return reidProject(project, entry.kind + "-" + entry.slug);
}
