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
import type { ScreenPlacementRecord, StationScreenContext } from "./station-screens-kit.ts";

interface CityScreens {
  placements?(map: CityMap): ScreenPlacementRecord[];
  instances(context: StationScreenContext, cutawayFloor?: number | null): TrafficInstance[];
}

const cityScreenLoaders: Readonly<Record<string, () => Promise<CityScreens>>> = {
  "amsterdam": () => import("./station-screens-amsterdam.ts").then(m => ({
    placements: m.amsterdamStationPlacements, instances: m.amsterdamStationScreenInstances,
  })),
  "buenos-aires-almagro": () => import("./station-screens-buenos-aires.ts").then(m => ({
    placements: m.buenosAiresStationPlacements, instances: m.buenosAiresStationScreenInstances,
  })),
  "florence": () => import("./station-screens-florence.ts").then(m => ({
    placements: m.florenceStationPlacements, instances: m.florenceStationScreenInstances,
  })),
  "new-york": () => import("./station-screens-new-york.ts").then(m => ({
    placements: m.newYorkStationPlacements, instances: m.newYorkStationScreenInstances,
  })),
  "paris": () => import("./station-screens-paris.ts").then(m => ({
    placements: m.parisStationPlacements, instances: m.parisStationScreenInstances,
  })),
  "tokyo": () => import("./station-screens-tokyo.ts").then(m => ({
    placements: m.tokyoStationPlacements, instances: m.tokyoStationScreenInstances,
  })),
  berlin: () => Promise.all([
    import("./berlin-hbf-live-boards.ts"), import("./berlin-friedrichstrasse-live.ts"), import("./berlin-alexanderplatz-live.ts"),
  ]).then(([hbf, friedrichstrasse, alexanderplatz]) => ({
    instances: (ctx, floor) => [
      ...hbf.berlinHbfLiveScreenInstances(ctx, floor), ...friedrichstrasse.berlinFriedrichstrasseLiveInstances(ctx),
      ...alexanderplatz.berlinAlexanderplatzLiveInstances(ctx),
    ],
  })),
};

const ready = new Map<string, CityScreens>();
const requests = new Map<string, Promise<void>>();

export function loadCityStationScreens(cityId: string): Promise<void> | undefined {
  const load = Object.hasOwn(cityScreenLoaders, cityId) ? cityScreenLoaders[cityId] : undefined;
  if (!load || ready.has(cityId)) return undefined;
  let request = requests.get(cityId);
  if (!request) {
    request = load().then(screens => { ready.set(cityId, screens); }).finally(() => { requests.delete(cityId); });
    requests.set(cityId, request);
  }
  return request;
}

/** Returns inspectable placement metadata for a city's station screens, clocks and signs. */
export function cityStationScreenPlacements(cityId: string | undefined, map: CityMap): ScreenPlacementRecord[] {
  return cityId ? ready.get(cityId)?.placements?.(map) ?? [] : [];
}

/** Builds live TrafficInstance meshes for the city's station screens, clocks and signs. */
export function cityStationScreenInstances(ctx: StationScreenContext, cutawayFloor?: number | null): TrafficInstance[] {
  return ready.get(ctx.cityId)?.instances(ctx, cutawayFloor) ?? [];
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
