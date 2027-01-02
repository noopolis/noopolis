import { buildingFloor } from "./building-floor.ts";
import { floorInPlanInSteps } from "./city-floors.ts";
import { finishSteps, inOneStep, type Steps, type WorkSteps, liveNoise } from "../../core/index.ts";
import type { WorldFloor } from "./city-floors.ts";
import { indoorWalk, passageOf, projectWalkFloor } from "./indoor-walk.ts";
import type { WalkFloor, WalkPoint } from "./indoor-walk.ts";
import type { BuildingLayout, BuildingRoom } from "./building-layout.ts";
import { anchorsOnly } from "./city-solids.ts";
import { standInSteps, withStandIns } from "./interior-kit.ts";
import { walkable } from "./floor-architecture.ts";
import { headingToWorld, toWorld } from "./place-frame.ts";
import { commonAreaGroup, householdMeals, type HomeMoment } from "@noopolis/model";
import type { HouseholdMeals, Society, Team } from "@noopolis/model";
import { floorVisitorSpaces, outsideVisitorSpaces, visitorReservations } from "./visitor-spaces.ts";
import type { DrawnSeat, Point3 } from "./interior-types.ts";
import type { StreetPaths } from "./street-paths-graph.ts";
import { seatIn, type HomeSeat } from "./dish-spots.ts";
import { liveHomeActivity, sharedHomeFloors, homeFloors, houseRoutineSpot } from "./house-routines.ts";
import type { HomeActivity, HouseRoutineSpot } from "./house-routines.ts";
import { venueBrowseSpot } from "./venue-browse-spot.ts";
import { guestPathOf, guestPose, isStanding, serveOf } from "./live-anchor-types.ts";
import type { Anchor, GuestArea, ParkSpot, PlazaSpot, GuestFloor, GuestSpots, IndoorFoot, Located, LocatedBuilding, LocatedRoom,
  LocatedSite, Placed, PlacedBedSite, PlanRoomShape, ResolveSite, StreetCity } from "./live-anchor-types.ts";

// Design keys become points in the mounted scene. A location is
// { at, door?, inside?: { id, floor }, seated } in that scene's own metres.

// A room key is its group ID followed by the office number.
function roomGroup(key: string, groups: ReadonlyMap<string | null | undefined, unknown>): string | null {
  const cut = key.lastIndexOf("/");
  return cut > 0 && !groups.has(key) && groups.has(key.slice(0, cut)) ? key.slice(0, cut) : null;
}

const planRooms = (building: LocatedBuilding, floor: number): readonly PlanRoomShape[] => building.plan.floors[floor] ?? [];

// The floor a person works or lives on in a site: their own, unless a stack of homes shares the building.
function residentFloor(site: LocatedSite, personId: string | undefined): number {
  const building = site.building;
  if (!personId || (building.use === "apartments" && building.unitSites.length > 1)) return site.floor;
  const floor = building.plan.floors.findIndex((_, i) => planRooms(building, i).some(room =>
    (room.people || []).some(person => person.id === personId)));
  if (floor >= 0) return floor;
  return building.frame?.guestFloor ?? site.floor;
}

const noShift: readonly number[] = [0, 0];

type StreetLocator = Located & {
  bed(household: string, personId: string): PlacedBedSite | undefined;
  houseSpot(household: string, personId: string, minute: number | undefined): HouseRoutineSpot | undefined;
  venueSpot(placeId: string, personId: string, spotName: string): HouseRoutineSpot | undefined;
  seatIn(household: string, personId: string, room: string): HomeSeat | undefined;
  housePhase(household: string | undefined, minute: number | undefined, id: string): HomeActivity;
  prepare(): Steps<void>;
  catchUp(): Steps<void>;
};
type BuildingScene = WalkFloor & { seats: (DrawnSeat & { room: string })[] };

