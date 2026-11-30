import { joinRegionalPaths, streetNetwork } from "./street-network.ts";
import { citySolids } from "../../../shared/layout/city-solids.ts";
import { romanCoast, romanGround, romanRoads, romanSettlement, romanTerrain } from "./roman-empire-landscape.ts";
import type { RomanSettlement } from "./roman-empire-landscape.ts";
import type { Point2, Point3 } from "./street-path-types.ts";
import { isHousehold, nodeLayout, sceneSubtree, isBuildingSkin } from "@noopolis/model";
import type { Society, Team } from "@noopolis/model";
import { appendMesh, metropolisScene, neighborhoodScene, placeCity } from "./street-models.ts";
import type { ProvinceRegion, StreetBounds, StreetDistrict, StreetRegion, StreetScene, TownRegion } from "./street-scene.ts";
import { furnishTransit } from "./street-transit-world.ts";
import type { StreetDressing } from "./street-dressing.ts";

function isBuilding(group: Team): boolean {
  return isHousehold(group) || group.mapSymbol === "office" || group.mapSymbol === "school" ||
    group.groupType === "Organization" || isBuildingSkin(group.sceneRenderer);
}

function settlementModel(project: Society, group: Team, includeDistricts: boolean, dressing: StreetDressing | undefined): StreetScene {
  const village = nodeLayout(group) === "city";
  const skin = village ? "city" : "metropolis";
  const branch = sceneSubtree(project, group, skin, isBuilding(group));
  // A standalone venue still occupies its own lot when placed in a region.
  if (isBuilding(group)) {
    branch.rootGroupId = undefined;
    const root = branch.teams.find(t => t.id === group.id);
    if (root && !isHousehold(group) && !root.sceneRenderer && branch.teams.some(t => t.parentId === group.id))
      root.sceneRenderer = "building";
  }
  return village ? neighborhoodScene(branch, false, includeDistricts, dressing) : metropolisScene(branch, false, includeDistricts, dressing);
}

// A province has no walls of its own, so the landscape draws it from its centre and name alone.
const landmark = (region: StreetRegion): RomanSettlement => region.type === "province"
  ? { ...region, halfWidth: 0, halfDepth: 0, gate: [region.x, region.z] } : region;
const scaled = ([l, r, n, f]: StreetBounds, scale: number): StreetBounds => [l * scale, r * scale, n * scale, f * scale];
interface Row { group?: Team; settlements: Team[]; length: number }

