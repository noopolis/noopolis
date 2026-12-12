// The skins the editor offers: the registry's skin entries joined with the model's skin rules.
import { createSkinCatalog, skinEntrySchema, type SkinCatalog } from "@noopolis/model";
import registry from "@noopolis/registry/registry.json" with { type: "json" };

// Registry generation has checked cross-entry references. The running editor needs only its skins here.
export const skins: SkinCatalog = createSkinCatalog(registry.entries.filter(entry => entry.kind === "skin").map(entry => skinEntrySchema.parse(entry)));
