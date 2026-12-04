import { districtFootprints, placeDistrictFootprints } from "./street-district-footprints.ts";
import type { FootprintCity } from "./street-district-footprints.ts";
import { composeStreetNetwork, streetNetwork } from "./street-network.ts";
import type { Point3, Transform } from "./street-path-types.ts";
import { sceneArchitecture, authoredPublicServices } from "@noopolis/model";
import type { Society } from "@noopolis/model";
import { streetMesh } from "./city-blocks.ts";
import { cityLayout } from "../../../shared/layout/city-layout.ts";
import type { CitySolids } from "../../../shared/layout/city-solids.ts";
import { metropolisLayout } from "../../../shared/layout/metropolis-layout.ts";
import { metropolisMesh } from "./metropolis-streets.ts";
import { drawn, drawnMetropolis } from "./street-scene.ts";
import type { NeighborhoodLayout, StreetBounds, StreetBuilding, StreetScene, StreetSite } from "./street-scene.ts";
import { furnishTransit } from "./street-transit-world.ts";
import type { StreetDressing } from "./street-dressing.ts";

// The footprint builder wants the grid size of a neighborhood; a metropolis sizes each of its blocks instead.
const footprintCity = (city: StreetScene): FootprintCity => ({ ...city, width: city.width ?? 0, depth: city.depth ?? 0 });

// A scene builder: the project, whether to furnish transit, whether to outline districts, and the names to letter.
export type StreetSceneBuilder = (project: Society, furniture?: boolean, includeDistricts?: boolean, dressing?: StreetDressing) => StreetScene;

export function metropolisScene(project: Society, furniture = true, includeDistricts = furniture, dressing?: StreetDressing): StreetScene {
  const architecture = sceneArchitecture(project);
  const layout = drawnMetropolis(metropolisLayout(project, architecture));
  layout.publicTransport = project.liveSession?.publicTransport;
  layout.authoredServices = authoredPublicServices(project);
  const mesh = metropolisMesh(layout, architecture === "roman", dressing);
  const { streetPaths } = layout;
  if (!streetPaths) throw new Error("The metropolis mesh builds the street paths.");
  // A dressed civic building counts at its plain height, so the camera frames the scene as the session does.
  const plainTops = new Map([...layout.buildings.values()].flatMap((b) => b.plainTop === undefined ? [] : [[b.id, b.plainTop] as const]));
  const height = [...mesh.owners].reduce((h, [id, owner]) => Math.max(h, plainTops.get(id) ?? owner.max[1] ?? 0), 2.8);
  const city: StreetScene = { ...layout, streetPaths, mesh, height, residentScale: 1 };
  if (includeDistricts) city.districtFootprints = districtFootprints(footprintCity(city), layout.blocks);
  return furniture ? furnishTransit(city, project, dressing) : city;
}

export function neighborhoodScene(project: Society, furniture = true, includeDistricts = furniture, dressing?: StreetDressing, options?: { alleys?: boolean }): StreetScene {
  const layout: NeighborhoodLayout = cityLayout(project, options);
  layout.publicTransport = project.liveSession?.publicTransport;
  layout.authoredServices = authoredPublicServices(project);
  const mesh = streetMesh(layout, dressing);
  const { streetPaths } = layout;
  if (!streetPaths) throw new Error("The street mesh builds the street paths.");
  const buildings = new Map<string, StreetBuilding>(), places = new Map<string, StreetSite>(),
    memberships = new Map<string, StreetSite[]>();
  for (const [id, place] of layout.places) {
    // The street mesh has drawn every place by now.
    const building = drawn(place);
    const site: StreetSite = { ...building, building, floor: 0 };
    building.unitSites = [site];
    buildings.set(id, building);
    places.set(site.id, site);
    for (const p of site.members) {
      let sites = memberships.get(p.id);
      if (!sites) memberships.set(p.id, sites = []);
      sites.push(site);
    }
  }
  const city: StreetScene = { ...layout, streetPaths, blocks: [], height: layout.canalBelt ? 6.4 : 5.1,
    residentScale: .7, mesh, buildings, places, memberships };
  if (layout.canalBelt) {
    const half = layout.channelWidth / 2;
    city.waterPolygons = layout.canalBelt.canals.map(({ left, right, z }) => [
      [left, z - half], [right, z - half], [right, z + half], [left, z + half],
    ]);
    delete city.channelX;
  }
  if (includeDistricts) {
    const footprintBlocks = layout.blocks.map(block => {
      const belt = block.canalBlock;
      if (!belt?.fronts.length) return block;
      const parcels: StreetBounds[] = belt.fronts.map(({ facade, inland }) =>
        [belt.left, belt.right, Math.min(facade, inland), Math.max(facade, inland)]);
      return { ...block, parcels };
    });
    city.districtFootprints = districtFootprints(footprintCity(city), footprintBlocks);
  }
  return furniture ? furnishTransit(city, project, dressing) : city;
}

