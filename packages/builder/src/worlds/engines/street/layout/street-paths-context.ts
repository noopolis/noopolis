import { sceneLayout } from "@noopolis/model";
import type { Society } from "@noopolis/model";
import { streetLocator } from "../../../shared/layout/live-anchors.ts";
import { streetNavigation } from "../../../shared/layout/street-site-navigation.ts";
import { amsterdamMapLoaded, loadAmsterdamMap } from "./amsterdam-map-data.ts";
import { adoptMapLayoutPart, amsterdamMapLaidOut, amsterdamMapLayoutParts, type MapLayoutPart } from "./amsterdam-map-layout.ts";
import { inOneStep, type WorkSteps } from "../../../contract/steps.ts";
import { amsterdamMapScene, amsterdamMapSceneInSteps } from "./amsterdam-map-scene.ts";
import { romanEmpireScene } from "./roman-empire-scene.ts";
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

// The empire outlines its settlements' districts whenever it is furnished.
const cities: Record<string, StreetSceneBuilder | undefined> = { city: neighborhoodScene,
  amsterdam: amsterdamMapScene, berlin: neighborhoodScene, tokyo: neighborhoodScene,
  metropolis: metropolisScene,
  "roman-empire": (project, furniture, _districts, dressing) => romanEmpireScene(project, furniture, dressing) };
export const streetSceneModel = (kind: string): StreetSceneBuilder | undefined => cities[kind];
// The same builders in steps that pause between parts of the scene (a real map's places); others build in one.
export type StreetSceneSteps = (...args: Parameters<StreetSceneBuilder>) => WorkSteps<StreetScene>;
export function streetSceneModelInSteps(kind: string): StreetSceneSteps | undefined {
  if (kind === "amsterdam") return amsterdamMapSceneInSteps;
  const build = cities[kind];
  return build && ((...args) => inOneStep(() => build(...args)));
}

// Layouts drawn on a real map need its data, a lazy chunk in browsers. Await this before building such a scene.
const mapped = (kind: string): boolean => kind === "amsterdam";
export const streetDataReady = (project: Society): boolean => !mapped(sceneLayout(project)) || amsterdamMapLoaded();
export const loadStreetData = (project: Society): Promise<void> => mapped(sceneLayout(project)) ? loadAmsterdamMap() : Promise.resolve();

// A real-map layout takes a few hundred milliseconds to work out, so a page has a worker work it out in parts and
// keeps them: `streetLayoutParts` on the worker (after loadStreetData), `adoptStreetLayoutPart` on the page with each.
export type StreetLayoutPart = MapLayoutPart;
/** Whether the design's layout is worth working out on a worker: a real-map world this thread has not laid out. */
export const streetLayoutHeavy = (project: Society): boolean => mapped(sceneLayout(project)) && !(amsterdamMapLoaded() && amsterdamMapLaidOut(project));
export const streetLayoutParts = (project: Society): Iterable<StreetLayoutPart> => mapped(sceneLayout(project)) ? amsterdamMapLayoutParts(project) : [];
export const adoptStreetLayoutPart = (project: Society, part: StreetLayoutPart): void => adoptMapLayoutPart(project, part);

// One compilation sees one immutable placement of doors, curbs, bays and roads.
export function streetContext(project: Society): StreetContextReader {
  let map: StreetContext | null | undefined;
  return () => {
    if (map !== undefined) return map;
    // A page that has not loaded the map yet has no streets to offer; it asks again once it has.
    if (!streetDataReady(project)) return null;
    const build = streetSceneModel(sceneLayout(project));
    map = null;
    if (build) {
      const city = build(project, true, false);
      map = { city, router: crowdRouter(city.streetRouter || createStreetRouter(city)),
        locate: streetLocator(city, project, streetNavigation(city, project).resolve) };
    }
    return map;
  };
}
