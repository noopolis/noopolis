// Our picks: the registry entries the preset chooser opens on, in their own order, each with one plain line.
import { registryEntries } from "#registry";
import { entryRef, type RegistryEntry } from "@noopolis/model";
import type { Template } from "./catalog-types.ts";
import { registryTemplate } from "./presets.ts";

export interface PickedPreset {
  readonly template: Template;
  readonly line: string;
}

type PickedEntry = Extract<RegistryEntry, { pick?: unknown }> & { pick: { order: number; line: string } };
const isPicked = (entry: RegistryEntry): entry is PickedEntry => "pick" in entry && !!entry.pick;

/** The picked entries' Library templates, first pick first. */
export function pickedPresets(): PickedPreset[] {
  return registryEntries
    .filter(isPicked)
    .sort((a, b) => a.pick.order - b.pick.order)
    .map((entry) => ({ template: registryTemplate(entryRef(entry)), line: entry.pick.line }));
}
