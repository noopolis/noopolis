// The population presets the editor offers and compile resolves: the registry's population entries, read on first use.
import { registryPopulationCatalog, type PopulationCatalog } from "@noopolis/model";
import registry from "@noopolis/registry/registry.json" with { type: "json" };

let catalog: PopulationCatalog | undefined;
const built = (): PopulationCatalog => catalog ??= registryPopulationCatalog(registry);

export const populations: PopulationCatalog = {
  get all() { return built().all; },
  preset: (slug, version) => built().preset(slug, version),
  get choices() { return built().choices; },
};
