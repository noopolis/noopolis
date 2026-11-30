// @ts-nocheck
import { districtFootprints, placeDistrictFootprints } from "../layout/street-district-footprints.ts";
import { composeStreetNetwork, streetNetwork } from "../layout/street-network.ts";
import { sceneArchitecture, authoredPublicServices } from "@noopolis/model";
import { streetMesh } from "./city-blocks.ts";
import { cityLayout } from "../../../shared/layout/city-layout.ts";
import { metropolisLayout } from "../../../shared/three/metropolis-layout.ts";
import { metropolisMesh } from "./metropolis-streets.ts";
import { furnishTransit } from "./street-transit-world.ts";

export function metropolisScene(project, furniture = true, includeDistricts = furniture) {
  const architecture = sceneArchitecture(project);
  const layout = metropolisLayout(project, architecture);
  layout.publicTransport = project.liveSession?.publicTransport;
  layout.authoredServices = authoredPublicServices(project);
  const mesh = metropolisMesh(layout, architecture === "roman");
  const height = [...mesh.owners.values()].reduce((h, owner) => Math.max(h, owner.max[1]), 2.8);
  const city = { ...layout, mesh, height, residentScale: 1 };
  if (includeDistricts) city.districtFootprints = districtFootprints(city, layout.blocks);
  return furniture ? furnishTransit(city,project) : city;
}

export function neighborhoodScene(project, furniture = true, includeDistricts = furniture) {
  const layout = cityLayout(project);
  layout.publicTransport = project.liveSession?.publicTransport;
  layout.authoredServices = authoredPublicServices(project);
  const mesh = streetMesh(layout);
  const buildings = layout.places, places = new Map(), memberships = new Map();
  for (const building of buildings.values()) {
    const site = { ...building, building, floor: 0 };
    building.unitSites = [site];
    places.set(site.id, site);
    for (const p of site.members) {
      if (!memberships.has(p.id)) memberships.set(p.id, []);
      memberships.get(p.id).push(site);
    }
  }
  const city = { ...layout, blocks: [], height: 5.1, residentScale: .7, mesh, buildings, places, memberships };
  if (includeDistricts) city.districtFootprints = districtFootprints(city, layout.blocks);
  return furniture ? furnishTransit(city,project) : city;
}

export function appendMesh(world, mesh, transform, groundOwner) {
  for (const face of mesh.faces) {
    world.surface(face.points.map(transform), face.paint, face.owner ?? groundOwner);
    if (face.pavement) world.faces.at(-1).pavement = true;
  }
}

// A city's geometry and its picking, stairs and cutaway metadata move together.
export function placeCity(world, city, marker, elevation) {
  const [l, r, n, f] = city.bounds;
  const dx = marker.x - (l + r) / 2, dz = marker.z - (n + f) / 2;
  const move = ([x, y, z]) => [x + dx, y + elevation, z + dz];
  placeDistrictFootprints(world, city, marker, move);
  composeStreetNetwork(world.streetPaths ||= streetNetwork(), city.streetPaths, marker.id, move, marker.name);
  const offset = world.mesh.vertices.length / 6, faceOffset = world.mesh.faces.length;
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
    if (b.stay) { b.stay = move(b.stay); b.rest = b.rest.map(move); }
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
    const bounds = sites.length ? [
      Math.min(...sites.map(b => b.x - b.shell.width)), Math.max(...sites.map(b => b.x + b.shell.width)),
      Math.min(...sites.map(b => b.z - b.shell.depth)), Math.max(...sites.map(b => b.z + b.shell.depth)),
    ] : marker.bounds;
    world.districts.set(district.id, { ...district, parent: marker.id, bounds });
  }
}
