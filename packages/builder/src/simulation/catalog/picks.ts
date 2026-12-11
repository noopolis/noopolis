// Our picks: the registry entries the home page and the preset chooser open on, in their own order, each with one
// plain line. The home page reads only #picks, so it carries no registry.
import { registryEntries } from "#registry";
import { registryPicks, type RegistryPick } from "@noopolis/model";
import type { Template } from "./catalog-types.ts";
import { registryTemplate } from "./presets.ts";

export type { RegistryPick };

export interface PickedPreset {
  readonly template: Template;
  readonly line: string;
}

/** The picked entries' Library templates, first pick first. */
export function pickedPresets(): PickedPreset[] {
  return registryPicks(registryEntries).map((pick) => ({ template: registryTemplate(pick.ref), line: pick.line }));
}

/** The Library template ids of the picks: the one way into each, so other lists leave them out. */
export const pickedIds = (): ReadonlySet<string> => new Set(registryPicks(registryEntries).map((pick) => pick.id));
