import { buildingUse, sceneArchitecture, sceneLayout, isHousehold, knownSkin, rendererRegistry, sceneSubtree } from "@noopolis/model";
import type { Person, Relation, Society, Team } from "@noopolis/model";
import { ageGroup, landmarkKind } from "@noopolis/model";
import { buildingLayout } from "./building-layout.ts";
import { venueProgram, venueRooms } from "./venue-programs.ts";
import { romanVenueRooms } from "./roman-venue-programs.ts";
import { orgSpecializedRooms } from "./org-interiors.ts";
import { placeParcel } from "./city-parcels.ts";
import type { CityBlock, CityDistrict, CityLayout, CityPlace, FloorPlace, FloorPlan, FloorRoom } from "./city-layout-types.ts";
export type { CityBlock, CityDistrict, CityFrontage, CityLayout, CityPlace, EmptyPlan, FloorPlace, FloorPlan, FloorRoom, PlacePlan } from "./city-layout-types.ts";

const buildingKinds = new Set(["house", "office", "school"]);
const isStreetNode = (group: Team) =>
  [group.worldLayout, group.sceneRenderer].some(id => rendererRegistry.get(id)?.engine === "street");
// The most desks one department's room holds before it takes another.
const DEPARTMENT_ROOM = 8;
const workroomNames = new Map([["archive", "Records room"], ["granary", "Grain store"], ["textiles", "Textile workshop"]]);
export const householdRole = (p: Person | null | undefined, relations: Relation[]): string =>
  (p && (p.householdRole || p.age !== undefined) ? ageGroup(p) : undefined) ||
  (p?.role === "Student" && relations.some((r) => r.to === p.id && r.type === "Cares for") ? "child" : "adult");

function bedrooms(members: Person[], relations: Relation[]): FloorRoom[] {
  const adults = new Set(members.filter((p) => householdRole(p, relations) !== "child").map((p) => p.id));
  const partners = new Map<string, string>();
  for (const { from, to, type } of relations) {
    if (
      type !== "Is partnered with" ||
      !adults.has(from) ||
      !adults.has(to) ||
      partners.has(from) ||
      partners.has(to)
    )
      continue;
    partners.set(from, to);
    partners.set(to, from);
  }
  const people = new Map(members.map((p) => [p.id, p])),
    rooms: FloorRoom[] = [];
  for (const p of members) {
    if (!people.has(p.id)) continue;
    const partnerId = partners.get(p.id);
    const partner = partnerId === undefined ? undefined : people.get(partnerId);
    const child = !adults.has(p.id);
    rooms.push({
      type: "bedroom",
      name: child ? "Child’s room" : "Bedroom",
      child,
      people: partner ? [p, partner] : [p],
    });
    people.delete(p.id);
    if (partner) people.delete(partner.id);
  }
  return rooms;
}

