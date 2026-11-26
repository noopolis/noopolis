import { cityMesh } from "./city-mesh.js";
import { romanCoast, romanRoads, romanSettlement, romanTerrain } from "./roman-empire-landscape.js";

export function romanEmpireScene(project) {
  const groups = new Map(project.teams.map(group => [group.id, group]));
  const children = new Map();
  for (const group of project.teams) {
    const parent = group.parentId || project.id;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(group);
  }
  const roots = children.get(project.rootGroupId || project.id) || [];
  const provinceGroups = roots.map(group => {
    const descendants = group.sceneRenderer && group.sceneRenderer !== "roman-empire" ? [] : children.get(group.id);
    return { group, settlements: descendants?.length ? descendants : [group] };
  });
  const span = Math.max(1, roots.length);
  const lengths = provinceGroups.map(({ settlements }) => 49 + 17 * Math.floor((settlements.length - 1) / 3));
  const total = lengths.reduce((sum, n) => sum + n, 0);
  const length = Math.max(76, total);
  const bounds = [-71, 65, -length / 2, length / 2];
  const places = new Map();
  let nextProvince = bounds[2], index = 0;
  const provinces = Array.from({ length: span }, (_, i) => {
    const { group, settlements = [] } = provinceGroups[i] || {};
    const from = nextProvince, to = from + (lengths[i] || 0) + (length - total) / span;
    nextProvince = to;
    const center = from + (to - from) * .5;
    const province = { id: group?.id, x: 33, z: center, from, to, type: "province", settlements: [] };
    if (group && settlements[0] !== group) places.set(group.id, province);
    const slots = [[10, -10], [-16, 10], [10, 10]];
    for (const [slot, settlement] of settlements.entries()) {
      const [across, down] = slots[slot % slots.length];
      const z = settlements.length <= 3 ? center + down * .84 : from + 15 + 19 * Math.floor(slot / 3) + down * .39;
      const type = index === 0 ? "capital" : index === 1 ? "port" : "town";
      const x = type === "port" ? romanCoast(z) + 7 : Math.max(across, romanCoast(z) + 8);
      const node = { id: settlement.id, x, z, type, province };
      province.settlements.push(node);
      places.set(node.id, node);
      index++;
    }
    return province;
  });
  const mesh = cityMesh();
  romanTerrain(mesh, bounds, provinces);
  romanRoads(mesh, provinces);
  for (const place of places.values()) romanSettlement(mesh, place);
  return { mesh, bounds, height: 8.5, places, provinces, groups, children };
}

export function romanScope(scene, project, focus) {
  const world = !focus || focus === project.id || focus === project.rootGroupId;
  const id = world ? project.id : focus;
  const group = scene.groups.get(focus);
  let marker;
  if (!world) for (let node = group; node && !marker; node = scene.groups.get(node.parentId))
    marker = scene.places.get(node.id);
  const isProvince = marker?.type === "province";
  const d = marker?.type === "capital" ? 13 : 9.6;
  const bounds = !marker ? scene.bounds : isProvince
    ? [-56, 53, marker.from + 1.4, marker.to - 1.4]
    : [marker.x - d, marker.x + d, marker.z - d * .73, marker.z + d * .73];
  const visible = !marker ? [...scene.places.values()]
    : isProvince ? [marker, ...marker.settlements] : [marker];
  const groups = world ? [...scene.places.keys()] : (scene.children.get(id) || []).map(node => node.id);
  const memberGroups = new Set([world ? project.rootGroupId || project.id : id]);
  if (!world) for (const parent of memberGroups)
    for (const child of scene.children.get(parent) || []) memberGroups.add(child.id);
  const residents = world ? project.people : project.people.filter(person =>
    person.teamIds.some(team => memberGroups.has(team)));
  return { id, bounds, visible, groups, residents, marker, parent: !world && (group?.parentId || project.id) };
}
