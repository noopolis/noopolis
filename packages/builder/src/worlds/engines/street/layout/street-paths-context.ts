import { sceneLayout } from "@noopolis/model";
import type { Society } from "@noopolis/model";
import { streetLocator, streetNavigation } from "../../../shared/layout/index.ts";
import type { CityDetailMode } from "./city-opening-details.ts";
import { cityMapLoaded, loadCityMap, releaseCityMaps } from "./city-map-data.ts";
import { offlineCityMapText, provideCityMapFiles } from "#city-maps";
import { adoptMapLayoutPart, cityMapLaidOut, cityMapLayoutParts, releaseMapLayout, type MapLayoutPart } from "./city-map-layout.ts";
import { inOneStep, type WorkSteps } from "../../../core/index.ts";
import { cityMapScene, cityMapSceneInSteps } from "./city-map-scene.ts";
import { cityOfLayout } from "./city-registry.ts";
import { isPaged, loadWorkingMap, offlinePagedTexts, providePagedTexts, workingReady } from "./city-paged.ts";
import { metropolisScene, neighborhoodScene } from "./street-models.ts";
import type { StreetSceneBuilder } from "./street-models.ts";
import { createStreetRouter } from "./street-paths.ts";
import type { PedestrianLocate } from "./street-pedestrian-navigation.ts";
import type { CrowdRouter } from "./street-platform-crowd.ts";
import type { StreetRoute } from "./street-router-types.ts";
import type { StreetScene } from "./street-scene.ts";

// Routes a traveller between two places on the physical street paths.
export type StreetRouter = StreetRoute & CrowdRouter;
// The crowd reads a router's lines and waiting places through a looser stop shape than the street one; the real
// router serves both, so this is a widening of what is known, not a conversion.
const crowdRouter = (route: StreetRoute): StreetRouter => route as StreetRouter;
// One immutable placement of doors, curbs, bays and roads per compilation, built on first use.
export interface StreetContext { city: StreetScene; router: StreetRouter; locate: PedestrianLocate }
export type StreetContextReader = () => StreetContext | null;

// A layout a real city runs on is drawn on its map (city-registry.ts).
const models: Record<string, StreetSceneBuilder | undefined> = { city: neighborhoodScene,
  berlin: neighborhoodScene, tokyo: neighborhoodScene,
  metropolis: metropolisScene };
export const streetSceneModel = (kind: string): StreetSceneBuilder | undefined => cityOfLayout(kind) ? cityMapScene : models[kind];
// The same builders in steps that pause between parts of the scene (a real map's places); others build in one.
export type StreetSceneSteps = (...args: Parameters<StreetSceneBuilder>) => WorkSteps<StreetScene>;
export function streetSceneModelInSteps(kind: string): StreetSceneSteps | undefined {
  if (cityOfLayout(kind)) return cityMapSceneInSteps;
  const build = models[kind];
  return build && ((...args) => inOneStep(() => build(...args)));
}

// Layouts drawn on a real map need its data, a lazy chunk in browsers. Await this before building such a scene.
const mapped = (project: Society): string | undefined => cityOfLayout(sceneLayout(project))?.id;
/** Whether the world runs on a real city's map (its road traffic then brings a crowd). */
export const streetOnMap = (project: Society): boolean => mapped(project) !== undefined;
/** A real-map world is drawn as one city: a district's own layout and skin (from older saves) give way to the city's. */
export function streetDrawnProject(project: Society): Society {
  if (!streetOnMap(project)) return project;
  const own = (t: Society["teams"][number]): boolean =>
    t.id !== project.rootGroupId && (t.sceneRenderer !== undefined || t.worldLayout !== undefined || t.blueprint !== undefined);
  const districts = project.districts ?? [];
  if (!project.teams.some(own) && !districts.some((d) => d.skin !== undefined || d.layout !== undefined)) return project;
  const teams = project.teams.map((t) => {
    if (!own(t)) return t;
    const copy = { ...t };
    delete copy.sceneRenderer;
    delete copy.worldLayout;
    delete copy.blueprint;
    return copy;
  });
  const drawn: Society = { ...project, teams };
  if (project.districts) drawn.districts = project.districts.map((d) => {
    const copy = { ...d };
    delete copy.skin;
    delete copy.layout;
    return copy;
  });
  return drawn;
}
export const streetDataReady = (project: Society): boolean => {
  const city = cityOfLayout(sceneLayout(project));
  return !city || ((!isPaged(city) || workingReady(city, project)) && cityMapLoaded(city.id));
};
// A paged city first joins the pages the design needs into its working map (city-paged.ts).
export const loadStreetData = async (project: Society, prioritizeGround = false, mode?: CityDetailMode): Promise<void> => {
  const city = cityOfLayout(sceneLayout(project));
  if (!city) return;
  releaseMapLayout(city.id);
  releaseCityMaps(city.id);
  if (isPaged(city)) await loadWorkingMap(city, project);
  await loadCityMap(city.id, prioritizeGround, mode);
};
// A paged city hands its overview and working pages instead of one map (`paged`, the text keyed by its pages).
export interface OfflineStreetData { city: string; text: string; paged?: Record<string, string> }
export const offlineStreetData = (project: Society): OfflineStreetData | null => {
  const city = mapped(project), found = city ? cityOfLayout(sceneLayout(project)) : undefined;
  if (found && isPaged(found)) {
    const paged = offlinePagedTexts(found, project);
    return paged ? { city: city + "#" + Object.keys(paged).join(","), text: "", paged } : null;
  }
  const text = city ? offlineCityMapText(city) : null;
  return city && text !== null ? { city, text } : null;
};
export const provideStreetData = ({ city, text, paged }: OfflineStreetData): void => {
  if (paged) providePagedTexts(paged);
  else provideCityMapFiles(city, text);
};

