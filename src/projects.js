import { demo, emptySociety, teamFields, uid, validateSociety } from "./model.js";
import { bulletinDesign } from "./bulletin-example.js";
import { canalWard, canalMetropolis } from "./canal-ward.js";
import { romanEmpire } from "./roman-empire-preset.js";
import { summitWorlds } from "./summit-worlds.js";
import { evianReplay } from "./summit-replay.js";
import { presets } from "./presets.js";
import { europeanDistrict } from "./european-district.js";
import { pressShift } from "./press-shift.js";
import { setSkin } from "./scene-kind.js";
import { captureTemplate } from "./templates.js";
import { applyDailyRoutines } from "./daily-routines.js";

export const projectKinds = {
  society: { name: "Society", icon: "globe" },
  organization: { name: "Organization", icon: "org" },
  team: { name: "Team", icon: "people" },
};
export const kindOfProject = (s) => s.projectType || "society";
export const projectRoot = (s) => s.teams.find((t) => t.id === s.rootGroupId) || s;

export const societyPresets = [
  pressShift(),
  evianReplay(),
  canalWard(),
  canalMetropolis(),
  romanEmpire(),
  ...summitWorlds,
  europeanDistrict(),
  bulletinDesign(),
  demo(),
].map((s) => {
  s.projectType ??= "society";
  applyDailyRoutines(s);
  return captureTemplate(s, s, "society-" + s.id);
});

export function blankProject(name, type = "society", skin = "", architecture = "") {
  if (!Object.hasOwn(projectKinds, type)) throw Error("Choose a project type.");
  const project = emptySociety(name);
  project.projectType = type;
  if (type === "society") project.liveSession = { publicTransport: {} };
  if (type !== "society") {
    const root = { ...teamFields(uid(name), name), groupType: projectKinds[type].name };
    project.teams.push(root);
    project.rootGroupId = root.id;
  }
  if (skin) setSkin(project, project, skin);
  if (architecture) project.cityArchitecture = architecture;
  return project;
}

export function templateType(template) {
  if (template.societyPreset) return "society";
  if (template.marketplaceSlug) return "organization";
  const root = template.teams.find((t) => t.id === template.root);
  return root?.groupType === "Organization" ? "organization" : "team";
}

export function availableProjectName(data, base) {
  let name = base;
  for (let i = 2; data.societies.some((project) => project.name === name); i++) name = base + " " + i;
  return name;
}

export function copyProject(project, name) {
  const copy = structuredClone(project);
  Object.assign(copy, { id: uid(name), name });
  for (const spot of copy.outdoorPlaces || []) if (spot.district === project.id) spot.district = copy.id;
  return copy;
}

export function projectFromTemplate(template, name = template.name) {
  const type = templateType(template);
  if (type === "society") {
    const s = copyProject(template.societyPreset, name);
    s.projectType = type;
    validateSociety(s);
    return s;
  }
  const { teams, people, relations } = structuredClone(template);
  const root = teams.find((t) => t.id === template.root);
  root.name = name;
  delete root.position;
  const s = {
    ...emptySociety(name, root.description),
    ...structuredClone(template.projectSettings || {}),
    projectType: type,
    rootGroupId: root.id,
    ...(template.worldFiles ? { worldFiles: structuredClone(template.worldFiles) } : {}),
    ...(template.follows ? { follows: structuredClone(template.follows) } : {}),
    ...(root.cityLandscape ? { cityLandscape: root.cityLandscape } : {}),
    ...(root.cityArchitecture ? { cityArchitecture: root.cityArchitecture } : {}),
    teams,
    people,
    relations,
  };
  validateSociety(s);
  return s;
}

export function reusableProjects(data, exclude) {
  return data.societies
    .filter((s) => s.id !== exclude)
    .map((s) => captureTemplate(s, projectRoot(s), "project:" + s.id));
}

export function projectTemplates(data, exclude) {
  return [...societyPresets, ...presets, ...reusableProjects(data, exclude), ...data.favourites];
}
