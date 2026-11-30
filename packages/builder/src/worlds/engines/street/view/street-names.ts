import type { Society } from "@noopolis/model";
import type { WorldDressing } from "../../../contract/world-engine.ts";
import { vehicleNames, type VehicleNames } from "../layout/vehicle-inspection.ts";

// The names of drivers, places and travel modes for a project, in the skin's words.
export function streetVehicleNames(project: Society, dressing: WorldDressing): VehicleNames {
  return vehicleNames({ people: project.people, teams: project.teams, ...(project.outdoorPlaces && { outdoorPlaces: project.outdoorPlaces }) },
    null, dressing);
}