// With `deferGuests`, a guest whose floor's guest places are not worked out yet is `pending` instead of working them
// out at once (a large floor's furniture is more than one frame), and `catchUp` works them out.
export function streetLocator(city: StreetCity, project: Society, resolve: ResolveSite, deferGuests = false): StreetLocator {
  const groups = new Map<string, Team>(project.teams.map((t) => [t.id, t]));
  const interiors = new Map<string, GuestFloor<WorldFloor>>(), walks = new WeakMap<LocatedBuilding, ReturnType<typeof indoorWalk>>();
  const beds = new WeakMap<LocatedSite, Map<string, PlacedBedSite>>(), parks = new WeakMap<LocatedBuilding, GuestArea>();
  const outdoors = outsideVisitorSpaces(city), waiting = new Set<GuestArea>();
  function interior(building: LocatedBuilding, floor: number): GuestFloor<WorldFloor> {
    return finishSteps(interiorSteps(building, floor));
  }
  function* interiorSteps(building: LocatedBuilding, floor: number): WorkSteps<GuestFloor<WorldFloor>> {
    const key = building.id + "/" + floor;
    let scene = interiors.get(key);
    if (!scene) {
      // Floors, seats and guest places are worked out in the building's plan, with the kit's stand-ins; anchors leave it
      // turned into the world.
      const drawn = yield* standInSteps(floorInPlanInSteps(building, floor, anchorsOnly));
      // A floor asked for at once meanwhile keeps the one it got. Guest places read only where the floor is, not its light.
      scene = interiors.get(key) ?? { ...drawn, guestArea: floorVisitorSpaces(drawn, function* () {
        return (yield* standInSteps(floorInPlanInSteps(building, floor, undefined, false))).faces;
      }) };
      interiors.set(key, scene);
    }
    return scene;
  }
  function home(agentId: string): LocatedSite | undefined {
    const sites = city.memberships.get(agentId) || [];
    return sites.find((site) => site.kind === "house") || sites[0];
  }
  function floorOf(site: LocatedSite, room: LocatedRoom | null | undefined, id: string, common: boolean): number {
    if (room) return room.floor;
    if (common && site.building.unitSites.length === 1) {
      const target = site.kind === "house"
        ? homeFloors(site.building).find((i) => planRooms(site.building, i).some((r) => r.type === "living"))
        : site.building.plan.floors.findIndex((_, i) => planRooms(site.building, i).some((r) => r.type === "council" || r.type === "meeting"));
      if (target !== undefined && target !== -1) return target;
    }
    return residentFloor(site, id);
  }
  function guestArea(site: LocatedSite, room: LocatedRoom | null | undefined, id: string, checkMember = true,
    common = false): GuestArea | undefined {
    const building = site.building;
    if (building.serviceStops) return;
    if (building.kind === "park") {
      let area = parks.get(building);
      if (!area) {
        let paths: StreetPaths | undefined, spots: ParkSpot[] | undefined;
        const { stay, rest = [] } = building;
        area = { outside: () => stay && outdoors(stay, building.entrance), points: () => {
          if (stay) paths ??= city.streetPaths.walk.paths(stay);
          return spots ??= rest.flatMap(at => {
            const parkPath = paths?.to(at);
            return parkPath ? [{ at, parkPath }] : [];
          });
        } };
        parks.set(building, area);
      }
      return area;
    }
    if (checkMember && (room ? room.people.some(p => p.id === id) : site.members.some(p => p.id === id))) return;
    const floor = floorOf(site, room, id, common), plan = planRooms(building, floor);
    // A visitor goes to the room it came for, unless only staff use it; else the room guests are shown into.
    const asked = room ? plan.indexOf(room) : -1, open = (r: PlanRoomShape): boolean => !r.staffOnly;
    const shown = plan.findIndex((r) => open(r) && (r.type === "living" || r.type === "council" || r.type === "meeting" || r.type === "lobby"));
    const index = asked >= 0 && open(plan[asked]!) ? asked : shown >= 0 ? shown : plan.findIndex(open);
    const inside = interior(building, floor);
    const passage = passageOf(inside, Math.max(0, index));
    if (!passage) return;
    const area = inside.guestArea(passage);
    area.outside ??= () => outdoors(building.entrance);
    return area;
  }
  const reserve = visitorReservations(project, (key: string, id: string) => {
    const common = commonAreaGroup(key);
    const group = common ? null : roomGroup(key, groups);
    const { site, room } = resolve(common || group || key, group ? key : undefined);
    return site && guestArea(site, room, id, !common, !!common);
  });
  function indoors(site: LocatedSite, room: LocatedRoom | null | undefined, agentId: string, common = false): Anchor {
    const building = site.building,
      floors = building.plan.floors.length;
    if (building.serviceStops) {
      const { stand, staff } = building.serviceStops;
      const memberIndex = site.members.findIndex((m) => m.id === agentId);
      const isStaff = memberIndex >= 0;
      const base = isStaff ? staff : stand, other = isStaff ? stand : staff;
      const dx = other[0] - base[0], dz = other[2] - base[2], dist = Math.hypot(dx, dz) || 1;
      const hash = [...agentId].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) & 0xffff, 0);
      const slot = isStaff ? memberIndex : hash % 3;
      const shift = (slot === 0 ? 0 : slot % 2 ? 1 : -1) * 0.12;
      const at: Point3 = [base[0] + (-dz / dist) * shift, base[1], base[2] + (dx / dist) * shift];
      return { siteId: building.id, at, door: building.stay ?? building.entrance, mode: "walk", heading: Math.atan2(dz, dx) };
    }
    if (building.kind === "park") {
      const area = guestArea(site, room, agentId);
      const visit = area ? reserve(area, agentId) : undefined;
      if (!visit) return { siteId: building.id, offstage: true };
      return { siteId: building.id, ...visit,
        door: building.stay, mode: "walk", heading: (building.side ?? 0) * Math.PI / 2 };
    }
    const floor = Math.max(0, Math.min(floors - 1, floorOf(site, room, agentId, common)));
    const inside = interior(building, floor);
    const seat = common ? undefined : inside.seats.find((s) => s.p.id === agentId && (!room || !s.room || s.room === room.key));
    const area = seat ? undefined : guestArea(site, room, agentId, false, common);
    if (deferGuests && area?.isReady?.() === false) { waiting.add(area); return { siteId: building.id, offstage: true, pending: true }; }
    const visit = area ? reserve(area, agentId) : undefined;
    if (!seat && !visit) return { siteId: building.id, offstage: true };
    if (visit && isStanding(visit)) return { ...visit, siteId: building.id, door: building.entrance };
    const spot: Point3 | undefined = seat ? [seat.at[0], inside.base, seat.at[2]] : visit?.at;
    if (!spot) return { siteId: building.id, offstage: true };
    const at = inside.frame ? toWorld(inside.frame, spot) : spot;
    const chair = seat?.chair && (inside.frame ? { ...seat.chair, at: toWorld(inside.frame, seat.chair.at), heading: headingToWorld(inside.frame, seat.chair.heading) } : seat.chair);
    let walk = walks.get(building);
    if (!walk) walks.set(building, (walk = indoorWalk(building, index => interior(building, index))));
    return {
      at, siteId: building.id,
      ...(!common && site.kind === "house" && site.members.some(p => p.id === agentId) && { household: site.id }),
      door: building.entrance, inside: { id: building.id, floor }, indoor: walk,
      interiorScale: inside.sy, aisleX: seat ? seat.aisleX : undefined, ...(visit && { guestPath: guestPathOf(visit) }),
      seated: !!seat, ...(chair && { chair, heading: chair.heading, floorY: inside.base, ...(seat?.rest && { rest: seat.rest }) }),
      ...(visit && guestPose(visit, inside.frame)), ...(visit && serveOf(visit, inside.frame, { id: building.id, floor })),
    };
  }
  function locate(key: string | undefined, agentId: string): Anchor {
    const own = !key || key === project.id || (key === project.rootGroupId && !city.places.has(key));
    if (own) {
      const site = home(agentId);
      if (site) return indoors(site, null, agentId);
      const gate = city.streetPaths.ports.get(project.id)?.walk || city.streetPaths.gate;
      return gate ? { siteId: project.id, at: gate } : { offstage: true };
    }
    const common = commonAreaGroup(key);
    const group = common ? null : roomGroup(key, groups);
    const { site, district, room } = resolve(common || group || key, group ? key : undefined);
    if (site) {
      if (!agentId) {
        const b = site.building;
        const door = b.kind === "park" || b.serviceStops ? (b.stay ?? b.entrance) : b.entrance;
        const at = b.kind === "park" ? b.stay : (door ?? b.stay);
        return at ? { siteId: b.id, at, ...(door && { door }) } : { siteId: b.id, offstage: true };
      }
      return indoors(site, room, agentId, !!common);
    }
    const siteId = district?.id || key;
    const port = city.streetPaths.ports.get(siteId);
    return port ? { siteId, at: port.walk } : { siteId, offstage: true };
  }
  // Beds are addressed by actual household membership. Some homes have sleeping rooms upstairs.
  locate.bed = (household: string, personId: string): PlacedBedSite | undefined => {
    const site = city.places.get(household), building = site?.building;
    if (!site || !building) return;
    let residents = beds.get(site);
    if (!residents) {
      residents = new Map();
      for (let floor = 0; floor < building.plan.floors.length; floor++) {
        if (building.unitSites.length > 1 && floor !== site.floor) continue;
        if (!building.plan.floors[floor]?.some(room => (room.sleepers ?? room.people).length)) continue;
        const { beds: placed = [], frame } = interior(building, floor);
        for (const bed of placed) residents.set(bed.id, { ...bed, inside: { id: building.id, floor },
          ...(frame && { at: toWorld(frame, bed.at), heading: headingToWorld(frame, bed.heading) }) });
      }
      beds.set(site, residents);
    }
    return residents.get(personId);
  };
  let meals: Map<string, HouseholdMeals> | undefined;
  const mealsOf = (household: string | undefined): HouseholdMeals | undefined =>
    household && city.places.get(household)?.kind === "house" ? (meals ??= householdMeals(project)).get(household) : undefined;
  const momentsOf = (household: string | undefined): readonly HomeMoment[] =>
    (household && project.teams.find((team) => team.id === household)?.homeDay?.moments) || [];
  locate.houseSpot = (household: string, personId: string, minute: number | undefined): HouseRoutineSpot | undefined =>
    houseRoutineSpot(city.places.get(household), personId, minute, interior, locate.bed, mealsOf(household), momentsOf(household));
  locate.seatIn = (household: string, personId: string, room: string) => seatIn(city.places.get(household), personId, room, interior);
  locate.venueSpot = (placeId: string, personId: string, spotName: string): HouseRoutineSpot | undefined =>
    venueBrowseSpot(city.places.get(placeId), personId, spotName, interior);
  locate.housePhase = (household: string | undefined, minute: number | undefined, id: string): HomeActivity =>
    liveHomeActivity(household ? city.places.get(household) : undefined, id, minute, mealsOf(household), momentsOf(household));
  locate.prepare = function* () {
    const buildings = new Map<LocatedBuilding, LocatedSite[]>();
    for (const site of city.places.values()) {
      const sites = buildings.get(site.building);
      if (sites) sites.push(site);
      else buildings.set(site.building, [site]);
    }
    for (const [building, sites] of buildings) {
      // Empty sites need no resident floor. Visiting agents prepare their own locations through the reservation below.
      if (building.kind === "park" || !sites.some(site => site.members.length)) continue;
      if (building.planning) yield* building.planning();
      const shared = new Set(sites.flatMap(sharedHomeFloors));
      for (const [floor, rooms] of building.plan.floors.entries()) {
        if (!shared.has(floor) && !rooms.some(room => room.people.length || room.sleepers?.length)) continue;
        yield* interiorSteps(building, floor);
        yield;
      }
    }
    yield* reserve.ready();
  };
  locate.catchUp = function* () {
    for (const area of waiting) { if (area.ready) yield* area.ready(); waiting.delete(area); yield; }
  };
  return locate;
}

