import { descendants } from "./model.js";
import { rendererRegistry } from "./renderers/index.js";
import { sceneArchitecture } from "./architecture-kits.js";
export { hasCity, isDelegation, isHousehold } from "./renderers/index.js";

export const skinCatalog = rendererRegistry.all;
export const sceneNames = Object.fromEntries(skinCatalog.map((skin) => [skin.id, skin.tab]));
export const skinChoices = [
  ["", "Automatic (match the project)"],
  ...skinCatalog.map((skin) => [skin.id, skin.name]),
];
export const knownSkin = (id) => !!rendererRegistry.get(id);
export const chosenSkin = (s, node = s) =>
  node === s || node?.id === s.rootGroupId
    ? s.sceneRenderer || s.teams.find((t) => t.id === s.rootGroupId)?.sceneRenderer
    : node?.sceneRenderer;
export function setSkin(s, node, id) {
  if (id && !knownSkin(id)) throw Error("Choose a skin from the Library.");
  const at = node === s || node.id === s.rootGroupId ? s : node;
  if (id) at.sceneRenderer = id;
  else delete at.sceneRenderer;
  if (at === s) {
    const root = s.teams.find((t) => t.id === s.rootGroupId);
    if (root) delete root.sceneRenderer;
  }
}
export function sceneKind(s) {
  return rendererRegistry.resolve(s).id;
}

function scopedRenderer(s, focus, compose = false) {
  const projectRenderer = rendererRegistry.resolve(s);
  const projectScope = { owner: s, renderer: projectRenderer };
  if (!focus || focus === s.id || focus === s.rootGroupId) return projectScope;
  const groups = new Map(s.teams.map(t => [t.id, t]));
  let automatic;
  const declared = [];
  for (let group = groups.get(focus); group && group.id !== s.rootGroupId; group = groups.get(group.parentId)) {
    const explicit = rendererRegistry.get(group.sceneRenderer);
    if (explicit) {
      if (!compose) return { owner: group, renderer: explicit };
      declared.push({ owner: group, renderer: explicit });
    }
    if (!automatic && projectRenderer.id === "hierarchy" && !chosenSkin(s)) {
      const matched = rendererRegistry.forGroup(group);
      if (matched) automatic = { owner: group, renderer: matched };
    }
  }
  if (!declared.length) return automatic || projectScope;
  let world = projectScope;
  for (const part of declared.reverse())
    if (!world.renderer.embeds?.includes(part.renderer.id)) world = part;
  return world;
}

export const skinOwner = (s, focus) => scopedRenderer(s, focus, true).owner;

export function sceneLandscape(s, node) {
  if (node === s) return s.cityLandscape;
  const byId = new Map(s.teams.map((group) => [group.id, group]));
  for (let group = node; group; group = byId.get(group.parentId))
    if (group.cityLandscape) return group.cityLandscape;
  return s.cityLandscape;
}

export function sceneBranch(s, focus) {
  const { owner, renderer } = scopedRenderer(s, focus);
  return sceneSubtree(s, owner, renderer.id);
}
export function worldBranch(s, focus) {
  const { owner, renderer } = scopedRenderer(s, focus, true);
  return sceneSubtree(s, owner, renderer.id);
}
export function sceneSubtree(s, owner, skin, keepRoot = rendererRegistry.get(skin).keepsRoot(owner)) {
  if (owner === s) return s;
  const ids = descendants(s, owner.id);
  const groups = s.teams
    .filter((t) => ids.has(t.id) && (keepRoot || t !== owner))
    .map((t) => (t === owner || (!keepRoot && t.parentId === owner.id) ? { ...t, parentId: null } : t));
  const people = s.people.filter((p) => p.teamIds.some((id) => ids.has(id)));
  const visible = new Set([...ids, ...people.map((p) => p.id)]);
  return {
    ...s,
    id: owner.id,
    name: owner.name,
    description: owner.description,
    sceneRenderer: skin,
    cityLandscape: sceneLandscape(s, owner),
    cityArchitecture: sceneArchitecture(s, owner),
    buildingUse: owner.buildingUse,
    rootGroupId: keepRoot ? owner.id : undefined,
    teams: groups,
    people,
    relations: s.relations.filter((r) => visible.has(r.from) && visible.has(r.to)),
    ...(s.outdoorPlaces && { outdoorPlaces: s.outdoorPlaces.filter(p => ids.has(p.district)) }),
  };
}
export function focusSkin(s, focus) {
  return scopedRenderer(s, focus, true).renderer.id;
}
export const sceneHash = (s, focus) => {
  const k = focusSkin(s, focus);
  return k === "hierarchy" ? "3d" : k;
};
