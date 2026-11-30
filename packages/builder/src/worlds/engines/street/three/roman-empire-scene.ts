// @ts-nocheck
import { joinRegionalPaths, streetNetwork } from "../layout/street-network.ts";
import { cityMesh } from "../../../shared/three/city-mesh.ts";
import { romanCoast, romanGround, romanRoads, romanSettlement, romanTerrain } from "../layout/roman-empire-landscape.ts";
import { isHousehold, sceneSubtree, isBuildingSkin } from "@noopolis/model";
import { appendMesh, metropolisScene, neighborhoodScene, placeCity } from "./street-models.ts";
import { furnishTransit } from "./street-transit-world.ts";

function isBuilding(group) {
  return isHousehold(group) || group.mapSymbol === "office" || group.mapSymbol === "school" ||
    group.groupType === "Organization" || isBuildingSkin(group.sceneRenderer);
}

function settlementModel(project, group, includeDistricts) {
  const village = group.sceneRenderer === "city";
  const skin = village ? "city" : "metropolis";
  const branch = sceneSubtree(project, group, skin, isBuilding(group));
  // A standalone venue still occupies its own lot when placed in a region.
  if (isBuilding(group)) {
    branch.rootGroupId = undefined;
    const root = branch.teams.find(t => t.id === group.id);
    if (!isHousehold(group) && !root.sceneRenderer && branch.teams.some(t => t.parentId === group.id))
      root.sceneRenderer = "building";
  }
  return village ? neighborhoodScene(branch, false, includeDistricts) : metropolisScene(branch, false, includeDistricts);
}

export function romanEmpireScene(project, furniture = true) {
  const children = new Map();
  for (const group of project.teams) {
    const parent = group.parentId || project.id;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(group);
  }
  const roots = children.get(project.rootGroupId || project.id) || [];
  const regions = new Map(), models = new Map();
  const rows = roots.map(group => {
    const members = children.get(group.id) || [];
    const towns = !group.sceneRenderer && !isBuilding(group) && !members.some(isBuilding) && members;
    const settlements = towns?.length ? towns : [group];
    for (const town of settlements) models.set(town.id, settlementModel(project, town, furniture));
    return { group, settlements, length: 49 + 21 * Math.floor((settlements.length - 1) / 3) };
  });
  // Keep buildings in their native metres. A larger city receives more map space.
  let scale = 2.45;
  for (const { bounds: [l, r, n, f] } of models.values())
    scale = Math.max(scale, (r - l) / 16, (f - n) / 10.5);
  const total = rows.reduce((sum, row) => sum + row.length, 0), length = Math.max(76, total);
  const bounds = [-71, 65, -length / 2, length / 2], provinces = [];
  const mesh = cityMesh(), terrain = cityMesh(), districts = new Map();
  const world = {
    mesh, bounds: bounds.map(n => n * scale), height: 10 * scale, scale,
    regions, districts, buildings: new Map(), places: new Map(), memberships: new Map(), streetPaths: streetNetwork(),
  };
  let nextProvince = bounds[2], index = 0;
  for (const row of rows.length ? rows : [{ settlements: [], length }]) {
    const { group, settlements } = row, from = nextProvince;
    const to = from + row.length + (rows.length ? (length - total) / rows.length : 0);
    nextProvince = to;
    const province = { id: group?.id, name: group?.name, x: 33, z: (from + to) / 2,
      from, to, type: "province", settlements: [], parent: project.id };
    provinces.push(province);
    const separate = group && settlements[0] !== group;
    if (separate) regions.set(group.id, province);
    for (const [slot, town] of settlements.entries()) {
      const model = models.get(town.id), [l, r, n, f] = model.bounds;
      const across = [10, -16, 10][slot % 3], down = [-10, 10, 10][slot % 3];
      const z = settlements.length <= 3 ? province.z + down * .84 : from + 16 + 21 * Math.floor(slot / 3) + down * .4;
      const type = index === 0 ? "capital" : index === 1 ? "port" : "town";
      const halfDepth = (f - n) / (2 * scale), halfWidth = (r - l) / (2 * scale);
      const shore = Math.max(romanCoast(z - halfDepth), romanCoast(z), romanCoast(z + halfDepth)) + halfWidth + .5;
      const x = type === "port" ? shore : Math.max(across, shore);
      const node = { id: town.id, name: town.name, x, z, halfDepth, halfWidth, type,
        parent: separate ? group.id : project.id, settlements: [] };
      const gate = model.streetPaths.gate;
      node.gate = [x + (gate[0] - (l+r)/2)/scale, z + (gate[2] - (n+f)/2)/scale];
      province.settlements.push(node);
      regions.set(town.id, node);
      index++;
    }
  }

  const shore = romanTerrain(terrain, bounds, provinces);
  if (furniture) world.waterPolygons = [shore.map(([x,z]) => [x * scale,z * scale])];
  const highways = romanRoads(terrain, provinces);
  for (const region of regions.values()) {
    region.pickId = "@region/" + region.id;
    romanSettlement(terrain, region);
  }
  appendMesh(mesh, terrain, p => p.map(n => n * scale));
  for (const region of regions.values()) {
    region.x *= scale;
    region.z *= scale;
    const model = models.get(region.id);
    region.bounds = model ? [
      region.x - region.halfWidth * scale, region.x + region.halfWidth * scale,
      region.z - (region.halfDepth + (region.type === "capital" ? 7.8 : 0)) * scale, region.z + region.halfDepth * scale,
    ] : [-56 * scale, 53 * scale, region.from * scale, region.to * scale];
    region.anchor = [region.x, (romanGround + 2.5) * scale, region.z];
    region.places = model ? [...model.places.values()] : [];
    districts.set(region.id, region);
    if (model) placeCity(world, model, region, (romanGround + .065) * scale);
  }
  joinRegionalPaths(world.streetPaths, highways, ([x, z]) => [x * scale, (romanGround + .045) * scale, z * scale],
    id => regions.get(id)?.name || project.teams.find(group => group.id === id)?.name || id);
  for (const b of world.buildings.values()) world.height = Math.max(world.height, b.anchor[1]);
  return furniture ? furnishTransit(world,project) : world;
}
