import { sceneKind } from "@noopolis/model";
import type { Society } from "@noopolis/model";
import { streetLocator } from "../../../shared/three/live-anchors.ts";
import { streetNavigation } from "../../../shared/three/street-site-navigation.ts";
import { romanEmpireScene } from "../three/roman-empire-scene.ts";
import { metropolisScene, neighborhoodScene } from "../three/street-models.ts";
import { createStreetRouter } from "../three/street-paths.ts";
import type { PedestrianLocate } from "../three/street-pedestrian-navigation.ts";
import type { CrowdRouter } from "../layout/street-platform-crowd.ts";
import type { StreetRoute } from "../three/street-router-types.ts";
import type { StreetScene } from "../three/street-scene.ts";

// Routes a traveller between two places on the physical street paths.
export type StreetRouter = StreetRoute & CrowdRouter;
// The crowd reads a router's lines and waiting places through a looser stop shape than the street one; the real
// router serves both, so this is a widening of what is known, not a conversion.
const crowdRouter = (route: StreetRoute): StreetRouter => route as StreetRouter;
// One immutable placement of doors, curbs, bays and roads per compilation, built on first use.
export interface StreetContext { city: StreetScene; router: StreetRouter; locate: PedestrianLocate }
export type StreetContextReader = () => StreetContext | null;
type SceneBuilder = (project: Society, furniture?: boolean, includeDistricts?: boolean) => StreetScene;

const cities: Record<string, SceneBuilder | undefined> = { city: neighborhoodScene, metropolis: metropolisScene, "roman-empire": romanEmpireScene };
export const streetSceneModel = (kind: string): SceneBuilder | undefined => cities[kind];

// One compilation sees one immutable placement of doors, curbs, bays and roads.
export function streetContext(project: Society): StreetContextReader {
  let map: StreetContext | null | undefined;
  return () => {
    if (map !== undefined) return map;
    const build = streetSceneModel(sceneKind(project));
    map = null;
    if (build) {
      const city = build(project, true, false);
      map = { city, router: crowdRouter(city.streetRouter || createStreetRouter(city)),
        locate: streetLocator(city, project, streetNavigation(city, project).resolve) };
    }
    return map;
  };
}