import { cityMapFor } from "./city-map-crop.ts";
import { RESIDENT_SCALE } from "./city-map-levels.ts";
import { isOldStopsProject, OLD_STOPS_EVENT, recordedPosesUseOldStops, setOldStopsProject } from "./city-stop-real.ts";
import { resolveCityTransit } from "./city-transit-hubs.ts";
export { isOldStopsProject, OLD_STOPS_EVENT, setOldStopsProject };

/** True when recorded `transitStopPoses` from a saved session match the pre-clearance stop coordinates of older builds.
 *  Waits for the city's map: a saved session opens without compiling, so it can be ready before the map is. */
export async function sessionUsesOldStops(
  project: Society,
  recordedPoses: Readonly<Record<string, Readonly<Record<string, readonly number[]>>>> | undefined,
): Promise<boolean> {
  const city = mapped(project);
  if (!city || !recordedPoses) return false;
  await loadStreetData(project);
  const network = resolveCityTransit(project);
  return !!network && recordedPosesUseOldStops(cityMapFor(city, project.mapArea), network, RESIDENT_SCALE, recordedPoses);
}

// A real-map layout takes a few hundred milliseconds to work out, so a page has a worker work it out in parts and
// keeps them: `streetLayoutParts` on the worker (after loadStreetData), `adoptStreetLayoutPart` on the page with each.
export type StreetLayoutPart = MapLayoutPart;
/** Whether the design's layout is worth working out on a worker: a real-map world this thread has not laid out. */
export const streetLayoutHeavy = (project: Society, oldStops = isOldStopsProject(project.id)): boolean => {
  const city = mapped(project);
  return !!city && !(cityMapLoaded(city) && cityMapLaidOut(project, oldStops));
};
export const streetLayoutParts = (project: Society, oldStops = isOldStopsProject(project.id)): Iterable<StreetLayoutPart> => mapped(project) ? cityMapLayoutParts(project, oldStops) : [];
export const adoptStreetLayoutPart = (project: Society, part: StreetLayoutPart, oldStops = isOldStopsProject(project.id)): void => adoptMapLayoutPart(project, part, oldStops);

// One compilation sees one immutable placement of doors, curbs, bays and roads.
export function streetContext(project: Society, oldStops = isOldStopsProject(project.id)): StreetContextReader {
  let map: StreetContext | null | undefined;
  return () => {
    if (map !== undefined) return map;
    // A page that has not loaded the map yet has no streets to offer; it asks again once it has.
    if (!streetDataReady(project)) return null;
    const build = streetSceneModel(sceneLayout(project));
    map = null;
    if (build) {
      const city = cityOfLayout(sceneLayout(project)) ? cityMapScene(project, true, false, undefined, false, oldStops) : build(project, true, false);
      map = { city, router: crowdRouter(city.streetRouter || createStreetRouter(city)),
        locate: streetLocator(city, project, streetNavigation(city, project).resolve) };
    }
    return map;
  };
}
