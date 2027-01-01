// The lanes a real city's cars drive, from its baked streets alone: the routes every session builds, for the bakes that
// must keep them clear.
import { packSessionTrafficRoad } from "./city-traffic-codec.ts";
import { cityDriveSide, cityRoadNorms } from "./city-traffic-config.ts";
import type { BakedCityTrafficFile } from "./city-traffic-format.ts";
import { buildContinuousRoadRoutes, type ViewRoadRoute } from "./street-route-loops.ts";

/** The routes with their bends, each a line down the middle of its lane in scene units. */
export function cityCarRoutes(cityId: string, traffic: Pick<BakedCityTrafficFile, "nodes" | "links" | "scale">): ViewRoadRoute[] {
  const { kerbRadiusU, mergeTaperRatio } = cityRoadNorms(cityId);
  const road = packSessionTrafficRoad({ cityId, nodes: traffic.nodes, links: traffic.links, signals: [] }, traffic.scale, kerbRadiusU, mergeTaperRatio);
  return buildContinuousRoadRoutes(road, cityDriveSide(cityId)).routes;
}
