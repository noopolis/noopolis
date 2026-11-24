import { BUILDING_USES, descendants } from "./model.js";

export const isHousehold = (t) => t?.mapSymbol === "house" || t?.groupType === "Household";
export const hasCity = (s) =>
  !!s?.teams.some(
    (t) =>
      ["house", "school", "office", "district"].includes(t.mapSymbol) ||
      isHousehold(t) ||
      Object.hasOwn(BUILDING_USES, t.buildingUse) ||
      t.sceneRenderer === "city",
  );
export const isDelegation = (g) =>
  g.summitRole === "delegation" ||
  /(?:member country|regional union(?: member)?) at the G(?:7|20) table\./i.test(g.description);

// Ordered by specificity. An explicit skin takes precedence over automatic type matching.
export const skinCatalog = [
  {
    id: "summit",
    name: "World Summit",
    tab: "Summit hall",
    icon: "globe",
    description: "A plenary with rooms for delegations and their briefing teams.",
    matches: (s) => s.teams.some((t) => !t.parentId && isDelegation(t)),
  },
  {
    id: "city",
    name: "City",
    tab: "City",
    icon: "home",
    description: "Neighborhoods with homes, workplaces and shared streets.",
    matches: (s, root) => isHousehold(root) || (!root && s.projectType !== "organization" &&
      (hasCity(s) || (s.projectType === "society" && (s.teams.length || !s.people.length)))),
  },
  {
    id: "building",
    name: "Office building",
    tab: "Building",
    icon: "org",
    description: "A cutaway building with floors, offices and a desk for each member.",
    matches: (s, root) => s.projectType === "organization" || root?.groupType === "Organization",
  },
  {
    id: "hierarchy",
    name: "Hierarchy",
    tab: "3D",
    icon: "relation",
    description: "An orbiting graph of groups, members and their relationships.",
    matches: () => true,
  },
];
const byId = new Map(skinCatalog.map((skin) => [skin.id, skin]));
export const sceneNames = Object.fromEntries(skinCatalog.map((skin) => [skin.id, skin.tab]));
export const skinChoices = [
  ["", "Automatic (match the project)"],
  ...skinCatalog.map((skin) => [skin.id, skin.name]),
];
export const knownSkin = (id) => byId.has(id);
export const chosenSkin = (s, node = s) =>
  node === s || node?.id === s.rootGroupId
    ? s.sceneRenderer || s.teams.find((t) => t.id === s.rootGroupId)?.sceneRenderer
    : node?.sceneRenderer;
export function setSkin(s, node, id) {
  if (id && !knownSkin(id)) throw Error("Choose a skin from the library.");
  const at = node === s || node.id === s.rootGroupId ? s : node;
  if (id) at.sceneRenderer = id;
  else delete at.sceneRenderer;
  if (at === s) {
    const root = s.teams.find((t) => t.id === s.rootGroupId);
    if (root) delete root.sceneRenderer;
  }
}
export function sceneKind(s) {
  if (!s) return "hierarchy";
  const root = s.teams.find((t) => t.id === s.rootGroupId);
  const explicit = s.sceneRenderer || root?.sceneRenderer;
  return byId.get(explicit)?.id || skinCatalog.find((skin) => skin.matches(s, root)).id;
}

export function skinOwner(s, focus) {
  if (!focus || focus === s.id || focus === s.rootGroupId) return s;
  const groups = new Map(s.teams.map((t) => [t.id, t]));
  for (let g = groups.get(focus); g && g.id !== s.rootGroupId; g = groups.get(g.parentId))
    if (knownSkin(g.sceneRenderer)) return g;
  return s;
}

export function sceneLandscape(s, node) {
  if (node === s) return s.cityLandscape;
  const byId = new Map(s.teams.map((group) => [group.id, group]));
  for (let group = node; group; group = byId.get(group.parentId))
    if (group.cityLandscape) return group.cityLandscape;
  return s.cityLandscape;
}

export function sceneBranch(s, focus) {
  const owner = skinOwner(s, focus);
  if (owner === s) return s;
  const ids = descendants(s, owner.id);
  const spatialRoot =
    ["summit", "building"].includes(owner.sceneRenderer) || (owner.sceneRenderer === "city" && isHousehold(owner));
  const groups = s.teams
    .filter((t) => ids.has(t.id) && (spatialRoot || t !== owner))
    .map((t) => (t === owner || (!spatialRoot && t.parentId === owner.id) ? { ...t, parentId: null } : t));
  const people = s.people.filter((p) => p.teamIds.some((id) => ids.has(id)));
  const visible = new Set([...ids, ...people.map((p) => p.id)]);
  return {
    ...s,
    id: owner.id,
    name: owner.name,
    description: owner.description,
    sceneRenderer: owner.sceneRenderer,
    cityLandscape: sceneLandscape(s, owner),
    rootGroupId: spatialRoot ? owner.id : undefined,
    teams: groups,
    people,
    relations: s.relations.filter((r) => visible.has(r.from) && visible.has(r.to)),
  };
}
export function focusSkin(s, focus) {
  const g = skinOwner(s, focus);
  return g === s ? sceneKind(s) : g.sceneRenderer;
}
export const sceneHash = (s, focus) => {
  const k = focusSkin(s, focus);
  return k === "hierarchy" ? "3d" : k;
};
