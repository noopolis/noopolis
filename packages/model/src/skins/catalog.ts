// Joins the registry's skin entries with the model's skin rules into the catalog the editor shows.
import { entryRef, parseRegistryIndex, type SkinEntry } from "../registry/entries.ts";
import type { HouseType } from "./skin-dressing.ts";
import { createRendererRegistry, type RendererRegistry, type SkinRule } from "./registry.ts";
import { defaultSkin, fallbackSkin, skinRules } from "./renderers.ts";

export interface SkinDefinition extends SkinRule {
  name: string;
  description: string;
  tab: string;
  icon: string;
  // kind/slug of the entry the Library shows as this skin's example.
  preview: string;
  tags: readonly string[];
  vocabulary: Readonly<Record<string, string>>;
  transport: SkinEntry["transport"];
  networks: SkinEntry["networks"];
  furniture: NonNullable<SkinEntry["furniture"]>;
  places: NonNullable<SkinEntry["places"]>;
  characters?: SkinEntry["characters"];
  houseType?: HouseType | undefined;
}

export interface SkinCatalog extends RendererRegistry<SkinDefinition> {
  // Options for a skin picker, automatic first.
  choices: [string, string][];
}

export function createSkinCatalog(entries: readonly SkinEntry[], rules: readonly SkinRule[] = skinRules): SkinCatalog {
  const byId = new Map(rules.map((rule) => [rule.id, rule]));
  const definitions = entries.map((entry): SkinDefinition => {
    const rule = byId.get(entry.slug);
    if (!rule) throw Error("No skin rule for " + entryRef(entry) + ".");
    if (rule.engine !== entry.look.engine) throw Error(entryRef(entry) + " is drawn by the " + rule.engine + " engine.");
    if (rule.artSet !== entry.look.artSet) throw Error(entryRef(entry) + " is drawn in the " + rule.artSet + " art set.");
    return {
      ...rule, name: entry.name, description: entry.description, tab: entry.picker.tab, icon: entry.picker.icon,
      preview: entry.preview, tags: entry.tags, vocabulary: entry.vocabulary,
      transport: entry.transport, networks: entry.networks, furniture: entry.furniture ?? {},
      places: entry.places ?? {},
      ...(entry.characters && { characters: entry.characters }),
      ...(entry.look.houseType && { houseType: entry.look.houseType }),
    };
  });
  const missing = rules.filter((rule) => !entries.some((entry) => entry.slug === rule.id));
  if (missing.length) throw Error("No registry skin entry for " + missing.map((rule) => rule.id).join(", ") + ".");
  const registry = createRendererRegistry(definitions, fallbackSkin, defaultSkin);
  const choices: [string, string][] = [
    ["", "Automatic (match the project)"],
    ...registry.all.map((skin): [string, string] => [skin.id, skin.name]),
  ];
  return Object.freeze({ ...registry, choices });
}

/** The skin catalog of a registry index read as unknown (registry.json). */
export function registrySkinCatalog(index: unknown): SkinCatalog {
  return createSkinCatalog(parseRegistryIndex(index).entries.filter((entry): entry is SkinEntry => entry.kind === "skin"));
}
