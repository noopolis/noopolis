// The DOM-free services the live session, the world builder and the CLI use from the street engine.
import type { Society } from "@noopolis/model";
import { createStreetRouter as router } from "../engines/street/layout/street-paths.ts";
import { installPedestrianNavigation as pedestrians } from "../engines/street/layout/street-pedestrian-navigation.ts";
import type { StreetScene } from "../engines/street/layout/street-scene.ts";
import { metropolisScene as metropolis, neighborhoodScene as neighborhood } from "../engines/street/layout/street-models.ts";
import {
  adoptStreetLayoutPart as adoptPart, loadStreetData as loadData, offlineStreetData as offlineData,
  provideStreetData as provideData, streetContext as context, streetDataReady as dataReady, streetOnMap as onMap,
  streetLayoutHeavy as layoutHeavy, streetLayoutParts as layoutParts, streetSceneModel as sceneModel,
} from "../engines/street/layout/street-paths-context.ts";
import type { StreetContext, StreetContextReader, StreetLayoutPart, StreetRouter } from "../engines/street/layout/street-paths-context.ts";
import { cityOfLayout } from "../engines/street/layout/city-registry.ts";
import { cityTransitSpecs, resolveCityTransit } from "../engines/street/layout/city-transit-hubs.ts";
import {
  installCityTransitLines,
  type SessionTransitHubMeta,
  type SessionTransitLineMeta,
} from "../engines/street/layout/city-transit-lower.ts";
import {
  installCityRoadTraffic,
  type SessionTrafficPlaceMeta,
  type SessionTrafficRoadMeta,
  type SessionTrafficSignalMeta,
} from "../engines/street/layout/city-traffic-lower.ts";
import type { SessionTrafficCycleMeta } from "../engines/street/layout/city-cycle-lower.ts";
import {
  appendRoadTrafficPoses as appendRoadTraffic,
  buildSessionRoadTraffic as buildRoadTraffic,
} from "../engines/street/layout/street-traffic-placement.ts";
import { sampleSmoothedTrail as smoothRoadTrail } from "../engines/street/layout/street-road-trail.ts";
import { cityDriveSide } from "../engines/street/layout/city-traffic-config.ts";
import { transitCapacity as capacity } from "../engines/street/layout/street-transit-capacity.ts";
import type { TransitCapacity } from "../engines/street/layout/street-transit-capacity.ts";
import { plottedLandGrounded as landGrounded, type PlottedCity } from "../engines/street/layout/street-transit-hub.ts";
import { robotHardware as hardware, type RobotHardware } from "../shared/layout/robot-hardware.ts";
import { wheelZoomStep as zoomStep } from "../shared/layout/zoom.ts";

export type {
  StreetScene, StreetContext, StreetContextReader, StreetLayoutPart, StreetRouter, TransitCapacity,
  SessionTransitLineMeta, SessionTransitHubMeta, SessionTrafficPlaceMeta, SessionTrafficRoadMeta, SessionTrafficSignalMeta,
  SessionTrafficCycleMeta,
};

type SceneBuilder = (project: Society, furniture?: boolean, includeDistricts?: boolean) => StreetScene;

export const createStreetRouter: typeof router = router;
export const metropolisScene: SceneBuilder = metropolis;
export const neighborhoodScene: SceneBuilder = neighborhood;
export const streetSceneModel: (skin: string) => SceneBuilder | undefined = sceneModel;
export const streetContext: (project: Society) => StreetContextReader = context;
/** The areas a society can be laid onto on a layout's real city (its districts and neighbourhoods), or none. */
export const mapAreas = (layout: string | undefined): { id: string; name: string }[] =>
  (cityOfLayout(layout)?.areas ?? []).filter((area) => area.role === "district" || area.role === "neighbourhood")
    .map(({ id, name }) => ({ id, name }));
// A real-map layout (Amsterdam) needs its map, a lazy chunk in browsers: await loadStreetData before laying it out.
export const loadStreetData: (project: Society) => Promise<void> = loadData;
export const offlineStreetData: (project: Society) => { city: string; text: string } | null = offlineData;
export const provideStreetData: (city: string, text: string) => void = provideData;
export const streetDataReady: (project: Society) => boolean = dataReady;
// A real-map world: its road traffic brings a crowd, so the live figures keep room for the crowd line.
export const streetOnMap: (project: Society) => boolean = onMap;
// A real-map layout is worked out on a worker in parts the page keeps (after loadStreetData on both sides).
export const streetLayoutHeavy: (project: Society) => boolean = layoutHeavy;
export const streetLayoutParts: (project: Society) => Iterable<StreetLayoutPart> = layoutParts;
export const adoptStreetLayoutPart: (project: Society, part: StreetLayoutPart) => void = adoptPart;
export const transitCapacity: (project: Society, streets?: StreetContext | null) => TransitCapacity = capacity;
export const cityTransitLineSpecs: typeof cityTransitSpecs = cityTransitSpecs;
export const hasCityTransitLines = (project: Society): boolean => !!resolveCityTransit(project);
export const installCityTransit: typeof installCityTransitLines = installCityTransitLines;
export const installCityTraffic: typeof installCityRoadTraffic = installCityRoadTraffic;
export const buildSessionRoadTraffic: typeof buildRoadTraffic = buildRoadTraffic;
export const appendRoadTrafficPoses: typeof appendRoadTraffic = appendRoadTraffic;
export const sampleSmoothedRoadTrail: typeof smoothRoadTrail = smoothRoadTrail;
export const driveSideForCity: typeof cityDriveSide = cityDriveSide;
export const plottedLandGrounded: (city: PlottedCity) => boolean = landGrounded;
export const installPedestrianNavigation: typeof pedestrians = pedestrians;
// The seeded robot hardware (colors, parts) of one person.
export const robotHardware: (id: string) => RobotHardware = hardware;
// The zoom factor a wheel or trackpad event asks for.
export const wheelZoomStep: (scale: number, event: WheelEvent, pageHeight?: number) => number = zoomStep;
