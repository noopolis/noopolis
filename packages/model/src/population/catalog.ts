// Population presets of a registry index, mirroring behavior/catalog.ts.
import { parseRegistryIndex, type PopulationEntry } from "../registry/entries.ts";
import type { PopulationPresets } from "./schema.ts";

export interface PopulationCatalog {
  all: readonly PopulationEntry[];
  preset: PopulationPresets;
  choices: [string, string][];
}

export function createPopulationCatalog(entries: readonly PopulationEntry[]): PopulationCatalog {
  const all = Object.freeze([...entries]);
  const preset: PopulationPresets = (slug, version) => {
    const entry = all.find((candidate) => candidate.slug === slug);
    if (entry && version && entry.version !== version)
      throw Error("population/" + slug + "@" + version + " is pinned but the registry has " + entry.version + ".");
    return entry?.settings;
  };
  const choices: [string, string][] = [["", "No crowd"], ...all.map((entry): [string, string] => ["population/" + entry.slug, entry.name])];
  return Object.freeze({ all, preset, choices });
}

/** The population catalog of a registry index read as unknown (registry.json). */
export function registryPopulationCatalog(index: unknown): PopulationCatalog {
  return createPopulationCatalog(parseRegistryIndex(index).entries.filter((entry): entry is PopulationEntry => entry.kind === "population"));
}