export function floorPlan(place: FloorPlace, relations: Relation[]): FloorPlan {
  const { kind, members } = place;
  const rooms: FloorRoom[] = [];
  // Roman places keep their own period venue rooms instead of collapsing to generic offices.
  const roman = place.cityArchitecture === "roman";
  const venue = roman ? undefined : venueProgram(place.use);
  const romanRooms = roman && kind !== "house" && !place.departments?.length
    ? romanVenueRooms(place.use, place.name, members)
    : undefined;
  if (kind === "house") {
    rooms.push(
      { type: "living", name: "Living room", people: [] },
      { type: "kitchen", name: "Kitchen", people: [] },
    );
    rooms.push({ type: "bath", name: "Bathroom", people: [] });
    rooms.push(...bedrooms(members, relations));
  } else if (venue) rooms.push(...venueRooms(venue, members));
  else if (romanRooms) rooms.push(...romanRooms);
  else {
    const size = kind === "school" ? 8 : 4;
    const seated = new Set<string>();
    if (kind === "office")
      for (const { name, people } of place.departments ?? []) {
        const own = people.filter((p) => !seated.has(p.id) && members.includes(p));
        for (const p of own) seated.add(p.id);
        for (let i = 0; i < own.length; i += DEPARTMENT_ROOM)
          rooms.push({ type: "office", name: name + (i ? " " + (1 + i / DEPARTMENT_ROOM) : ""), people: own.slice(i, i + DEPARTMENT_ROOM) });
      }
    const rest = members.filter((p) => !seated.has(p.id));
    for (let i = 0; i < Math.max(rooms.length ? 0 : 1, rest.length); i += size) {
      const type = kind === "school" ? "classroom" : "office";
      rooms.push({
        type,
        name: (type === "classroom" ? "Classroom" : workroomNames.get(place.use ?? "") || "Office") + " " + (1 + i / size),
        people: rest.slice(i, i + size),
      });
    }
  }
  const perFloor = venue?.perFloor ?? (kind === "house" ? 6 : kind === "school" ? 2 : 3);
  const floors: FloorRoom[][] = [];
  for (let i = 0; i < rooms.length; i += perFloor) floors.push(rooms.slice(i, i + perFloor));
  if (kind === "office" && !venue && !romanRooms && floors[0]) {
    const extra = orgSpecializedRooms(place);
    if (extra.length) {
      rooms.push(...extra);
      floors[0].push(...extra);
    }
  }
  return {
    rooms,
    floors,
    bedrooms: rooms.filter((r) => r.type === "bedroom").length,
    desks: kind === "house" ? 0 : members.length,
  };
}

// The places and districts of a street world, before any layout gives them a position.
export interface CityPlaces { places: Map<string, CityPlace>; districts: Map<string, CityDistrict>; groups: Map<string | null | undefined, Team> }

