import { streetLocator } from "../../../shared/canvas2d/live-anchors.js";
import { romanEmpireScene } from "./roman-empire-scene.js";
import { metropolisScene, neighborhoodScene } from "./street-models.js";
import { sceneKind } from "@noopolis/model";
import { createStreetRouter } from "./street-paths.js";
import { streetNavigation } from "../../../shared/canvas2d/street-world-navigation.js";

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
