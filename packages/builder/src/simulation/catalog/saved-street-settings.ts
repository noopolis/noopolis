import { layoutFamily, sceneLayout } from "@noopolis/model";
import { historicalWorld } from "../world/index.ts";
import type { Society } from "@noopolis/model";

// The parts of a saved Simfile world that say whether it already runs street traffic.
export interface TrafficWorld {
  variables?: Record<string, unknown> | undefined;
  generators?: Record<string, unknown> | undefined;
}

export function streetTrafficSetting(
  project: Society, world: TrafficWorld, input: { publicVariables: string[] },
): "source" | "on" | "off" | null {
  if (!["city", "metropolis"].includes(sceneLayout(project)) || layoutFamily(project) !== "modern" || historicalWorld(project)) return null;
  if (world.variables?.street_traffic_distance || world.generators?.street_traffic_odometer) return "source";
  return input.publicVariables.includes("street_traffic_distance") ? "on" : "off";
}
