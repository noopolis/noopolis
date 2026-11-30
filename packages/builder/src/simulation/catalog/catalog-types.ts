// The shapes the Library catalog hands out: templates captured from a project or a registry entry.
import type { RegistryEntry, RegistryKind, Society, TeamSnapshot } from "@noopolis/model";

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
  // The skin a project created from this template names.
  skin?: string;
  // Where the Library lists it, when that differs from its document type.
  libraryKind?: RegistryKind;
}

// Anything the Library shows: a template, or a saved item whose definition carries a society.
export interface LibraryItem extends Partial<Template> {
  id: string;
  name: string;
  definition?: { society?: Society | undefined } | undefined;
  cached?: { society?: Society | undefined } | undefined;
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
