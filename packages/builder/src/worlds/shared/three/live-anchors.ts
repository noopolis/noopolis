// @ts-nocheck
import { buildingFloor } from "./building-mesh.ts";
import { floorInWorld } from "./city-cutaway.ts";
import { indoorWalk, projectWalkFloor } from "../layout/indoor-walk.ts";
import { anchorsOnly } from "./city-mesh.ts";
import { commonAreaGroup } from "@noopolis/model";
import { liveNoise } from "../../contract/live-frame.ts";
import { metropolisFloor } from "./metropolis-layout.ts";
import { floorVisitorSpaces, outsideVisitorSpaces, visitorReservations } from "./visitor-spaces.ts";

// Design keys become points in the mounted scene. A location is
// { at, door?, inside?: { id, floor }, seated } in that scene's own metres.

// A room key is its group ID followed by the office number.
function roomGroup(key, groups) {
  const cut = key.lastIndexOf("/");
  return cut > 0 && !groups.has(key) && groups.has(key.slice(0, cut)) ? key.slice(0, cut) : null;
}

export function streetLocator(city, project, resolve) {
  const groups = new Map(project.teams.map((t) => [t.id, t]));
  const interiors = new Map(), walks = new WeakMap(), beds = new WeakMap(), parks = new WeakMap();
  const outdoors = outsideVisitorSpaces(city);
  function interior(building, floor) {
    const key = building.id + "/" + floor;
    if (!interiors.has(key)) {
      const scene = floorInWorld(building, floor, anchorsOnly);
      scene.guestArea = floorVisitorSpaces(scene, () => floorInWorld(building, floor).faces);
      interiors.set(key, scene);
    }
    return interiors.get(key);
  }
  function home(agentId) {
    const sites = city.memberships.get(agentId) || [];
    return sites.find((site) => site.kind === "house") || sites[0];
  }
  function floorOf(site, room, id, common) {
    if (room) return room.floor;
    if (common && site.kind === "house" && site.building.unitSites.length === 1) {
      const living = site.building.plan.floors.findIndex(rooms => rooms.some(r => r.type === "living"));
      if (living !== -1) return living;
    }
    return metropolisFloor(site, id);
  }
  function guestArea(site, room, id, checkMember = true, common = false) {
    const building = site.building;
    if (building.kind === "park") {
      if (!parks.has(building)) {
        let paths, spots;
        parks.set(building, { outside: () => outdoors(building.stay, building.entrance), points: () => {
          paths ??= city.streetPaths.walk.paths(building.stay);
          return spots ??= building.rest.map(at => ({ at, parkPath: paths.to(at) })).filter(s => s.parkPath);
        } });
      }
      return parks.get(building);
    }
    if (checkMember && (room ? room.people.some(p => p.id === id) : site.members.some(p => p.id === id))) return;
    const floor = floorOf(site, room, id, common), plan = building.plan.floors[floor];
    const index = room ? plan.indexOf(room) : plan.findIndex(r => r.type === "living");
    const inside = interior(building, floor);
    const area = inside.guestArea(inside.passages[Math.max(0, index)]);
    area.outside ??= () => outdoors(building.entrance);
    return area;
  }
  const guestSpot = visitorReservations(project, (key, id) => {
    const group = roomGroup(key, groups), { site, room } = resolve(group || key, group ? key : undefined);
    const common = !!commonAreaGroup(key);
    return site && guestArea(site, room, id, !common, common);
  });
  function indoors(site, room, agentId, common = false) {
    const building = site.building,
      floors = building.plan.floors.length;
    if (building.kind === "park") {
      const visit = guestSpot(guestArea(site, room, agentId), agentId);
      if (!visit) return { siteId: building.id, offstage: true };
      return { siteId: building.id, ...visit,
        door: building.stay, mode: "walk", heading: building.side * Math.PI / 2 };
    }
    const floor = Math.max(0, Math.min(floors - 1, floorOf(site, room, agentId, common)));
    const inside = interior(building, floor);
    const seat = !common && inside.seats.find((s) => s.p.id === agentId && (!room || !s.room || s.room === room.key));
    const area = !seat && guestArea(site, room, agentId, false, common);
    const visit = area && guestSpot(area, agentId);
    if (!seat && !visit) return { siteId: building.id, offstage: true };
    if (visit?.outside) return { ...visit, siteId: building.id, door: building.entrance };
    const at = seat ? [seat.at[0], inside.base, seat.at[2]] : visit.at;
    if (!walks.has(building)) walks.set(building, indoorWalk(building, index => interior(building, index)));
    return {
      at,
      siteId: building.id,
      ...(!common && site.kind === "house" && site.members.some(p => p.id === agentId) && { household: site.id }),
      door: building.entrance,
      inside: { id: building.id, floor },
      indoor: walks.get(building),
      interiorScale: inside.sy, aisleX: seat?.aisleX, ...(visit && { guestPath: visit.guestPath }),
      seated: !!seat,
    };
  }
  function locate(key, agentId) {
    const own = !key || key === project.id || (key === project.rootGroupId && !city.places.has(key));
    if (own) {
      const site = home(agentId);
      if (site) return indoors(site, null, agentId);
      const gate = city.streetPaths?.ports.get(project.id)?.walk || city.streetPaths?.gate;
      return gate ? { siteId: project.id, at: gate } : { offstage: true };
    }
    const group = roomGroup(key, groups);
    const { site, district, room } = resolve(group || key, group ? key : undefined);
    if (site) return indoors(site, room, agentId, !!commonAreaGroup(key));
    const siteId = district?.id || key;
    const port = city.streetPaths?.ports.get(siteId);
    return port ? { siteId, at: port.walk } : { siteId, offstage: true };
  }
  // Beds are addressed by actual household membership. Some homes have sleeping rooms upstairs.
  locate.bed = (household, personId) => {
    const site = city.places.get(household), building = site?.building;
    if (!building) return;
    if (!beds.has(site)) {
      const residents = new Map();
      for (let floor = 0; floor < building.plan.floors.length; floor++) {
        if (building.unitSites.length > 1 && floor !== site.floor) continue;
        for (const bed of interior(building, floor).beds || [])
          residents.set(bed.id, { ...bed, inside: { id: building.id, floor } });
      }
      beds.set(site, residents);
    }
    return beds.get(site).get(personId);
  };
  return locate;
}

