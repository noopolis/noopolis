import { descendants } from "./model-schema.ts";
import { rendererRegistry } from "../skins/renderers.ts";
import type { RendererDefinition } from "../skins/registry.ts";
import { sceneArchitecture } from "./architecture-kits.ts";
import type { GraphNode, Society, Team } from "./schema.ts";
export { hasCity, isDelegation, isHousehold } from "../skins/renderers.ts";

export const skinCatalog = rendererRegistry.all;
export const sceneNames = Object.fromEntries(skinCatalog.map((skin) => [skin.id, skin.tab]));
export const skinChoices: [string, string][] = [
  ["", "Automatic (match the project)"],
  ...skinCatalog.map((skin): [string, string] => [skin.id, skin.name]),
];
export const knownSkin = (id: string | null | undefined): boolean => !!rendererRegistry.get(id);
export const chosenSkin = (s: Society, node: GraphNode | null | undefined = s): string | undefined =>
  node === s || node?.id === s.rootGroupId
    ? s.sceneRenderer || s.teams.find((t) => t.id === s.rootGroupId)?.sceneRenderer
    : node?.sceneRenderer;
export function setSkin(s: Society, node: GraphNode, id: string | null | undefined): void {
  if (id && !knownSkin(id)) throw Error("Choose a skin from the Library.");
  const at = node === s || node.id === s.rootGroupId ? s : node;
  if (id) at.sceneRenderer = id;
  else delete at.sceneRenderer;
  if (at === s) {
    const root = s.teams.find((t) => t.id === s.rootGroupId);
    if (root) delete root.sceneRenderer;
  }
}
export function sceneKind(s: Society | null | undefined): string {
  return rendererRegistry.resolve(s).id;
}

interface RendererScope { owner: Society | Team; renderer: RendererDefinition }
function scopedRenderer(s: Society, focus: string | null | undefined, compose = false): RendererScope {
  const projectRenderer = rendererRegistry.resolve(s);
  const projectScope: RendererScope = { owner: s, renderer: projectRenderer };
  if (!focus || focus === s.id || focus === s.rootGroupId) return projectScope;
  const groups = new Map<string | null, Team>(s.teams.map(t => [t.id, t]));
  let automatic: RendererScope | undefined;
  const declared: RendererScope[] = [];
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

export const skinOwner = (s: Society, focus: string | null | undefined): Society | Team => scopedRenderer(s, focus, true).owner;

export function sceneLandscape(s: Society, node: Society | Team): string | undefined {
  if (node === s) return s.cityLandscape;
  const byId = new Map<string | null, Team>(s.teams.map((group) => [group.id, group]));
  for (let group: Team | undefined = node as Team; group; group = byId.get(group.parentId))
    if (typeof group.cityLandscape === "string") return group.cityLandscape;
  return s.cityLandscape;
}

export function sceneBranch(s: Society, focus: string | null | undefined): Society {
  const { owner, renderer } = scopedRenderer(s, focus);
  return sceneSubtree(s, owner, renderer.id);
}
export function worldBranch(s: Society, focus: string | null | undefined): Society {
  const { owner, renderer } = scopedRenderer(s, focus, true);
  return sceneSubtree(s, owner, renderer.id);
}
export function sceneSubtree(s: Society, owner: Society | Team, skin: string, keepRoot = !!rendererRegistry.get(skin)?.keepsRoot(owner as Team)): Society {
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
export function focusSkin(s: Society, focus: string | null | undefined): string {
  return scopedRenderer(s, focus, true).renderer.id;
}
export const sceneHash = (s: Society, focus: string | null | undefined): string => {
  const k = focusSkin(s, focus);
  return k === "hierarchy" ? "3d" : k;
};
