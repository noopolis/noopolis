// The personal vehicles a real city runs: what the project's personal transport package installs, or, for a project
// that never chose, what the city always had (bicycles at its surveyed cycling share, cars at its car share).
import {
  defaultPersonalTransport, readPersonalTransport, resolvePersonalVehicles, type BehaviorSettings, type CityVehicleDefaults,
  type PersonalTransport, type ResolvedVehicle, type Society,
} from "@noopolis/model";
import { cityOfProject } from "./city-registry.ts";

const allows = (behavior: BehaviorSettings | undefined, mode: "bicycle" | "car"): boolean =>
  !behavior?.travelModes || behavior.travelModes.includes(mode);

/** The city's surveyed rules, for vehicles on the "This city" preset. */
export function cityVehicleDefaults(project: Society, behavior: BehaviorSettings | undefined): CityVehicleDefaults {
  const traffic = cityOfProject(project)?.definition.traffic;
  const cycling = traffic?.cycling;
  const car = behavior?.modeShare?.car ?? traffic?.carShare;
  const carSpeed = behavior?.speedKmh?.car ?? traffic?.speedKmh;
  return {
    bicycle: {
      ...(cycling && { share: cycling.share }),
      ...(behavior?.speedKmh?.bicycle ?? cycling?.speedKmh) !== undefined && { speedKmh: behavior?.speedKmh?.bicycle ?? cycling?.speedKmh ?? 15 },
    },
    car: {
      ...(car !== undefined && { share: Math.max(0, Math.min(0.6, car)) }),
      ...(carSpeed !== undefined && { speedKmh: Math.max(10, Math.min(60, carSpeed)) }),
    },
  };
}

/** What a city has when its project never chose: bicycles where the city surveys cycling, and cars. */
export function cityDefaultTransport(project: Society, behavior: BehaviorSettings | undefined): PersonalTransport {
  const cycling = cityOfProject(project)?.definition.traffic?.cycling;
  return defaultPersonalTransport({ bicycle: !!cycling && cycling.share > 0 && allows(behavior, "bicycle"), car: allows(behavior, "car") });
}

/** The project's personal transport, saved or the city's own. */
export function cityPersonalTransport(project: Society, behavior: BehaviorSettings | undefined): PersonalTransport {
  return readPersonalTransport(project) ?? cityDefaultTransport(project, behavior);
}

/** Each installed vehicle with its rules resolved against the city's survey. */
export function cityPersonalVehicles(project: Society, behavior: BehaviorSettings | undefined): ResolvedVehicle[] {
  return resolvePersonalVehicles(cityPersonalTransport(project, behavior), cityVehicleDefaults(project, behavior));
}

/**
 * The private car demand a city's traffic profile carries under its installed vehicles: no car, no drivers (vans and
 * taxis still run); a shared car or one parked only in car parks never waits at a home kerb.
 */
export function carDemand<P extends { readonly carShare: number; readonly speedKmh: number }>(profile: P, vehicles: readonly ResolvedVehicle[]):
  { profile: P; atHome: boolean; shared: boolean } {
  const car = vehicles.find((vehicle) => vehicle.id === "car");
  return {
    profile: { ...profile, carShare: car?.share ?? 0, speedKmh: car?.speedKmh ?? profile.speedKmh },
    atHome: car?.sharing === "private" && car.parking === "kerb-and-lots",
    shared: car?.sharing === "shared",
  };
}