export function romanEmpireScene(project: Society, furniture = true, dressing?: StreetDressing): StreetScene {
  const children = new Map<string, Team[]>();
  for (const group of project.teams) {
    const parent = group.parentId || project.id;
    let siblings = children.get(parent);
    if (!siblings) children.set(parent, siblings = []);
    siblings.push(group);
  }
  const roots = children.get(project.rootGroupId || project.id) || [];
  const regions = new Map<string, StreetRegion>(), models = new Map<string, StreetScene>();
  const rows = roots.map((group): Row => {
    const members = children.get(group.id) || [];
    const towns = !group.sceneRenderer && !isBuilding(group) && !members.some(isBuilding) ? members : [];
    const settlements = towns.length ? towns : [group];
    for (const town of settlements) models.set(town.id, settlementModel(project, town, furniture, dressing));
    return { group, settlements, length: 49 + 21 * Math.floor((settlements.length - 1) / 3) };
  });
  // Keep buildings in their native metres. A larger city receives more map space.
  let scale = 2.45;
  for (const { bounds: [l, r, n, f] } of models.values())
    scale = Math.max(scale, (r - l) / 16, (f - n) / 10.5);
  const total = rows.reduce((sum, row) => sum + row.length, 0), length = Math.max(76, total);
  const bounds: StreetBounds = [-71, 65, -length / 2, length / 2], provinces: ProvinceRegion[] = [];
  const mesh = citySolids(), terrain = citySolids(), districts = new Map<string, StreetDistrict>();
  const world: StreetScene = {
    mesh, bounds: scaled(bounds, scale), height: 10 * scale, scale,
    regions, districts, buildings: new Map(), places: new Map(), memberships: new Map(), streetPaths: streetNetwork(),
  };
  let nextProvince = bounds[2], index = 0;
  for (const row of rows.length ? rows : [{ settlements: [], length } satisfies Row]) {
    const { group, settlements } = row, from = nextProvince;
    const to = from + row.length + (rows.length ? (length - total) / rows.length : 0);
    nextProvince = to;
    const provinceId = group?.id ?? "";
    const province: ProvinceRegion = { id: provinceId, name: group?.name ?? "", x: 33, z: (from + to) / 2,
      from, to, type: "province", settlements: [], parent: project.id,
      pickId: "@region/" + provinceId, bounds: [0, 0, 0, 0], anchor: [0, 0, 0], places: [] };
    provinces.push(province);
    const separate = !!group && settlements[0] !== group;
    if (group && separate) regions.set(group.id, province);
    for (const [slot, town] of settlements.entries()) {
      const model = models.get(town.id);
      if (!model) throw new Error("Every settlement has a model.");
      const [l, r, n, f] = model.bounds;
      const across = [10, -16, 10][slot % 3] ?? 0, down = [-10, 10, 10][slot % 3] ?? 0;
      const z = settlements.length <= 3 ? province.z + down * .84 : from + 16 + 21 * Math.floor(slot / 3) + down * .4;
      const type = index === 0 ? "capital" : index === 1 ? "port" : "town";
      const halfDepth = (f - n) / (2 * scale), halfWidth = (r - l) / (2 * scale);
      const shore = Math.max(romanCoast(z - halfDepth), romanCoast(z), romanCoast(z + halfDepth)) + halfWidth + .5;
      const x = type === "port" ? shore : Math.max(across, shore);
      const door = model.streetPaths.gate;
      if (!door) throw new Error("Every settlement has a gate.");
      const gate: Point2 = [x + (door[0] - (l+r)/2)/scale, z + (door[2] - (n+f)/2)/scale];
      const node: TownRegion = { id: town.id, name: town.name, x, z, halfDepth, halfWidth, type,
        parent: group && separate ? group.id : project.id, settlements: [], gate,
        pickId: "@region/" + town.id, bounds: [0, 0, 0, 0], anchor: [0, 0, 0], places: [] };
      province.settlements.push(node);
      regions.set(town.id, node);
      index++;
    }
  }

  const shore = romanTerrain(terrain, bounds, provinces);
  if (furniture) world.waterPolygons = [shore.map(([x, z]): Point2 => [x * scale, z * scale])];
  // The landscape draws its roads in the ground plane; the street network wants them at height.
  const highways = romanRoads(terrain, provinces).map(route => ({ ...route, points: route.points.map(([x, z]): Point3 => [x, 0, z]) }));
  for (const region of regions.values()) romanSettlement(terrain, landmark(region));
  appendMesh(mesh, terrain, ([x, y, z]) => [x * scale, y * scale, z * scale]);
  for (const region of regions.values()) {
    region.x *= scale;
    region.z *= scale;
    const model = models.get(region.id);
    region.bounds = region.type === "province" ? [-56 * scale, 53 * scale, region.from * scale, region.to * scale] : [
      region.x - region.halfWidth * scale, region.x + region.halfWidth * scale,
      region.z - (region.halfDepth + (region.type === "capital" ? 7.8 : 0)) * scale, region.z + region.halfDepth * scale,
    ];
    region.anchor = [region.x, (romanGround + 2.5) * scale, region.z];
    region.places = model ? [...model.places.values()] : [];
    districts.set(region.id, region);
    if (model) placeCity(world, model, region, (romanGround + .065) * scale);
  }
  joinRegionalPaths(world.streetPaths, highways, ([x, , z]) => [x * scale, (romanGround + .045) * scale, z * scale],
    id => regions.get(id ?? "")?.name || project.teams.find(group => group.id === id)?.name || id || "");
  for (const b of world.buildings.values()) world.height = Math.max(world.height, b.anchor[1]);
  return furniture ? furnishTransit(world, project, dressing) : world;
}
