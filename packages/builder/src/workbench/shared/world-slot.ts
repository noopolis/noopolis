// The world view a page can show without importing the world pane: the app passes it as a render prop.
import type * as React from "react";
import type { Society } from "@noopolis/model";
import type { ProjectView } from "./view-state.ts";

// Selects a node from the world: reveal opens the inspector on small screens; keepScene keeps the world.
export type InspectNode = (id: string, reveal?: boolean, showInspector?: boolean, keepScene?: boolean) => void;

// The camera of a mounted world.
export interface WorldCamera { zoom(step: number): void; fit(): void }

export interface WorldSlotProps {
  project: Society;
  ui: ProjectView;
  // Names the previewed skin on the title card, which leads back to the Library.
  previewTitle: string;
  inspect: InspectNode;
  actions: { focusChanged(): void };
  // Keep the mounted world when only the focus changed.
  keepWorld: boolean;
  onMount(camera: WorldCamera | null): void;
}

export type WorldSlot = (props: WorldSlotProps) => React.ReactNode;
