import { sceneArchitecture } from "./architecture-kits.js";
import { addCanalRoutines, canAddCanalRoutines } from "./canal-routines.js";
import { canalWard } from "./canal-ward.js";
import { sceneKind } from "./scene-kind.js";

export function adoptSavedCanalRoutines(project, world) {
  if (!canAddCanalRoutines(project, world)) return;
  const fullWard = canalWard();
  const districts = new Set(project.teams.map(team => team.id));
  const homes = fullWard.teams.filter(team => team.groupType === "Household");
  // The original timetable depends on how many districts existed. Deleted
  // or added households within a district must not change that comparison.
  const count = homes.findLastIndex(home => districts.has(home.parentId) || districts.has(home.id)) + 1;
  addCanalRoutines(project, count === homes.length ? fullWard : canalWard(count), world);
}

export function streetTrafficSetting(project, world, input) {
  if (!["city", "metropolis"].includes(sceneKind(project)) || sceneArchitecture(project) !== "modern") return null;
  if (world.variables?.street_traffic_distance || world.generators?.street_traffic_odometer) return "source";
  return input.publicVariables.includes("street_traffic_distance") ? "on" : "off";
}