export function cityPlaces(s: Society): CityPlaces {
  const groups = new Map<string | null | undefined, Team>(s.teams.map((g) => [g.id, g]));
  const places = new Map<string, CityPlace>(),
    districts = new Map<string, CityDistrict>();
  function district(id: string): CityDistrict {
    let found = districts.get(id);
    if (!found) {
      found = { id, name: groups.get(id)?.name || s.name, places: [], bounds: [0, 0, 0, 0] };
      districts.set(id, found);
    }
    return found;
  }
  function districtOf(t: Team): string | null {
    for (let g = groups.get(t.parentId); g; g = groups.get(g.parentId))
      if (g.id !== s.rootGroupId && (isStreetNode(g) || landmarkKind(s, g) === "district")) return g.id;
    return null;
  }
  function addPlace(t: Team, kind: string): void {
    // Embedded building rooms retain team IDs, so a visitor can target a different
    // department even when both teams share one street address.
    const teamRooms = rootIsSingleBuilding(t) && buildingUse(t) === "office" &&
      s.teams.some(child => child.parentId === t.id && child.groupType === "Team");
    places.set(t.id, {
      id: t.id,
      name: t.name,
      group: t,
      kind,
      cityArchitecture: sceneArchitecture(s, t, groups),
      use: t.sceneRenderer === "summit" ? "summit" : kind === "office" ? buildingUse(t) : kind,
      childSkin:
        teamRooms ? "building" :
        t.id !== s.rootGroupId && knownSkin(t.sceneRenderer) && !isStreetNode(t)
          ? (t.sceneRenderer as string)
          : null,
      members: [],
      district: "",
      plan: { floors: [], rooms: [] },
      x: 0,
      z: 0,
      side: -1,
    });
    const home = kind === "house" ? districtOf(t) : null;
    if (home) district(home);
  }
  const rootIsSingleBuilding = (t: Team): boolean =>
    t.id === s.rootGroupId &&
    !isHousehold(t) &&
    (!!t.buildingUse || t.mapSymbol === "office") &&
    !s.teams.some(
      (child) =>
        child.parentId === t.id &&
        (isStreetNode(child) ||
          isHousehold(child) ||
          knownSkin(child.sceneRenderer) ||
          !!child.buildingUse ||
          child.mapSymbol === "district" ||
          child.mapSymbol === "office"),
    );
  for (const t of s.teams) {
    let parent = groups.get(t.parentId);
    while (
      parent &&
      !(parent.id !== s.rootGroupId && knownSkin(parent.sceneRenderer) && !isStreetNode(parent)) &&
      !rootIsSingleBuilding(parent)
    )
      parent = groups.get(parent.parentId);
    if (parent) continue;
    if (
      t.id === s.rootGroupId &&
      !isHousehold(t) &&
      !rootIsSingleBuilding(t) &&
      s.teams.some(
        (child) =>
          child.parentId === t.id &&
          (isHousehold(child) ||
            isStreetNode(child) ||
            child.groupType === "Organization" ||
            !!child.mapSymbol ||
            knownSkin(child.sceneRenderer)),
      )
    )
      continue;
    if (t.id !== s.rootGroupId && isStreetNode(t) && !isHousehold(t)) {
      district(t.id);
      continue;
    }
    const venue = knownSkin(t.sceneRenderer) && !isStreetNode(t) && t.id !== s.rootGroupId;
    const kind: string = venue
      ? "office"
      : !t.mapSymbol && !isHousehold(t) && t.buildingUse
        ? "office"
        : landmarkKind(s, t);
    if (buildingKinds.has(kind)) addPlace(t, kind);
  }
  const workTeam = (t: Team | undefined): t is Team =>
    !!t && !t.mapSymbol && !knownSkin(t.sceneRenderer) && (!t.groupType || t.groupType === "Team");
  for (const id of new Set(s.people.flatMap((p) => p.teamIds))) {
    let team = groups.get(id);
    if (!workTeam(team) || places.has(id)) continue;
    let ancestor = groups.get(team.parentId);
    while (workTeam(ancestor) && !places.has(ancestor.id)) {
      team = ancestor;
      ancestor = groups.get(ancestor.parentId);
    }
    while (ancestor && !places.has(ancestor.id)) ancestor = groups.get(ancestor.parentId);
    if (!ancestor && !places.has(team.id)) addPlace(team, "office");
  }
  // A department can seat its members in its enclosing workplace.
  const venue = new Map<string, string>();
  for (const t of s.teams) {
    let g: Team | undefined = t;
    while (g && !places.has(g.id)) g = groups.get(g.parentId);
    if (g) venue.set(t.id, g.id);
  }
  for (const p of s.people) {
    for (const id of new Set(p.teamIds.map((id) => venue.get(id)).filter((v): v is string => !!v))) places.get(id)!.members.push(p);
  }
  // A team of two or more seated in an enclosing office is a department of it, with a room of its own.
  for (const t of s.teams) {
    const place = places.get(venue.get(t.id) ?? "");
    if (!place || place.id === t.id || place.kind !== "office" || isHousehold(t) || t.groupType === "Organization") continue;
    const people = s.people.filter((p) => p.teamIds.includes(t.id));
    if (people.length >= 2) (place.departments ??= []).push({ name: t.name, people });
  }
  for (const p of places.values()) {
    const t = p.group;
    if (!t) continue;
    // Early Ward files store the district in the workplace description or school name.
    const legacy = [...districts.values()].find(
      (d) => t.description === "A local workplace in " + d.name + "." || t.name === d.name + " School",
    );
    p.district = (groups.has(t.cityDistrict) && t.cityDistrict) || legacy?.id || districtOf(t) || s.id;
    district(p.district).places.push(p);
    p.plan = p.childSkin ? buildingLayout(sceneSubtree(s, t, p.childSkin), { embedRooms: true }) : floorPlan(p, s.relations);
  }
  for (const spot of s.outdoorPlaces || []) {
    const place: CityPlace = { x: 0, z: 0, side: -1, ...spot, use: "park", members: [], plan: { floors: [[]], rooms: [] } };
    places.set(spot.id, place);
    district(spot.district).places.push(place);
  }

  for (const [id, d] of districts)
    if (!d.places.length && !groups.get(id)?.worldLayout && !groups.get(id)?.sceneRenderer) districts.delete(id);
  return { places, districts, groups };
}

