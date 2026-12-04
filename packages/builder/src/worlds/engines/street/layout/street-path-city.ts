// Views of a laid-out city in the shape the street path builder reads. The builder wants every field of
// both skins; the ones a skin does not have are only read by the other skin's branch.
import { amsterdamPaths } from "./amsterdam-paths.ts";
import { buildStreetPaths, railRightOfWay } from "./street-paths-layout.ts";
import type { PathCity, PathSite, PathTile } from "./street-paths-layout.ts";
import type { StreetNetwork } from "./street-path-types.ts";
import { drawn } from "./street-scene.ts";
import type { MetropolisLayout, NeighborhoodLayout, PublicServices, StreetBuilding } from "./street-scene.ts";

type RailServices = NonNullable<PathCity["authoredServices"]>;

// Only rail lines matter to the path builder, and only whether they name a terminal and where their stops stand.
function railServices(services: PublicServices): RailServices | undefined {
  if (!services) return undefined;
  const lines: RailServices = {};
  for (const [id, line] of Object.entries(services)) {
    if (typeof line.mode !== "string") continue;
    lines[id] = { mode: line.mode, ...(line.terminal ? { terminal: true } : {}),
      ...(Array.isArray(line.stops) ? { stops: line.stops as NonNullable<RailServices[string]["stops"]> } : {}) };
  }
  return lines;
}

// A park lists its gravel branches; every other building is a site with none.
const site = (building: StreetBuilding): PathSite => ({ ...building, parkPaths: building.parkPaths ?? [] });

function transport(city: MetropolisLayout | NeighborhoodLayout): Pick<PathCity, "authoredServices" | "publicTransport"> {
  const services = railServices(city.authoredServices);
  return { ...(services && { authoredServices: services }), ...(city.publicTransport && { publicTransport: city.publicTransport }) };
}

export function metropolisPathCity(city: MetropolisLayout): PathCity {
  const blocks = city.blocks.map((block): PathTile => ({ ...block, sites: block.sites.map(site) }));
  return { id: city.id, blocks, xs: [], zs: [], width: 0, depth: 0, gap: 0, streetWidth: city.streetWidth,
    canalX: city.canalX, channelX: null, canalWidth: city.canalWidth, channelWidth: 0, bounds: city.bounds,
    buildings: city.buildings, places: city.buildings, ...(city.hub && { hub: city.hub }), ...transport(city) };
}

export function neighborhoodPathCity(city: NeighborhoodLayout): PathCity {
  const blocks = city.blocks.map((block): PathTile => ({ ...block,
    homes: block.homes.map(home => site(drawn(home))), civic: block.civic.map(place => site(drawn(place))) }));
  return { id: city.id, blocks, xs: city.xs, zs: city.zs, width: city.width, depth: city.depth, gap: city.gap,
    streetWidth: 0, canalX: null, channelX: city.channelX, canal: city.canal, canalWidth: 0,
    channelWidth: city.channelWidth, bounds: city.bounds, buildings: city.places, places: city.places,
    ...(city.hub && { hub: city.hub }), ...transport(city) };
}

export const metropolisPaths = (city: MetropolisLayout, roman: boolean): StreetNetwork =>
  buildStreetPaths(metropolisPathCity(city), true, roman);
export const neighborhoodPaths = (city: NeighborhoodLayout, roman: boolean): StreetNetwork =>
  city.canalBelt ? amsterdamPaths(city, city.canalBelt, roman) : buildStreetPaths(neighborhoodPathCity(city), false, roman);
export const metropolisRail = (city: MetropolisLayout, xs: number[], width: number, road: number): ReturnType<typeof railRightOfWay> =>
  railRightOfWay(metropolisPathCity(city), xs, width, road, true);
