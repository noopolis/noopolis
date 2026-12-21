// The layouts and world presets the editor offers: the registry's layout and blueprint entries joined with the
// model's rules. A layout is physical morphology, a skin looks only, a blueprint both in one click.
import { blueprintEntrySchema, createBlueprintCatalog, createLayoutCatalog, layoutEntrySchema, type BlueprintCatalog, type LayoutCatalog } from "@noopolis/model";
import registry from "@noopolis/registry/registry.json" with { type: "json" };

export const layouts: LayoutCatalog = createLayoutCatalog(registry.entries
  .filter(entry => entry.kind === "layout").map(entry => layoutEntrySchema.parse(entry)));
export const blueprints: BlueprintCatalog = createBlueprintCatalog(registry.entries
  .filter(entry => entry.kind === "blueprint").map(entry => blueprintEntrySchema.parse(entry)));