// A standalone building or summit. Decks of a summit are drawn apart, so each floor has an offset.
export function buildingLocator(b: BuildingLayout, project: Society,
  deckShift?: (floor: number) => readonly number[] | undefined): Located {
  const groups = new Map<string, Team>(project.teams.map((t) => [t.id, t]));
  const byKey = new Map(b.rooms.map((room) => [room.key, room]));
  const floors = new Map<number, GuestFloor<BuildingScene>>();
  const anchors = new Map<string, Map<string | undefined, Anchor>>(), originals = new WeakMap<WalkPoint, WalkPoint>();
  const entrance: Point3 = [0, .09, b.depth / 2 + 1.75];
  const readFloor = (index: number): GuestFloor<BuildingScene> => {
    let scene = floors.get(index);
    if (!scene) {
      const floor = withStandIns(() => buildingFloor(b, index, { embedded: true, mesh: anchorsOnly })), deck = .57 + index * b.story;
      const walk: BuildingScene = {
        ...projectWalkFloor(walkable(floor), index, deck + .16, 1, ([x, y, z]) => [x, deck + y, z]), seats: floor.seats,
      };
      scene = { ...walk, guestArea: floorVisitorSpaces(walk, () => inOneStep(() => withStandIns(() => buildingFloor(b, index, { embedded: true })).mesh.faces
        .map(face => ({ ...face, points: face.points.map(([x = 0, y = 0, z = 0]): Point3 => [x, y + deck, z]) })))) };
      floors.set(index, scene);
    }
    return scene;
  };
  const route = indoorWalk({ id: b.root.id, entrance }, readFloor);
  // The public strip between the benches and the front curb remains clear of
  // both furniture and the central entrance of the standalone building.
  const plazaSpots: PlazaSpot[] = [];
  const plaza: GuestArea = { scope: b, points: () => plazaSpots };
  for (let offset = .9; offset < b.width / 2 + 2.9; offset += .9) for (const side of [-1, 1])
    plazaSpots.push({ at: [side * offset, .09, b.depth / 2 + 2.5], outside: true });
  // The physical path is fixed. An exploded view interpolates its presentation offset on the stairs.
  function display([x, y, z]: Point3): Point3 {
    if (!deckShift) return [x, y, z];
    const level = Math.max(0, Math.min(b.floors.length - 1, (y - readFloor(0).base) / b.story));
    const lower = Math.floor(level), part = level - lower, a = deckShift(lower) ?? noShift;
    const next = part ? deckShift(lower + 1) ?? noShift : a;
    const [ax = 0, az = 0] = a, [nx = 0, nz = 0] = next;
    return [x + ax + (nx - ax) * part, y, z + az + (nz - az) * part];
  }
  function indoor(from?: WalkPoint, to?: WalkPoint): IndoorFoot {
    const along = route((from && originals.get(from)) || from, (to && originals.get(to)) || to);
    if (!deckShift) return along;
    const shifted = (progress: number, scale?: number) => {
      const pose = along(progress, scale);
      return { ...pose, at: display(pose.at) };
    };
    shifted.observed = (at: Parameters<IndoorFoot["observed"]>[0], scale?: number, insideTrip?: boolean) => {
      const foot = along.observed(at, scale, insideTrip);
      return foot && { ...foot, at: display(foot.at) };
    };
    return shifted;
  }
  function roomFor(key: string | undefined, agentId: string): BuildingRoom | undefined {
    const sits = (room: BuildingRoom) => room.people.some((p) => p.id === agentId);
    if (!key || key === project.id || key === b.root.id) return b.rooms.find(sits);
    const id = roomGroup(key, groups) || key;
    const own = b.rooms.filter((room) => room.groupId === id);
    const within = own.length ? own : b.rooms.filter((room) => room.path.includes(id));
    return byKey.get(key) || within.find(sits) || within[0];
  }
  function areaFor(room: BuildingRoom): GuestArea | undefined {
    const floor = readFloor(room.floor);
    const passage = floor.passages[(b.floors[room.floor] ?? []).indexOf(room)];
    if (!passage) return;
    const area = floor.guestArea(passage);
    area.outside ??= id => guestSpot(plaza, id);
    return area;
  }
  const guestSpot: GuestSpots = visitorReservations(project, (key: string, id: string) => {
    const room = roomFor(key, id);
    if (!room || !(commonAreaGroup(key) || !room.people.some(p => p.id === id))) return undefined;
    return areaFor(room);
  });
  function anchor(key: string | undefined, agentId: string): Anchor {
    const room = roomFor(key, agentId);
    if (!room) {
      const spot = guestSpot(plaza, agentId);
      return spot ? { ...spot } : { offstage: true };
    }
    const floor = readFloor(room.floor);
    const seat = commonAreaGroup(key) ? undefined : floor.seats.find((s) => s.p.id === agentId && s.room === room.key);
    const area = seat ? undefined : areaFor(room);
    const visit = area ? guestSpot(area, agentId) : undefined;
    if (!seat && !visit) return { offstage: true };
    if (visit && isStanding(visit)) return { ...visit };
    const at: Point3 | undefined = seat ? [seat.x, floor.base, seat.z] : visit?.at;
    if (!at) return { offstage: true };
    return { at, door: entrance, inside: { id: b.root.id, floor: room.floor }, seated: !!seat, aisleX: seat?.aisleX,
      ...(visit && { guestPath: guestPathOf(visit), ...guestPose(visit, undefined), ...serveOf(visit, undefined, { id: b.root.id, floor: room.floor }) }), indoor };
  }
  return function locate(key: string | undefined, agentId: string): Anchor {
    let places = anchors.get(agentId);
    if (!places) anchors.set(agentId, (places = new Map()));
    let origin = places.get(key);
    if (!origin) places.set(key, (origin = anchor(key, agentId)));
    if (!deckShift || origin.offstage) return origin;
    const view: Placed = { ...origin, at: display(origin.at), ...(origin.door && { door: display(entrance) }) };
    originals.set(view, origin);
    return view;
  };
}

