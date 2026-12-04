import { descendants } from "./model-schema.ts";
import { rendererRegistry } from "../skins/renderers.ts";
import type { SkinRule } from "../skins/registry.ts";
import { architectureKits, sceneArchitecture } from "./architecture-kits.ts";
import type { GraphNode, Society, Team } from "./schema.ts";
export { hasCity, isDelegation, isHousehold } from "../skins/renderers.ts";

export const knownSkin = (id: string | null | undefined): boolean => !!rendererRegistry.get(id);
export const chosenSkin = (s: Society, node: GraphNode | null | undefined = s): string | undefined =>
  node === s || node?.id === s.rootGroupId
    ? s.sceneRenderer || s.teams.find((t) => t.id === s.rootGroupId)?.sceneRenderer
    : node?.sceneRenderer;
const sameEngine = (a: string | undefined, b: string | undefined): boolean =>
  !!a && !!b && rendererRegistry.get(a)?.engine === rendererRegistry.get(b)?.engine;
// The skin a node is drawn in, before any layout pin: the project's resolves through detection.
const drawnIn = (s: Society, at: GraphNode): string | undefined => at === s ? sceneKind(s) : at.sceneRenderer;
// A skin is a costume: choosing another one on the same engine keeps the world's layout, so nothing
// the simulation reads moves. A skin on another engine lays the world out afresh, and so does a
// template naming the skin its world was made for (keepLayout false).
export function setSkin(s: Society, node: GraphNode, id: string | null | undefined, { keepLayout = true } = {}): void {
  if (id && !knownSkin(id)) throw Error("Choose a skin from the Library.");
  const at = node === s || node.id === s.rootGroupId ? s : node;
  const layout = at.worldLayout ?? drawnIn(s, at);
  if (id) at.sceneRenderer = id;
  else delete at.sceneRenderer;
  if (at === s) {
    const root = s.teams.find((t) => t.id === s.rootGroupId);
    if (root) delete root.sceneRenderer;
  }
  const skin = drawnIn(s, at);
  if (keepLayout && layout !== skin && sameEngine(layout, skin)) at.worldLayout = layout;
  else delete at.worldLayout;
}
// Choose a node's physical world layout independently of its visual skin.
// Matching the current skin clears the pin; another same-engine layout pins worldLayout;
// a layout on another engine replaces the skin and lays the world out afresh.
export function setLayout(s: Society, node: GraphNode, layout: string | null | undefined): void {
  if (layout && !knownSkin(layout)) throw Error("Choose a layout from the Library.");
  const at = node === s || node.id === s.rootGroupId ? s : node;
  const skin = drawnIn(s, at);
  if (!layout || layout === skin) {
    delete at.worldLayout;
    return;
  }
  if (sameEngine(layout, skin)) {
    at.worldLayout = layout;
    return;
  }
  setSkin(s, at, layout, { keepLayout: false });
}
export function sceneKind(s: Society | null | undefined): string {
  return rendererRegistry.resolve(s).id;
}
// The layout a node's geometry follows: the skin that laid it out, which a later skin only dresses.
export function nodeLayout(node: { worldLayout?: string | undefined; sceneRenderer?: string | undefined }): string | undefined {
  return node.worldLayout ?? node.sceneRenderer;
}
export function sceneLayout(s: Society | null | undefined): string {
  const skin = sceneKind(s), pinned = s?.worldLayout;
  return pinned && sameEngine(pinned, skin) ? pinned : skin;
}
// The architecture a skin's art set draws a world in when that skin only dresses another skin's layout:
// Roman Empire on a Metropolis layout draws Roman buildings, roads and carts. Undefined when the skin laid
// the world out itself, so the project's own architecture choice holds. Looks only: nothing compiled reads it.
export function dressedArchitecture(s: Society | null | undefined, artSet: string): string | undefined {
  return sceneLayout(s) !== sceneKind(s) && Object.hasOwn(architectureKits, artSet) ? artSet : undefined;
}

interface RendererScope { owner: Society | Team; renderer: SkinRule }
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
    worldLayout: owner.worldLayout,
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
