// The personal transport package on a project: whether its city can run private vehicles, which it runs, and
// installing, removing and saving it. A real-map city that never chose runs the bicycles and cars it always had.
import {
  configurePersonalTransport, defaultPersonalTransport, projectBehavior, resolvePersonalVehicles, type PersonalTransport,
  type ResolvedVehicle, type Society,
} from "@noopolis/model";
import { behaviors, defaultTransportOf, onRealMap, personalTransportOf, vehicleDefaultsOf } from "../../worlds/contract/index.ts";
import { historicalWorld } from "./world-transport.ts";

/** Private vehicles ride a real city's road and cycle networks, in a modern world. */
export function personalTransportAvailable(project: Society): boolean {
  return onRealMap(project) && !historicalWorld(project);
}

/** The vehicles the project runs: its saved choice, or its city's own. */
export function personalTransport(project: Society): PersonalTransport {
  return personalTransportOf(project, projectBehavior(project, behaviors.preset));
}

export function personalTransportInstalled(project: Society): boolean {
  return personalTransportAvailable(project) && Object.keys(personalTransport(project).vehicles).length > 0;
}

/** Installs the city's own bicycles and cars, or both when the city has neither. */
export function installPersonalTransport(project: Society): void {
  if (!personalTransportAvailable(project)) throw Error("Personal transport needs a modern city on a real map.");
  if (personalTransportInstalled(project)) throw Error("Personal transport is already installed.");
  const own = defaultTransportOf(project, projectBehavior(project, behaviors.preset));
  configurePersonalTransport(project, Object.keys(own.vehicles).length ? own : defaultPersonalTransport());
}

/** Removes every private vehicle: residents walk and take public transport. */
export function removePersonalTransport(project: Society): void {
  configurePersonalTransport(project, { vehicles: {} });
}

export function savePersonalTransport(project: Society, transport: PersonalTransport): void {
  if (!personalTransportAvailable(project)) throw Error("Personal transport needs a modern city on a real map.");
  configurePersonalTransport(project, transport);
}

/** The rules each vehicle of a (draft) personal transport would run with in this project's city. */
export function resolvedPersonalVehicles(project: Society, transport: PersonalTransport): ResolvedVehicle[] {
  return resolvePersonalVehicles(transport, vehicleDefaultsOf(project, projectBehavior(project, behaviors.preset)));
}
