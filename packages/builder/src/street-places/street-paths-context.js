import { streetLocator } from "./live-anchors.js";
import { romanEmpireScene, metropolisScene, neighborhoodScene } from "../city/index.js";
import { sceneKind } from "../core/index.js";
import { createStreetRouter } from "../street-network/index.js";
import { streetNavigation } from "./street-world-navigation.js";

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
