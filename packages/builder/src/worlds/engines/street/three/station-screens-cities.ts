// City-by-city registry for exact photo-matched station screens, live clocks and
// platform signs across Amsterdam, Paris, Tokyo, New York, Buenos Aires and Florence.
// Berlin stays in station-departure-board.ts; ancient Rome has zero modern screens.
import type { Society } from "@noopolis/model";
import type { TrafficInstance } from "../../../shared/three/index.ts";
import type { CityMap } from "../layout/city-map-data.ts";
import {
  resolveTransitCircuits, type LiveTransitVehicle, type ServiceCircuit,
} from "../layout/station-departures.ts";
import type { SceneryTrain } from "../layout/street-router-types.ts";
import {
  amsterdamStationPlacements, amsterdamStationScreenInstances,
} from "./station-screens-amsterdam.ts";
import { berlinAlexanderplatzLiveInstances } from "./berlin-alexanderplatz-live.ts";
import { berlinFriedrichstrasseLiveInstances } from "./berlin-friedrichstrasse-live.ts";
import { berlinHbfLiveScreenInstances } from "./berlin-hbf-live-boards.ts";
import {
  buenosAiresStationPlacements, buenosAiresStationScreenInstances,
} from "./station-screens-buenos-aires.ts";
import {
  florenceStationPlacements, florenceStationScreenInstances,
} from "./station-screens-florence.ts";
import {
  newYorkStationPlacements, newYorkStationScreenInstances,
} from "./station-screens-new-york.ts";
import {
  parisStationPlacements, parisStationScreenInstances,
} from "./station-screens-paris.ts";
import {
  tokyoStationPlacements, tokyoStationScreenInstances,
} from "./station-screens-tokyo.ts";
import type { ScreenPlacementRecord, StationScreenContext } from "./station-screens-kit.ts";

/** Returns inspectable placement metadata for a city's station screens, clocks and signs. */
export function cityStationScreenPlacements(cityId: string | undefined, map: CityMap): ScreenPlacementRecord[] {
  switch (cityId) {
    case "amsterdam": return amsterdamStationPlacements(map);
    case "paris": return parisStationPlacements(map);
    case "tokyo": return tokyoStationPlacements(map);
    case "new-york": return newYorkStationPlacements(map);
    case "buenos-aires-almagro": return buenosAiresStationPlacements(map);
    case "florence": return florenceStationPlacements(map);
    default: return [];
  }
}

/** Builds live TrafficInstance meshes for the city's station screens, clocks and signs. */
export function cityStationScreenInstances(ctx: StationScreenContext, cutawayFloor?: number | null): TrafficInstance[] {
  switch (ctx.cityId) {
    case "berlin": return [...berlinHbfLiveScreenInstances(ctx, cutawayFloor), ...berlinFriedrichstrasseLiveInstances(ctx), ...berlinAlexanderplatzLiveInstances(ctx)];
    case "amsterdam": return amsterdamStationScreenInstances(ctx);
    case "paris": return parisStationScreenInstances(ctx);
    case "tokyo": return tokyoStationScreenInstances(ctx);
    case "new-york": return newYorkStationScreenInstances(ctx);
    case "buenos-aires-almagro": return buenosAiresStationScreenInstances(ctx);
    case "florence": return florenceStationScreenInstances(ctx);
    default: return [];
  }
}

/** Computes exact simulation time of day in seconds from live frame state and sub-tick interpolation. */
export function simulationSecondsOfDay(
  baseMinute: number | undefined,
  renderTick: number,
  frameTick: number,
  tickSeconds: number,
): number {
  const minute = Number.isFinite(baseMinute) ? Number(baseMinute) : 9 * 60;
  const subTickSec = Number.isFinite(renderTick - frameTick) ? (renderTick - frameTick) * Math.max(1, tickSeconds) : 0;
  const total = minute * 60 + subTickSec;
  return ((total % 86400) + 86400) % 86400;
}

export interface StationScreenLayerClock {
  readonly frame?: {
    readonly tick?: number | undefined;
    readonly tickSeconds?: number | undefined;
    readonly daylight?: { readonly minute?: number | undefined } | undefined;
    readonly localMinute?: number | undefined;
  } | null | undefined;
  readonly motion?: { readonly minute?: number | undefined } | null | undefined;
}

/** Stateful live-view holder for non-Berlin city station screens, clocks and platform signs. */
export function createCityStationScreens(cityId: string | undefined, project: Society) {
  let vehicles: LiveTransitVehicle[] = [];
  let cachedStep = -1;
  let cachedServices: Readonly<Record<string, ServiceCircuit>> | undefined;
  const circuits = (tickSeconds: number): Readonly<Record<string, ServiceCircuit>> | undefined => {
    const step = Math.max(1, tickSeconds);
    if (step !== cachedStep) {
      cachedStep = step;
      cachedServices = resolveTransitCircuits(project, step);
    }
    return cachedServices;
  };
  return {
    update(live: Iterable<LiveTransitVehicle>): void {
      vehicles = Array.from(live);
    },
    instances(
      map: CityMap | undefined,
      scenery: readonly SceneryTrain[],
      renderTick: number,
      layer?: StationScreenLayerClock,
      cutawayFloor?: number | null,
    ): TrafficInstance[] {
      if (!cityId || !map) return [];
      const frame = layer?.frame;
      const step = Math.max(1, frame?.tickSeconds ?? 5);
      const baseMinute = frame?.daylight?.minute ?? frame?.localMinute ?? layer?.motion?.minute ?? project.liveSession?.startMinute;
      return cityStationScreenInstances({
        cityId,
        map,
        services: circuits(step),
        vehicles,
        scenery,
        renderTick,
        tickSeconds: step,
        simSecondsOfDay: simulationSecondsOfDay(baseMinute, renderTick, frame?.tick ?? renderTick, step),
      }, cutawayFloor);
    },
  };
}
