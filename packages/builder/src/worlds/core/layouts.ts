// The layouts and world presets the editor offers: the registry's layout and blueprint entries joined with the
// model's rules. A layout is physical morphology, a skin looks only, a blueprint both in one click.
import { registryBlueprintCatalog, registryLayoutCatalog, type BlueprintCatalog, type LayoutCatalog } from "@noopolis/model";
import registry from "@noopolis/registry/registry.json" with { type: "json" };

export const layouts: LayoutCatalog = registryLayoutCatalog(registry);
export const blueprints: BlueprintCatalog = registryBlueprintCatalog(registry);
