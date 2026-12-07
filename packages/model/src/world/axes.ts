// The three independent world axes of a node: its layout (physical morphology), its skin (looks only, whose
// art set is the one look axis) and its behavior (how it runs). Each resolves up the group lineage: the
// node's own field, then a district record with the node's id, then its parents, then the project.
// Mutations touch one axis each; applyBlueprint is the one edit that sets layout and skin together.
import { behaviorRefSchema } from "../behavior/behavior.ts";
import { rendererRegistry } from "../skins/renderers.ts";
import type { District, GraphNode, Society, Team } from "../project/schema.ts";
import { blueprintRegistry } from "./blueprints.ts";
import { engineLayouts, knownLayout, layoutEngine, layoutRegistry } from "./layouts.ts";

type AxisNode = Society | Team;
export type WorldAxis = "layout" | "skin" | "behavior";

export const knownSkin = (id: string | null | undefined): boolean => !!rendererRegistry.get(id);
export const sceneKind = (s: Society | null | undefined): string => rendererRegistry.resolve(s).id;

const projectScope = (s: Society, node: GraphNode | null | undefined): boolean => !node || node === s || node.id === s.rootGroupId;
// The node that holds a node's axes: the project holds its root group's.
const holder = (s: Society, node: GraphNode): AxisNode =>
  projectScope(s, node) ? s : s.teams.find((team) => team.id === node.id) ?? s;
const rootOf = (s: Society): Team | undefined => s.teams.find((team) => team.id === s.rootGroupId);

export const districtRecord = (s: Society, id: string | null | undefined): District | undefined =>
  id ? s.districts?.find((district) => district.id === id) : undefined;

// The groups from a node up to (not including) the project root, nearest first.
function lineage(s: Society, node: GraphNode | null | undefined): Team[] {
  const groups = new Map<string | null, Team>(s.teams.map((team) => [team.id, team]));
  const chain: Team[] = [];
  for (let group = node ? groups.get(node.id) : undefined; group && group.id !== s.rootGroupId && !chain.includes(group);
    group = groups.get(group.parentId))
    chain.push(group);
  return chain;
}

// The skin a node names itself (or its district names for it), without inheritance.
export function ownSkin(s: Society, node: GraphNode): string | undefined {
  if (projectScope(s, node)) return [s.sceneRenderer, rootOf(s)?.sceneRenderer].find(knownSkin);
  return [node.sceneRenderer, districtRecord(s, node.id)?.skin].find(knownSkin);
}
// The layout a node names itself (or its district names for it), without inheritance.
export function ownLayout(s: Society, node: GraphNode): string | undefined {
  if (projectScope(s, node)) return [s.worldLayout, rootOf(s)?.worldLayout].find(knownLayout);
  return [node.worldLayout, districtRecord(s, node.id)?.layout].find(knownLayout);
}

// The skin a node chose itself; for the project, the project's (or its root group's) own skin.
export const chosenSkin = (s: Society, node: GraphNode | null | undefined = s): string | undefined =>
  node ? ownSkin(s, node) : undefined;

/** The skin a node is drawn in: its own, a district's, a parent's, then the project's. */
export function resolvedSkin(s: Society, node: GraphNode | null | undefined = s): string {
  for (const group of lineage(s, node)) {
    const own = ownSkin(s, group);
    if (own) return own;
  }
  return sceneKind(s);
}

/** The art set a node is drawn with: its skin's. The only look axis. */
export const resolvedArtSet = (s: Society, node: GraphNode | null | undefined = s): string =>
  rendererRegistry.get(resolvedSkin(s, node))?.artSet ?? rendererRegistry.resolve(null).artSet;

// The layout a skin's world is laid out on when nothing chooses one: the engine's default layout, except that a
// building or hierarchy skin with a layout of its own name (summit, mind) is laid out on it.
export function skinLayout(skin: string | null | undefined): string {
  const rule = rendererRegistry.get(skin) ?? rendererRegistry.resolve(null);
  return rule.engine !== "street" && layoutEngine(rule.id) === rule.engine ? rule.id : engineLayouts[rule.engine];
}

/** The layout a node's geometry follows: the nearest chosen layout its skin's engine can draw, else the default. */
export function resolvedLayout(s: Society, node: GraphNode | null | undefined = s): string {
  const skin = resolvedSkin(s, node), engine = rendererRegistry.get(skin)?.engine;
  for (const group of [...lineage(s, node), s]) {
    const own = ownLayout(s, group);
    if (own && layoutEngine(own) === engine) return own;
  }
  return skinLayout(skin);
}
export const sceneLayout = (s: Society | null | undefined): string => (s ? resolvedLayout(s, s) : skinLayout(null));

/** A node's own layout choice, else the default layout of its own skin; undefined when it names neither. */
export function nodeLayout(node: { worldLayout?: string | undefined; sceneRenderer?: string | undefined }): string | undefined {
  if (knownLayout(node.worldLayout)) return node.worldLayout;
  return knownSkin(node.sceneRenderer) ? skinLayout(node.sceneRenderer) : undefined;
}

/** The behavior reference a node runs by: its own, a district's, a parent's, then the project's. */
export function resolvedBehavior(s: Society, node: GraphNode | null | undefined = s): string | undefined {
  for (const group of lineage(s, node)) {
    const own = group.behavior ?? districtRecord(s, group.id)?.behavior;
    if (own) return own;
  }
  return s.behavior;
}

// A blueprint tag stays only while the node still carries exactly what the blueprint set.
function keepBlueprint(at: AxisNode): void {
  const blueprint = blueprintRegistry.get(at.blueprint);
  if (at.blueprint !== undefined && (!blueprint || blueprint.skin !== at.sceneRenderer || blueprint.layout !== at.worldLayout))
    delete at.blueprint;
}

