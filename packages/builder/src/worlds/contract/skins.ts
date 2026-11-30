// The skins the editor offers: the registry's skin entries joined with the model's skin rules.
import { registrySkinCatalog, type SkinCatalog } from "@noopolis/model";
import registry from "@noopolis/registry/registry.json" with { type: "json" };

export const skins: SkinCatalog = registrySkinCatalog(registry);