export interface GraphNode { id: string; x: number; y: number; body?: { w?: number } | undefined }

// Physical 3D path length of a walk between two anchors inside the same building, or undefined if not an indoor walk.
export function indoorWalkLength(
  from: Anchor | { offstage?: boolean | undefined; inside?: undefined } | undefined,
  to: Anchor | { offstage?: boolean | undefined; inside?: undefined } | undefined,
): number | undefined {
  if (!from || !to || from.offstage || to.offstage || !from.inside || !to.inside || from.inside.id !== to.inside.id || !from.indoor) return;
  const legs = from.indoor(from, to).legs;
  if (!legs?.length) return;
  const length = legs.reduce((sum, leg) => sum + leg.span, 0);
  return Number.isFinite(length) && length > 0 ? length : undefined;
}

// Graph nodes are already screen points. The ground plane of a pose is the screen itself.
export function graphLocator(project: Society, visible: readonly GraphNode[], ownerId: string): Located {
  const groups = new Map<string | null | undefined, Team>(project.teams.map((t) => [t.id, t]));
  const people = new Map(project.people.map((p) => [p.id, p]));
  const nodes = new Map<string | undefined, GraphNode>(visible.map((node) => [node.id, node]));
  function nodeFor(key: string | undefined, agentId: string): GraphNode | undefined {
    const person = people.get(agentId);
    const first = !key || key === project.id ? person?.teamIds.find((id) => nodes.has(id)) : roomGroup(key, groups) || key;
    for (let group = groups.get(first), guard = 0; group && guard < 64; group = groups.get(group.parentId), guard++) {
      const node = nodes.get(group.id);
      if (node) return node;
    }
    return nodes.get(first) || nodes.get(ownerId + "/members") || nodes.get(ownerId);
  }
  return function locate(key: string | undefined, agentId: string): Anchor {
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