// A standalone building or summit. Decks of a summit are drawn apart, so each floor has an offset.
export function buildingLocator(b, project, deckShift?) {
  const groups = new Map(project.teams.map((t) => [t.id, t]));
  const byKey = new Map(b.rooms.map((room) => [room.key, room]));
  const floors = new Map(), anchors = new Map(), originals = new WeakMap();
  const entrance = [0, .09, b.depth / 2 + 1.75];
  const readFloor = index => {
    if (!floors.has(index)) {
      const floor = buildingFloor(b, index, { embedded: true, mesh: anchorsOnly }), deck = .57 + index * b.story;
      const scene = { ...projectWalkFloor(floor, index, deck + .16, 1, ([x, y, z]) => [x, deck + y, z]), seats: floor.seats };
      scene.guestArea = floorVisitorSpaces(scene, () => buildingFloor(b, index, { embedded: true }).mesh.faces.map(face =>
        ({ ...face, points: face.points.map(([x, y, z]) => [x, y + deck, z]) })));
      floors.set(index, scene);
    }
    return floors.get(index);
  };
  const route = indoorWalk({ id: b.root.id, entrance }, readFloor);
  // The public strip between the benches and the front curb remains clear of
  // both furniture and the central entrance of the standalone building.
  const plaza = { scope: b, points: () => plazaSpots };
  const plazaSpots = [];
  for (let offset = .9; offset < b.width / 2 + 2.9; offset += .9) for (const side of [-1, 1])
    plazaSpots.push({ at: [side * offset, .09, b.depth / 2 + 2.5], outside: true });
  // The physical path is fixed. An exploded view interpolates its presentation offset on the stairs.
  function display([x, y, z]) {
    const level = Math.max(0, Math.min(b.floors.length - 1, (y - readFloor(0).base) / b.story));
    const lower = Math.floor(level), part = level - lower, a = deckShift(lower);
    const next = part ? deckShift(lower + 1) : a;
    return [x + a[0] + (next[0] - a[0]) * part, y, z + a[1] + (next[1] - a[1]) * part];
  }
  function indoor(from, to) {
    const along = route(originals.get(from) || from, originals.get(to) || to);
    if (!deckShift) return along;
    const shifted = (progress, scale) => {
      const pose = along(progress, scale);
      return { ...pose, at: display(pose.at) };
    };
    shifted.observed = (at, scale, insideTrip) => {
      const foot = along.observed(at, scale, insideTrip);
      return foot && { ...foot, at: display(foot.at) };
    };
    return shifted;
  }
  function roomFor(key, agentId) {
    const sits = (room) => room.people.some((p) => p.id === agentId);
    if (!key || key === project.id || key === b.root.id) return b.rooms.find(sits);
    const id = roomGroup(key, groups) || key;
    const own = b.rooms.filter((room) => room.groupId === id);
    const within = own.length ? own : b.rooms.filter((room) => room.path.includes(id));
    return byKey.get(key) || within.find(sits) || within[0];
  }
  function areaFor(room) {
    const floor = readFloor(room.floor);
    const area = floor.guestArea(floor.passages[b.floors[room.floor].indexOf(room)]);
    area.outside ??= id => guestSpot(plaza, id);
    return area;
  }
  const guestSpot = visitorReservations(project, (key, id) => {
    const room = roomFor(key, id);
    return room && (commonAreaGroup(key) || !room.people.some(p => p.id === id)) && areaFor(room);
  });
  function anchor(key, agentId) {
    const room = roomFor(key, agentId);
    if (!room) return guestSpot(plaza, agentId) || { offstage: true };
    const floor = readFloor(room.floor);
    const seat = !commonAreaGroup(key) && floor.seats.find((s) => s.p.id === agentId && s.room === room.key);
    const visit = !seat && guestSpot(areaFor(room), agentId);
    if (!seat && !visit) return { offstage: true };
    if (visit?.outside) return visit;
    const at = seat ? [seat.x, floor.base, seat.z] : visit.at;
    return { at, door: entrance, inside: { id: b.root.id, floor: room.floor }, seated: !!seat, aisleX: seat?.aisleX,
      ...(visit && { guestPath: visit.guestPath }), indoor };
  }
  return function locate(key, agentId) {
    if (!anchors.has(agentId)) anchors.set(agentId, new Map());
    const places = anchors.get(agentId);
    if (!places.has(key)) places.set(key, anchor(key, agentId));
    const origin = places.get(key);
    if (!deckShift || origin.offstage) return origin;
    const view = { ...origin, at: display(origin.at), ...(origin.door && { door: display(entrance) }) };
    originals.set(view, origin);
    return view;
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
