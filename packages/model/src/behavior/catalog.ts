// The behavior presets of a registry index, and the lookup compile uses to resolve a project's reference.
import { parseRegistryIndex, type BehaviorEntry } from "../registry/entries.ts";
import type { BehaviorPresets } from "./behavior.ts";

export interface BehaviorCatalog {
  // The presets in Library order.
  all: readonly BehaviorEntry[];
  preset: BehaviorPresets;
  // Options for a behavior picker, today's defaults first.
  choices: [string, string][];
}

export function createBehaviorCatalog(entries: readonly BehaviorEntry[]): BehaviorCatalog {
  const all = Object.freeze([...entries]);
  const preset: BehaviorPresets = (slug, version) => {
    const entry = all.find((candidate) => candidate.slug === slug);
    if (entry && version && entry.version !== version) throw Error("behavior/" + slug + "@" + version + " is pinned but the registry has " + entry.version + ".");
    return entry?.settings;
  };
  const choices: [string, string][] = [["", "Default (today's behavior)"], ...all.map((entry): [string, string] => ["behavior/" + entry.slug, entry.name])];
  return Object.freeze({ all, preset, choices });
}

/** The behavior catalog of a registry index read as unknown (registry.json). */
export function registryBehaviorCatalog(index: unknown): BehaviorCatalog {
  return createBehaviorCatalog(parseRegistryIndex(index).entries.filter((entry): entry is BehaviorEntry => entry.kind === "behavior"));
}
