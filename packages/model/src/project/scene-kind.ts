// Which skin draws which branch of a project: the scope a focused group is drawn in and the branch handed to an
// engine. The world axes themselves (layout, skin, behavior) resolve in ../world/axes.ts.
import { descendants } from "./model-schema.ts";
import { rendererRegistry } from "../skins/renderers.ts";
import type { SkinRule } from "../skins/registry.ts";
import { layoutFamily, ownSkin, resolvedLayout, resolvedSkin } from "../world/axes.ts";
import { layoutEngine } from "../world/layouts.ts";
import type { Society, Team } from "./schema.ts";
export { hasCity, isDelegation, isHousehold } from "../skins/renderers.ts";
export {
  applyBlueprint, chosenSkin, districtRecord, dressedArchitecture, knownSkin, layoutFamilies, layoutFamily, nodeLayout, ownLayout, ownSkin, resolvedArtSet,
  resolvedBehavior, resolvedLayout, resolvedSkin, sceneArchitecture, sceneKind, sceneLayout, setDistrictOverride, setLayout,
  setSkin, skinLayout, type LayoutFamily, type WorldAxis,
} from "../world/axes.ts";

interface RendererScope { owner: Society | Team; renderer: SkinRule }
function scopedRenderer(s: Society, focus: string | null | undefined, compose = false): RendererScope {
  const projectRenderer = rendererRegistry.resolve(s);
  const projectScope: RendererScope = { owner: s, renderer: projectRenderer };
  if (!focus || focus === s.id || focus === s.rootGroupId) return projectScope;
  const groups = new Map<string | null, Team>(s.teams.map(t => [t.id, t]));
  let automatic: RendererScope | undefined;
  const declared: RendererScope[] = [];
  for (let group = groups.get(focus); group && group.id !== s.rootGroupId; group = groups.get(group.parentId)) {
    const explicit = rendererRegistry.get(ownSkin(s, group));
    if (explicit) {
      if (!compose) return { owner: group, renderer: explicit };
      declared.push({ owner: group, renderer: explicit });
    }
    if (!automatic && projectRenderer.id === "hierarchy" && !ownSkin(s, s)) {
      const matched = rendererRegistry.forGroup(group);
      if (matched) automatic = { owner: group, renderer: matched };
    }
  }
  if (!declared.length) return automatic || projectScope;
  let world = projectScope;
  // A world embeds a part whose layout it can lay out inside itself (a Metropolis city inside the empire).
  for (const part of declared.reverse())
    if (!world.renderer.embeds?.includes(resolvedLayout(s, part.owner))) world = part;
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
// The axes a branch is drawn with. The kind asked for is the owner's own skin, a layout on the owner's engine (an
// engine laying a settlement out as a Metropolis keeps the settlement's looks), or a skin on another engine.
function branchAxes(s: Society, owner: Team, kind: string): { sceneRenderer: string; worldLayout: string } {
  const skin = resolvedSkin(s, owner), layout = resolvedLayout(s, owner);
  if (kind === skin) return { sceneRenderer: skin, worldLayout: layout };
  if (layoutEngine(kind) && layoutEngine(kind) === rendererRegistry.get(skin)?.engine) return { sceneRenderer: skin, worldLayout: kind };
  return { sceneRenderer: kind, worldLayout: layout };
}

export function sceneSubtree(s: Society, owner: Society | Team, skin: string, keepRoot = !!rendererRegistry.get(skin)?.keepsRoot(owner as Team)): Society {
  if (owner === s) return s;
  const group = owner as Team;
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
    ...branchAxes(s, group, skin),
    layoutFamily: layoutFamily(s, group),
    cityLandscape: sceneLandscape(s, owner),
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