export function cityLayout(s: Society): CityLayout {
  const { places, districts, groups } = cityPlaces(s);
  const blocks: CityBlock[] = [];
  for (const d of districts.values()) {
    const homes = d.places.filter((p) => p.kind === "house");
    const civic = d.places.filter((p) => p.kind !== "house");
    const count = Math.max(1, Math.ceil(homes.length / 10), Math.ceil(civic.length / 2));
    for (let i = 0; i < count; i++) {
      const from = Math.ceil((i * homes.length) / count),
        to = Math.ceil(((i + 1) * homes.length) / count);
      blocks.push({ district: d, homes: homes.slice(from, to), civic: civic.slice(i * 2, i * 2 + 2),
        x: 0, z: 0, frontages: [] });
    }
  }
  const grid = cityGrid(blocks.length);
  const { width, depth, xs, zs } = grid;
  blocks.forEach((b, index) => {
    b.x = xs[index % xs.length]!;
    b.z = zs[Math.floor(index / xs.length)]!;
    b.frontages = [-1, 1].map((side, row) => {
      // Vary where the public building meets the street on each side of the block.
      const civicSlot = (5 + index * 2 + row * 3) % 6;
      const plots: number[] = [];
      let edge = b.x - 35 / 2 + 0.3,
        civicX = 0;
      for (let slot = 0; slot < 6; slot++) {
        const civic = slot === civicSlot,
          frontage = civic ? 8.85 : 5.1;
        const x = edge + frontage / 2;
        if (civic) civicX = x;
        else plots.push(x);
        edge += frontage;
      }
      const publicSite = b.civic[row];
      if (publicSite) Object.assign(publicSite, { x: civicX, z: b.z + side * 4.5, side });
      const half = Math.ceil(b.homes.length / 2);
      const houses = row ? b.homes.slice(half) : b.homes.slice(0, half);
      for (const [i, home] of houses.entries()) {
        const column = Math.floor(((i + 0.5) * plots.length) / houses.length);
        Object.assign(home, { x: plots[column], z: b.z + side * (4.05 + ((column + index) % 3) * 0.24), side });
      }
      return { side, plots, civicX };
    });
  });
  for (const d of districts.values()) {
    const local = blocks.filter((b) => b.district === d);
    d.bounds = [
      Math.min(...local.map((b) => b.x)) - width / 2,
      Math.max(...local.map((b) => b.x)) + width / 2,
      Math.min(...local.map((b) => b.z)) - depth / 2,
      Math.max(...local.map((b) => b.z)) + depth / 2,
    ];
  }
  for (const block of blocks) for (const place of [...block.homes, ...block.civic]) placeParcel(place);
  return {
    ...grid,
    id: s.id,
    layout: sceneLayout(s),
    places,
    districts,
    architecture: sceneArchitecture(s, s, groups),
    blocks,
    canal: s.cityLandscape !== "park",
  };
}

function cityGrid(blocks: number): Pick<CityLayout, "xs" | "zs" | "width" | "depth" | "gap" | "channelX" | "channelWidth" | "bounds"> {
  const cols = Math.max(1, Math.round(Math.sqrt(blocks * .72)));
  const rows = Math.max(1, Math.ceil(blocks / cols));
  const width = 35, depth = 18, gap = 4, channelWidth = 8;
  const bank = Math.ceil(cols / 2);
  const xs = Array.from({ length: cols }, (_, i) => i * (width + gap) + (i >= bank ? channelWidth + gap : 0));
  const zs = Array.from({ length: rows }, (_, i) => i * (depth + gap));
  const channelX = xs[bank - 1]! + width / 2 + gap + channelWidth / 2;
  return { xs, zs, width, depth, gap, channelX, channelWidth, bounds: [
    -width / 2 - gap,
    Math.max(xs.at(-1)! + width / 2 + gap, channelX + channelWidth / 2 + 2),
    -depth / 2 - gap,
    zs.at(-1)! + depth / 2 + gap,
  ] };
}
