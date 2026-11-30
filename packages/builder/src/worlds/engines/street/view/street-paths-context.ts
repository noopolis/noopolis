// @ts-nocheck
import { streetLocator } from "../../../shared/three/live-anchors.ts";
import { romanEmpireScene } from "../three/roman-empire-scene.ts";
import { metropolisScene, neighborhoodScene } from "../three/street-models.ts";
import { sceneKind } from "@noopolis/model";
import { createStreetRouter } from "../three/street-paths.ts";
import { streetNavigation } from "../../../shared/view/street-world-navigation.ts";

const cities = { city: neighborhoodScene, metropolis: metropolisScene, "roman-empire": romanEmpireScene };
export const streetSceneModel = kind => cities[kind];

// One compilation sees one immutable placement of doors, curbs, bays and roads.
export function streetContext(project) {
  let map;
  return () => {
    if (map !== undefined) return map;
    const build = streetSceneModel(sceneKind(project));
    map = null;
    if (build) {
      const city = build(project, true, false);
      map = { city, router: city.streetRouter || createStreetRouter(city),
        locate: streetLocator(city, project, streetNavigation(city, project).resolve) };
    }
    return map;
  };
}
