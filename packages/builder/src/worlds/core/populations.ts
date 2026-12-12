// The population presets the editor offers and compile resolves: the registry's population entries, read on first use.
import { createPopulationCatalog, populationEntrySchema, type PopulationCatalog } from "@noopolis/model";
import registry from "@noopolis/registry/registry.json" with { type: "json" };

let catalog: PopulationCatalog | undefined;
const built = (): PopulationCatalog => catalog ??= createPopulationCatalog(registry.entries
  .filter(entry => entry.kind === "population").map(entry => populationEntrySchema.parse(entry)));

export const populations: PopulationCatalog = {
  get all() { return built().all; },
  preset: (slug, version) => built().preset(slug, version),
  get choices() { return built().choices; },
};
