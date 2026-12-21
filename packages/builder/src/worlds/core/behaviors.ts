// The behavior presets the editor offers and compile resolves: the registry's behavior entries, read on first use
// (checking them is a few milliseconds the page's first task need not spend).
import { behaviorEntrySchema, createBehaviorCatalog, type BehaviorCatalog } from "@noopolis/model";
import registry from "@noopolis/registry/registry.json" with { type: "json" };

let catalog: BehaviorCatalog | undefined;
const built = (): BehaviorCatalog => catalog ??= createBehaviorCatalog(registry.entries
  .filter(entry => entry.kind === "behavior").map(entry => behaviorEntrySchema.parse(entry)));

export const behaviors: BehaviorCatalog = {
  get all() { return built().all; },
  preset: (slug, version) => built().preset(slug, version),
  get choices() { return built().choices; },
};
