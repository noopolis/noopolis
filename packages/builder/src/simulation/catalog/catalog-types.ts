// The shapes the Library catalog hands out: templates captured from a project or a registry entry.
import type { AssetMember, ConnectionInput, LibraryDefinition, RegistryEntry, RegistryKind, Society, TeamSnapshot } from "@noopolis/model";

// An organization entry read from its Spawnfile source/ folder.
export interface OrganizationExample {
  slug: string;
  design: Society;
}

// A Library template: a team snapshot plus what it needs to open as a project of its own.
export interface Template extends TeamSnapshot {
  // A whole society saved as a template opens as a copy of this society.
  societyPreset?: Society;
  // The registry organization the template came from.
  marketplaceSlug?: string;
  // The project's own fields (description, live session, skin) when the template is a project's root group.
  projectSettings?: Partial<Society>;
  worldFiles?: Record<string, string>;
  follows?: unknown[];
  // The skin a project created from this template names, the layout it is laid out on and the behavior preset it runs by.
  skin?: string;
  layout?: string;
  behavior?: string;
  // Where the Library lists it, when that differs from its document type.
  libraryKind?: RegistryKind;
}

// Anything the Library shows: a template, a skin, a simulation package, or an entry whose definition
// (or the copy cached from its URL) carries a design, an agent or an asset.
export interface LibraryItem extends Partial<Template> {
  id: string;
  name: string;
  kind?: string | undefined;
  description?: string | undefined;
  icon?: string | undefined;
  definition?: LibraryDefinition | undefined;
  cached?: LibraryDefinition | undefined;
  // An entry of an imported library, and that library's name.
  shared?: boolean | undefined;
  sourceName?: string | undefined;
  url?: string | undefined;
  // An asset's server connection or member references when stored directly on the item.
  server?: ConnectionInput | undefined;
  members?: AssetMember[] | undefined;
  // A simulation package's declarations.
  variables?: unknown;
  generators?: unknown;
  rules?: unknown;
}

// What `#registry` provides (scripts/marketplace.js in Node, a virtual module under Vite).
export interface RegistrySource {
  organizationExamples: readonly OrganizationExample[];
  registryEntries: readonly RegistryEntry[];
  registryProjects: Readonly<Record<string, Society>>;
}

// The workspace a project list is drawn from.
export interface ProjectLibrary {
  societies: Society[];
  favourites: Template[];
}

// The view fields that pick where a Library item lands.
export interface PlacementFocus {
  presetParent?: string | null | undefined;
  focus: string;
}
