import { buildingFloor } from "./building-mesh.js";
import { floorInWorld } from "./city-cutaway.js";
import { liveNoise } from "./live-frame.js";
import { metropolisFloor } from "./metropolis-layout.js";

// Design keys become points in the mounted scene. A location is
// { at, door?, inside?: { id, floor }, seated } in that scene's own metres.
const scatter = (id, salt, reach) => (liveNoise(id, salt) - 0.5) * 2 * reach;

// A room key is its group ID followed by the office number.
function roomGroup(key, groups) {
  const cut = key.lastIndexOf("/");
  return cut > 0 && !groups.has(key) && groups.has(key.slice(0, cut)) ? key.slice(0, cut) : null;
}

export function streetLocator(city, project, resolve) {
  const groups = new Map(project.teams.map((t) => [t.id, t]));
  const interiors = new Map();
  const [l, r, n, f] = city.bounds;
  function interior(building, floor) {
    const key = building.id + "/" + floor;
    if (!interiors.has(key)) interiors.set(key, floorInWorld(building, floor));
    return interiors.get(key);
  }
  function home(agentId) {
    const sites = city.memberships.get(agentId) || [];
    return sites.find((site) => site.kind === "house") || sites[0];
  }
  function ground(id) {
    const region = city.regions?.get(id);
    if (region) return region.anchor[1] - 2.5 * city.scale;
    for (const b of city.buildings.values()) if (!id || b.district === id || b.cityId === id) return b.shell.base;
    return 0;
  }
  function indoors(site, room, agentId) {
    const building = site.building,
      floors = building.plan.floors.length;
    const floor = Math.max(0, Math.min(floors - 1, room?.floor ?? metropolisFloor(site, agentId)));
    const inside = interior(building, floor),
      { shell } = building;
    const seat = inside.seats.find((s) => s.p.id === agentId && (!room || !s.room || s.room === room.key));
    const labels = inside.labels.filter((label) => (room ? label.key === room.key : true));
    const spot = labels.length ? labels[Math.floor(liveNoise(agentId, site.id) * labels.length)].at : null;
    const at = seat
      ? [seat.at[0], inside.base, seat.at[2]]
      : spot
        ? [spot[0] + scatter(agentId, "x", 0.5), inside.base, spot[2] - 0.35 + scatter(agentId, "z", 0.3)]
        : [building.x, inside.base, building.z];
    return {
      at,
      door: [building.x + scatter(agentId, building.id, shell.width * 0.3), shell.base, building.z + shell.depth / 2 + 0.85],
      inside: { id: building.id, floor },
      seated: !!seat,
    };
  }
  return function locate(key, agentId) {
    const own = !key || key === project.id || (key === project.rootGroupId && !city.places.has(key));
    if (own) {
      const site = home(agentId);
      if (site) return indoors(site, null, agentId);
      return { at: [(l + r) / 2 + scatter(agentId, "x", 1.5), ground(), (n + f) / 2 + scatter(agentId, "z", 1.5)] };
    }
    const group = roomGroup(key, groups);
    const { site, district, room } = resolve(group || key, group ? key : undefined);
    if (site) return indoors(site, room, agentId);
    const area = district || city.regions?.get(key);
    if (area?.bounds) {
      const [al, ar, an, af] = area.bounds;
      const reach = Math.min(ar - al, af - an) * 0.12;
      return {
        at: [(al + ar) / 2 + scatter(agentId, "x", reach), ground(area.id), (an + af) / 2 + scatter(agentId, "z", reach)],
      };
    }
    return locate(null, agentId);
  };
}

// A standalone building or summit. Decks of a summit are drawn apart, so each floor has an offset.
export function buildingLocator(b, project, deckShift = () => [0, 0]) {
  const groups = new Map(project.teams.map((t) => [t.id, t]));
  const byKey = new Map(b.rooms.map((room) => [room.key, room]));
  const floors = new Map();
  const seats = (index) => {
    if (!floors.has(index)) floors.set(index, buildingFloor(b, index).seats);
    return floors.get(index);
  };
  const plaza = (agentId) => [scatter(agentId, "plaza", Math.min(2.6, b.width * 0.2)), 0.09, b.depth / 2 + 2 + scatter(agentId, "z", 0.5)];
  function roomFor(key, agentId) {
    const sits = (room) => room.people.some((p) => p.id === agentId);
    if (!key || key === project.id || key === b.root.id) return b.rooms.find(sits);
    const id = roomGroup(key, groups) || key;
    const own = b.rooms.filter((room) => room.groupId === id);
    const within = own.length ? own : b.rooms.filter((room) => room.path.includes(id));
    return byKey.get(key) || within.find(sits) || within[0];
  }
  return function locate(key, agentId) {
    const room = roomFor(key, agentId);
    const [dx, dz] = deckShift(0);
    const door = [dx + scatter(agentId, "door", 1.2), 0.09, dz + b.depth / 2 + 1.75];
    if (!room) {
      const at = plaza(agentId);
      return { at: [at[0] + dx, at[1], at[2] + dz] };
    }
    const [rx, rz] = deckShift(room.floor),
      y = 0.57 + room.floor * b.story + 0.16;
    const seat = seats(room.floor).find((s) => s.p.id === agentId && s.room === room.key);
    const at = seat
      ? [seat.x + rx, y, seat.z + rz]
      : [room.x + rx + scatter(agentId, "x", b.rw * 0.24), y, room.z + rz - room.side * b.rd * 0.2 + scatter(agentId, "z", 0.5)];
    return { at, door, inside: { id: b.root.id, floor: room.floor }, seated: !!seat };
  };
}

// Graph nodes are already screen points. The ground plane of a pose is the screen itself.
export function graphLocator(project, visible, ownerId) {
  const groups = new Map(project.teams.map((t) => [t.id, t]));
  const people = new Map(project.people.map((p) => [p.id, p]));
  const nodes = new Map(visible.map((node) => [node.id, node]));
  function nodeFor(key, agentId) {
    const person = people.get(agentId);
    const first = !key || key === project.id ? person?.teamIds.find((id) => nodes.has(id)) : roomGroup(key, groups) || key;
    for (let group = groups.get(first), guard = 0; group && guard < 64; group = groups.get(group.parentId), guard++)
      if (nodes.has(group.id)) return nodes.get(group.id);
    return nodes.get(first) || nodes.get(ownerId + "/members") || nodes.get(ownerId);
  }
  return function locate(key, agentId) {
    const node = nodeFor(key, agentId),
      self = nodes.get(agentId);
    if (!node) return { at: [0, 0, 0], offstage: true };
    const member = people.get(agentId)?.teamIds.includes(node.id) || node.id === ownerId + "/members";
    if (self && (member || node.id === agentId)) return { at: [self.x, 0, self.y], seated: true };
    const reach = (node.body?.w || 40) * 0.55,
      turn = liveNoise(agentId, node.id) * Math.PI * 2;
    return { at: [node.x + Math.cos(turn) * reach, 0, node.y + Math.sin(turn) * reach * 0.45 + 6] };
  };
}
