// The behavior presets the editor offers and compile resolves: the registry's behavior entries.
import { registryBehaviorCatalog, type BehaviorCatalog } from "@noopolis/model";
import registry from "@noopolis/registry/registry.json" with { type: "json" };

export const behaviors: BehaviorCatalog = registryBehaviorCatalog(registry);
