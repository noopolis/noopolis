// The blueprint registry: one-click world presets that bundle one layout, one skin and optionally one behavior.
// Applying a blueprint sets all of them in one edit; the three axes stay independently editable afterwards.
import { entryRef, parseEntryRef, parseRegistryIndex, type BlueprintEntry } from "../registry/entries.ts";
import { rendererRegistry } from "../skins/renderers.ts";
import { layoutRegistry } from "./layouts.ts";

export interface BlueprintRule {
  id: string;
  layout: string;
  skin: string;
  // A behavior reference (behavior/<slug>), applied unless the node runs by a behavior the user chose.
  behavior?: string;
}

export const blueprintRules: readonly BlueprintRule[] = Object.freeze([
  { id: "city", layout: "city", skin: "city" },
  { id: "amsterdam", layout: "amsterdam", skin: "amsterdam", behavior: "behavior/amsterdam-cycle" },
  { id: "florence", layout: "florence", skin: "florence", behavior: "behavior/florence-ztl" },
  { id: "paris", layout: "paris", skin: "paris", behavior: "behavior/paris-transit" },
  { id: "berlin", layout: "berlin", skin: "berlin", behavior: "behavior/modern-city" },
  { id: "tokyo", layout: "tokyo", skin: "tokyo", behavior: "behavior/tokyo-transit" },
  { id: "new-york", layout: "new-york", skin: "new-york", behavior: "behavior/modern-city" },
  { id: "berlin-zehlendorf", layout: "berlin-zehlendorf", skin: "berlin", behavior: "behavior/modern-city" },
  { id: "amsterdam-ndsm", layout: "amsterdam-ndsm", skin: "amsterdam", behavior: "behavior/amsterdam-cycle" },
  { id: "buenos-aires", layout: "buenos-aires", skin: "city", behavior: "behavior/modern-city" },
  { id: "buenos-aires-almagro", layout: "buenos-aires-almagro", skin: "city", behavior: "behavior/modern-city" },
  { id: "rome", layout: "rome", skin: "rome", behavior: "behavior/historical-rome" },
  { id: "athens", layout: "athens", skin: "athens", behavior: "behavior/classical-athens" },
  { id: "pompeii", layout: "pompeii", skin: "pompeii", behavior: "behavior/pompeii-ad79" },
  { id: "evian", layout: "evian", skin: "evian", behavior: "behavior/modern-city" },
  { id: "doral", layout: "doral", skin: "doral", behavior: "behavior/modern-city" },
  { id: "metropolis", layout: "metropolis", skin: "metropolis" },
] satisfies BlueprintRule[]);

export interface BlueprintRegistry<Definition extends BlueprintRule = BlueprintRule> {
  all: readonly Definition[];
  get: (id: string | null | undefined) => Definition | undefined;
}

export function createBlueprintRegistry<Definition extends BlueprintRule>(definitions: readonly Definition[]): BlueprintRegistry<Definition> {
  const byId = new Map<string | null | undefined, Definition>();
  for (const definition of definitions) {
    const layout = layoutRegistry.get(definition.layout), skin = rendererRegistry.get(definition.skin);
    if (!definition.id || byId.has(definition.id)) throw Error("Invalid or duplicate blueprint: " + definition.id);
    if (!layout || !skin) throw Error("Blueprint " + definition.id + " names an unknown layout or skin.");
    if (layout.engine !== skin.engine) throw Error("Blueprint " + definition.id + " pairs a " + layout.engine + " layout with a " + skin.engine + " skin.");
    byId.set(definition.id, Object.freeze({ ...definition }));
  }
  return Object.freeze({ all: Object.freeze([...byId.values()]), get: (id: string | null | undefined) => byId.get(id) });
}

export const blueprintRegistry = createBlueprintRegistry(blueprintRules);
export const knownBlueprint = (id: string | null | undefined): boolean => !!blueprintRegistry.get(id);

export interface BlueprintDefinition extends BlueprintRule { name: string; description: string; tags: readonly string[] }
export type BlueprintCatalog = BlueprintRegistry<BlueprintDefinition>;

// Joins registry blueprint entries with the model's rules; an entry must bundle exactly what its rule bundles.
export function createBlueprintCatalog(entries: readonly BlueprintEntry[], rules: readonly BlueprintRule[] = blueprintRules): BlueprintCatalog {
  const byId = new Map(rules.map((rule) => [rule.id, rule]));
  const definitions = entries.map((entry): BlueprintDefinition => {
    const rule = byId.get(entry.slug);
    if (!rule) throw Error("No blueprint rule for " + entryRef(entry) + ".");
    const named = { layout: parseEntryRef(entry.layout).slug, skin: parseEntryRef(entry.skin).slug, behavior: entry.behavior };
    if (named.layout !== rule.layout || named.skin !== rule.skin || named.behavior !== rule.behavior)
      throw Error(entryRef(entry) + " must bundle layout/" + rule.layout + " and skin/" + rule.skin + (rule.behavior ? " with " + rule.behavior : "") + ".");
    return { ...rule, name: entry.name, description: entry.description, tags: entry.tags };
  });
  const missing = rules.filter((rule) => !entries.some((entry) => entry.slug === rule.id));
  if (missing.length) throw Error("No registry blueprint entry for " + missing.map((rule) => rule.id).join(", ") + ".");
  return createBlueprintRegistry(definitions);
}

/** The blueprint catalog of a registry index read as unknown (registry.json). */
export function registryBlueprintCatalog(index: unknown): BlueprintCatalog {
  return createBlueprintCatalog(parseRegistryIndex(index).entries.filter((entry): entry is BlueprintEntry => entry.kind === "blueprint"));
}
