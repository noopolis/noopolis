// The layout registry: a world's physical morphology (parcels, streets, canals, rooms), one axis apart from its
// skin (looks only) and its behavior (how it runs). Each layout is drawn by one engine; registry layout entries
// repeat the engine and add the name and description the editor shows.
import { entryRef, parseRegistryIndex, type EngineId, type LayoutEntry } from "../registry/entries.ts";

// `partOf`: the layout of the larger map this one is a part of (Almagro of Buenos Aires): New simulation offers the
// whole city, with what runs on the part among its ways to start.
export interface LayoutRule { id: string; engine: EngineId; family?: "modern" | "amsterdam" | "roman"; partOf?: string }

export const layoutRules: readonly LayoutRule[] = Object.freeze([
  { id: "city", engine: "street", family: "modern" },
  { id: "amsterdam", engine: "street", family: "amsterdam" },
  { id: "florence", engine: "street" },
  { id: "paris", engine: "street" },
  { id: "berlin", engine: "street" },
  { id: "tokyo", engine: "street" },
  { id: "new-york", engine: "street" },
  { id: "berlin-zehlendorf", engine: "street" },
  { id: "amsterdam-ndsm", engine: "street" },
  { id: "buenos-aires", engine: "street" },
  { id: "buenos-aires-almagro", engine: "street", partOf: "buenos-aires" },
  { id: "rome", engine: "street", family: "roman" },
  { id: "athens", engine: "street" },
  { id: "pompeii", engine: "street", family: "roman" },
  { id: "evian", engine: "street" },
  { id: "doral", engine: "street" },
  { id: "metropolis", engine: "street" },
  { id: "building", engine: "building", family: "modern" },
  { id: "summit", engine: "building" },
  { id: "mind", engine: "building" },
  { id: "hierarchy", engine: "hierarchy" },
  { id: "graph", engine: "hierarchy" },
] satisfies LayoutRule[]);

// The layout an engine lays a world out on when nothing chooses one.
export const engineLayouts: Readonly<Record<EngineId, string>> = Object.freeze({ street: "city", building: "building", hierarchy: "hierarchy" });

export interface LayoutRegistry<Definition extends LayoutRule = LayoutRule> {
  all: readonly Definition[];
  get: (id: string | null | undefined) => Definition | undefined;
}

export function createLayoutRegistry<Definition extends LayoutRule>(definitions: readonly Definition[]): LayoutRegistry<Definition> {
  const byId = new Map<string | null | undefined, Definition>();
  for (const definition of definitions) {
    if (!definition.id || byId.has(definition.id)) throw Error("Invalid or duplicate layout: " + definition.id);
    byId.set(definition.id, Object.freeze({ ...definition }));
  }
  return Object.freeze({ all: Object.freeze([...byId.values()]), get: (id: string | null | undefined) => byId.get(id) });
}

export const layoutRegistry = createLayoutRegistry(layoutRules);
export const knownLayout = (id: string | null | undefined): boolean => !!layoutRegistry.get(id);
export const layoutEngine = (id: string | null | undefined): EngineId | undefined => layoutRegistry.get(id)?.engine;
export const isStreetLayout = (id: string | null | undefined): boolean => layoutEngine(id) === "street";

export interface LayoutDefinition extends LayoutRule { name: string; description: string; tags: readonly string[] }
export interface LayoutCatalog extends LayoutRegistry<LayoutDefinition> {
  // The layouts one engine draws, for a layout picker.
  forEngine: (engine: EngineId | undefined) => readonly LayoutDefinition[];
}

export function createLayoutCatalog(entries: readonly LayoutEntry[], rules: readonly LayoutRule[] = layoutRules): LayoutCatalog {
  const byId = new Map(rules.map((rule) => [rule.id, rule]));
  const definitions = entries.map((entry): LayoutDefinition => {
    const rule = byId.get(entry.slug);
    if (!rule) throw Error("No layout rule for " + entryRef(entry) + ".");
    if (rule.engine !== entry.engine) throw Error(entryRef(entry) + " is drawn by the " + rule.engine + " engine.");
    return { ...rule, name: entry.name, description: entry.description, tags: entry.tags };
  });
  const missing = rules.filter((rule) => !entries.some((entry) => entry.slug === rule.id));
  if (missing.length) throw Error("No registry layout entry for " + missing.map((rule) => rule.id).join(", ") + ".");
  const registry = createLayoutRegistry(definitions);
  return Object.freeze({ ...registry, forEngine: (engine: EngineId | undefined) => registry.all.filter((layout) => layout.engine === engine) });
}

/** The layout catalog of a registry index read as unknown (registry.json). */
export function registryLayoutCatalog(index: unknown): LayoutCatalog {
  return createLayoutCatalog(parseRegistryIndex(index).entries.filter((entry): entry is LayoutEntry => entry.kind === "layout"));
}
