import { sceneLayout } from "@noopolis/model";
import type { Society } from "@noopolis/model";
import { streetLocator } from "../../../shared/layout/live-anchors.ts";
import { streetNavigation } from "../../../shared/layout/street-site-navigation.ts";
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
  amsterdam: (project, furniture, districts, dressing) =>
    neighborhoodScene(project, furniture, districts, dressing ? { ...dressing, architecture: dressing.architecture ?? "amsterdam" } : undefined),
  berlin: (project, furniture, districts, dressing) =>
    neighborhoodScene(project, furniture, districts, dressing ? { ...dressing, architecture: dressing.architecture ?? "berlin" } : undefined),
  tokyo: (project, furniture, districts, dressing) =>
    neighborhoodScene(project, furniture, districts, dressing ? { ...dressing, architecture: dressing.architecture ?? "tokyo" } : undefined),
  metropolis: metropolisScene,
  "roman-empire": (project, furniture, _districts, dressing) => romanEmpireScene(project, furniture, dressing) };
export const streetSceneModel = (kind: string): StreetSceneBuilder | undefined => cities[kind];

// One compilation sees one immutable placement of doors, curbs, bays and roads.
export function streetContext(project: Society): StreetContextReader {
  let map: StreetContext | null | undefined;
  return () => {
    if (map !== undefined) return map;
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
