// The workspace views the map header offers, shared by the header and its static shell. A view with a short label shows
// it on the narrowest phones; its full label stays its accessible name.
import type { IconName } from "@noopolis/ui";

export const WORKSPACE_VIEWS: readonly (readonly [id: string, label: string, icon: IconName, short?: string])[] = [
  ["3d", "World", "globe"],
  ["map", "Team graph", "nodes", "Graph"],
  ["split", "Split", "split"],
];
