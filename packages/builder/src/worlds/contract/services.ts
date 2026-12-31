// The DOM-free services the live session, the world builder and the CLI use from the street engine.
import type { Society } from "@noopolis/model";
import {
  createStreetRouter as router, installPedestrianNavigation as pedestrians, metropolisScene as metropolis, neighborhoodScene as neighborhood, adoptStreetLayoutPart as adoptPart, loadStreetData as loadData, offlineStreetData as offlineData, provideStreetData as provideData, streetContext as context, streetDataReady as dataReady, streetOnMap as onMap, streetDrawnProject as drawnProject, streetLayoutHeavy as layoutHeavy, streetLayoutParts as layoutParts, streetSceneModel as sceneModel, isOldStopsProject, OLD_STOPS_EVENT, sessionUsesOldStops, setOldStopsProject, cityOfLayout, cityTransitSpecs, resolveCityTransit, installCityTransitLines, type SessionTransitHubMeta, type SessionTransitLineMeta, installCityRoadTraffic, cityPersonalTransport, cityDefaultTransport, cityPersonalVehicles, cityVehicleDefaults, cityOfProject, cityFolder, type SessionTrafficPlaceMeta, type SessionTrafficRoadMeta, type SessionTrafficSignalMeta, appendRoadTrafficPoses as appendRoadTraffic, buildSessionRoadTraffic as buildRoadTraffic, sampleSmoothedTrail as smoothRoadTrail, cityDriveSide, transitCapacity as capacity, plottedLandGrounded as landGrounded, type PlottedCity,
} from "../engines/street/layout/index.ts";
import type {
  StreetScene, StreetContext, StreetContextReader, StreetLayoutPart, StreetRouter, SessionTrafficCycleMeta, TransitCapacity, OfflineStreetData,
} from "../engines/street/layout/index.ts";
import { robotHardware as hardware, type RobotHardware, wheelZoomStep as zoomStep } from "../shared/layout/index.ts";

export type {
  OfflineStreetData, StreetScene, StreetContext, StreetContextReader, StreetLayoutPart, StreetRouter, TransitCapacity,
  SessionTransitLineMeta, SessionTransitHubMeta, SessionTrafficPlaceMeta, SessionTrafficRoadMeta, SessionTrafficSignalMeta,
  SessionTrafficCycleMeta,
};

type SceneBuilder = (project: Society, furniture?: boolean, includeDistricts?: boolean) => StreetScene;

export const createStreetRouter: typeof router = router;
export const metropolisScene: SceneBuilder = metropolis;
export const neighborhoodScene: SceneBuilder = neighborhood;
export const streetSceneModel: (skin: string) => SceneBuilder | undefined = sceneModel;
export const streetContext: (project: Society, oldStops?: boolean) => StreetContextReader = context;
export { isOldStopsProject, OLD_STOPS_EVENT, sessionUsesOldStops, setOldStopsProject };
/** The areas a society can be laid onto on a layout's real city (its districts and neighbourhoods), or none. */
export const mapAreas = (layout: string | undefined): { id: string; name: string }[] =>
  (cityOfLayout(layout)?.areas ?? []).filter((area) => area.role === "district" || area.role === "neighbourhood")
    .map(({ id, name }) => ({ id, name }));
/** The areas a new simulation on a layout's city may start in, by name: a paged city's districts, else none. */
export const startAreas = (layout: string | undefined): { id: string; name: string }[] =>
  cityOfLayout(layout)?.definition.map.pages
    ? mapAreas(layout).filter((area) => cityOfLayout(layout)?.areas.find((each) => each.id === area.id)?.role === "district")
      .sort((a, b) => a.name.localeCompare(b.name, "es"))
    : [];
// A real-map layout (Amsterdam) needs its map, a lazy chunk in browsers: await loadStreetData before laying it out.
export const loadStreetData: (project: Society) => Promise<void> = loadData;
export const offlineStreetData: (project: Society) => OfflineStreetData | null = offlineData;
export const provideStreetData: (data: OfflineStreetData) => void = provideData;
export const streetDataReady: (project: Society) => boolean = dataReady;
// A real-map world: its road traffic brings a crowd, so the live figures keep room for the crowd line.
export const streetOnMap: (project: Society) => boolean = onMap;
// A real-map world drawn as one city: districts take the city's layout and skin.
export const streetDrawnProject: (project: Society) => Society = drawnProject;
// A real-map layout is worked out on a worker in parts the page keeps (after loadStreetData on both sides).
export const streetLayoutHeavy: (project: Society, oldStops?: boolean) => boolean = layoutHeavy;
export const streetLayoutParts: (project: Society, oldStops?: boolean) => Iterable<StreetLayoutPart> = layoutParts;
export const adoptStreetLayoutPart: (project: Society, part: StreetLayoutPart, oldStops?: boolean) => void = adoptPart;
export const transitCapacity: (project: Society, streets?: StreetContext | null) => TransitCapacity = capacity;
export const cityTransitLineSpecs: typeof cityTransitSpecs = cityTransitSpecs;
export const hasCityTransitLines = (project: Society): boolean => !!resolveCityTransit(project);
export const installCityTransit: typeof installCityTransitLines = installCityTransitLines;
export const installCityTraffic: typeof installCityRoadTraffic = installCityRoadTraffic;
// The personal vehicles a real-map city runs: the package's choice, or the city's own bicycles and cars.
export const personalTransportOf: typeof cityPersonalTransport = cityPersonalTransport;
export const defaultTransportOf: typeof cityDefaultTransport = cityDefaultTransport;
export const personalVehiclesOf: typeof cityPersonalVehicles = cityPersonalVehicles;
export const vehicleDefaultsOf: typeof cityVehicleDefaults = cityVehicleDefaults;
export const hasCityCars = (project: Society): boolean => (cityOfProject(project)?.definition.traffic?.carShare ?? 0) > 0;
export { chooseCityData, detailedCityData } from "../engines/street/layout/index.ts";
/** Names the second data set of a city a design is laid out from (the measured Doral of the detailed look), else "". */
export const cityDataSet = (project: Society): string => {
  const id = cityOfProject(project)?.id, folder = id && cityFolder(id);
  return folder && folder !== id ? folder + "\n" : "";
};
export const onRealMap = (project: Society): boolean => !!cityOfProject(project);
// A real-map city's public coordinates (latitude, longitude of its map's origin); null off the map.
export const cityCoordinates = (project: Society): readonly [number, number] | null => cityOfProject(project)?.definition.map.origin ?? null;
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