export function appendMesh(world: CitySolids, mesh: CitySolids, transform: Transform, groundOwner: string | null = null): void {
  for (const face of mesh.faces) {
    world.surface(face.points.map(p => transform([p[0] ?? 0, p[1] ?? 0, p[2] ?? 0])), face.paint, face.owner ?? groundOwner);
    const added = world.faces.at(-1);
    if (face.pavement && added) added.pavement = true;
  }
}

// Where a city sits in a regional scene: the marker that stands for it, its pick id and its centre.
export interface CityMarker { id: string; name: string; x: number; z: number; pickId?: string | undefined; bounds: StreetBounds }

// A city's geometry and its picking, stairs and cutaway metadata move together.
export function placeCity(world: StreetScene, city: StreetScene, marker: CityMarker, elevation: number): void {
  const [l, r, n, f] = city.bounds;
  const dx = marker.x - (l + r) / 2, dz = marker.z - (n + f) / 2;
  const move = ([x, y, z]: Point3): Point3 => [x + dx, y + elevation, z + dz];
  placeDistrictFootprints(world, footprintCity(city), marker, move);
  composeStreetNetwork(world.streetPaths ||= streetNetwork(), city.streetPaths, marker.id, move, marker.name);
  const offset = world.mesh.vertexCount, faceOffset = world.mesh.faces.length;
  appendMesh(world.mesh, city.mesh, move, marker.pickId);
  for (const b of city.buildings.values()) {
    b.x += dx;
    b.z += dz;
    b.anchor = move(b.anchor);
    const sign = b.parkSign || b.roofSign;
    if (sign) {
      sign.at = move(sign.at);
      sign.firstFace += faceOffset;
    }
    b.entrance = move(b.entrance);
    if (b.stay) { b.stay = move(b.stay); if (b.rest) b.rest = b.rest.map(at => move(at)); }
    b.shell.base += elevation;
    b.shell.first += offset;
    b.shell.end += offset;
    b.cityId = marker.id;
    world.buildings.set(b.id, b);
  }
  for (const [id, site] of city.places) world.places.set(id, site);
  for (const [id, sites] of city.memberships)
    world.memberships.set(id, [...(world.memberships.get(id) || []), ...sites]);
  for (const district of city.districts.values()) {
    if (district.id === marker.id) continue;
    const sites = [...city.buildings.values()].filter(b => b.district === district.id);
    const bounds: StreetBounds = sites.length ? [
      Math.min(...sites.map(b => b.x - b.shell.width)), Math.max(...sites.map(b => b.x + b.shell.width)),
      Math.min(...sites.map(b => b.z - b.shell.depth)), Math.max(...sites.map(b => b.z + b.shell.depth)),
    ] : marker.bounds;
    world.districts.set(district.id, { ...district, parent: marker.id, bounds });
  }
}
