import { layoutFamily, sceneLayout } from "@noopolis/model";
import { historicalWorld } from "../world/index.ts";
import type { Society } from "@noopolis/model";
import { addCanalRoutines, canAddCanalRoutines, type SavedWorld } from "./canal-routines.ts";
import { canalWard } from "./canal-ward.ts";

// The parts of a saved Simfile world that say whether it already runs street traffic.
export interface TrafficWorld {
  variables?: Record<string, unknown> | undefined;
  generators?: Record<string, unknown> | undefined;
}

export function adoptSavedCanalRoutines(project: Society, world?: SavedWorld | null): void {
  if (!canAddCanalRoutines(project, world)) return;
  const fullWard = canalWard();
  const districts = new Set(project.teams.map(team => team.id));
  const homes = fullWard.teams.filter(team => team.groupType === "Household");
  // The original timetable depends on how many districts existed. Deleted
  // or added households within a district must not change that comparison.
  const count = homes.findLastIndex(home => (home.parentId !== null && districts.has(home.parentId)) || districts.has(home.id)) + 1;
  addCanalRoutines(project, count === homes.length ? fullWard : canalWard(count), world);
}

export function streetTrafficSetting(
  project: Society, world: TrafficWorld, input: { publicVariables: string[] },
): "source" | "on" | "off" | null {
  if (!["city", "metropolis"].includes(sceneLayout(project)) || layoutFamily(project) !== "modern" || historicalWorld(project)) return null;
  if (world.variables?.street_traffic_distance || world.generators?.street_traffic_odometer) return "source";
  return input.publicVariables.includes("street_traffic_distance") ? "on" : "off";
}