/** Changes only a node's skin (looks). A layout already in effect is pinned first, so a namesake layout such as summit or mind does not follow the new skin. */
export function setSkin(s: Society, node: GraphNode, id: string | null | undefined): void {
  if (id && !knownSkin(id)) throw Error("Choose a skin from the Library.");
  const at = holder(s, node);
  // Pin the layout actually being drawn. A stored layout from another engine is not in effect, so a
  // namesake layout such as summit must stay when the skin changes to another skin of that engine.
  const drawn = resolvedLayout(s, at);
  const chosen = ownLayout(s, at);
  const nextEngine = id ? rendererRegistry.get(id)?.engine : undefined;
  if (!chosen || (nextEngine && layoutEngine(chosen) !== nextEngine && layoutEngine(drawn) === nextEngine)) at.worldLayout = drawn;
  if (id) at.sceneRenderer = id;
  else delete at.sceneRenderer;
  if (at === s) delete rootOf(s)?.sceneRenderer;
  keepBlueprint(at);
}

// The skin a layout on another engine is drawn in: the skin of the same name, else the engine's first skin.
function skinForLayout(layout: string): string | undefined {
  const engine = layoutEngine(layout), named = rendererRegistry.get(layout);
  return named && named.engine === engine ? named.id : rendererRegistry.all.find((skin) => skin.engine === engine)?.id;
}

/** Changes only a node's layout, from the layout registry. The skin changes only when its engine cannot draw it. */
export function setLayout(s: Society, node: GraphNode, layout: string | null | undefined): void {
  if (layout && !knownLayout(layout)) throw Error("Choose a layout from the Library.");
  const at = holder(s, node);
  if (at === s) delete rootOf(s)?.worldLayout;
  if (!layout) delete at.worldLayout;
  else {
    at.worldLayout = layout;
    if (rendererRegistry.get(resolvedSkin(s, at))?.engine !== layoutEngine(layout)) {
      const skin = skinForLayout(layout);
      if (skin) at.sceneRenderer = skin;
    }
  }
  keepBlueprint(at);
}

/**
 * Applies a blueprint to a node in one edit: its layout, its skin and the blueprint tag. The behavior follows the
 * blueprint (its bundled one, or none for today's defaults) while the node runs by none of its own or by the one the
 * previous blueprint bundled; a behavior the user chose stays. People, groups, place ids and every other field stay.
 */
export function applyBlueprint(s: Society, node: GraphNode, id: string): void {
  const blueprint = blueprintRegistry.get(id);
  if (!blueprint) throw Error("Choose a world preset from the Library.");
  const at = holder(s, node);
  const previous = blueprintRegistry.get(at.blueprint ?? (at === s ? rootOf(s)?.blueprint : undefined));
  Object.assign(at, { worldLayout: blueprint.layout, sceneRenderer: blueprint.skin, blueprint: blueprint.id });
  if (at === s) {
    const root = rootOf(s);
    if (root) for (const key of ["sceneRenderer", "worldLayout", "blueprint"] as const) delete root[key];
  }
  if (at.behavior !== undefined && at.behavior !== previous?.behavior) return;
  if (blueprint.behavior) at.behavior = blueprint.behavior;
  else delete at.behavior;
}

/** Sets or clears (empty or undefined) one axis override on a district record, creating the record when needed. */
export function setDistrictOverride(s: Society, id: string, axis: WorldAxis, value: string | null | undefined): void {
  if (value && axis === "layout" && !knownLayout(value)) throw Error("Choose a layout from the Library.");
  if (value && axis === "skin" && !knownSkin(value)) throw Error("Choose a skin from the Library.");
  if (value && axis === "behavior") behaviorRefSchema.parse(value);
  const record = districtRecord(s, id);
  if (!value) {
    if (record) delete record[axis];
    return;
  }
  if (record) record[axis] = value;
  else (s.districts ??= []).push({ id, [axis]: value });
}

// The street art sets: what a street skin can paint over any street layout.
const streetArt = new Set(rendererRegistry.all.filter((skin) => skin.engine === "street").map((skin) => skin.artSet));
export const layoutFamilies = ["modern", "amsterdam", "roman"] as const;
export type LayoutFamily = (typeof layoutFamilies)[number];
const isFamily = (value: unknown): value is LayoutFamily => layoutFamilies.some((family) => family === value);

/**
 * The layout family a node's world is laid out and run by: "amsterdam" inside an Amsterdam layout, "roman" inside a
 * Rome layout, else "modern". A layout fact (streets, vehicles, names), never looks: a skin never changes it.
 * A branch handed to an engine carries its owner's family as `layoutFamily`, which sceneSubtree derives.
 */
export function layoutFamily(project: Society, node: GraphNode = project): LayoutFamily {
  for (const group of lineage(project, node)) {
    const family = layoutRegistry.get(ownLayout(project, group))?.family;
    if (family) return family;
  }
  const rootLayout = ownLayout(project, project) ?? resolvedLayout(project, project);
  const rootFamily = layoutRegistry.get(rootLayout)?.family;
  if (rootFamily && rootFamily !== "modern") return rootFamily;
  const carried: unknown = project["layoutFamily"];
  return isFamily(carried) ? carried : "modern";
}

/** @deprecated Read layoutFamily (how the world is laid out and runs) or resolvedArtSet (how it looks). */
export const sceneArchitecture: (project: Society, node?: GraphNode, groups?: ReadonlyMap<string | null | undefined, GraphNode>) => string =
  (project, node = project) => layoutFamily(project, node);

/** @deprecated The skin's art set when it is a street art set; the layout never forces its own looks. */
export function dressedArchitecture(_project: Society | null | undefined, artSet: string): string | undefined {
  return streetArt.has(artSet) ? artSet : undefined;
}
