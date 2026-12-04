import { buildingUse, sceneArchitecture, sceneLayout, isHousehold, knownSkin, nodeLayout, sceneSubtree } from "@noopolis/model";
import type { Person, Relation, Society, Team } from "@noopolis/model";
import { landmarkKind } from "@noopolis/model";
import { buildingLayout } from "./building-layout.ts";
import type { BuildingLayout } from "./building-layout.ts";
import { venueRoomSpec } from "./city-venues.ts";
import { orgSpecializedRooms } from "./org-interiors.ts";

export interface FloorRoom { type: string; name: string; people: Person[]; child?: boolean }
export interface FloorPlan { rooms: FloorRoom[]; floors: FloorRoom[][]; bedrooms: number; desks: number }
export interface EmptyPlan { rooms: never[]; floors: never[][] }
export type PlacePlan = FloorPlan | BuildingLayout | EmptyPlan;
// What floorPlan reads from a place. Callers pass a city place or a hand-built hall.
export interface FloorPlace { kind: string; members: Person[]; use?: string | undefined; name?: string | undefined; cityArchitecture?: string | undefined }

export interface CityPlace {
  id: string;
  name: string;
  kind: string;
  use: string;
  members: Person[];
  district: string;
  plan: PlacePlan;
  x: number;
  z: number;
  side: number;
  lotWidth?: number;
  attachedLeft?: boolean;
  attachedRight?: boolean;
  group?: Team;
  cityArchitecture?: string;
  childSkin?: string | null;
}
export interface CityDistrict { id: string; name: string; places: CityPlace[]; bounds: [number, number, number, number] }
export interface CityFrontage { side: number; plots: number[]; civicX: number }
export interface CityBlock {
  district: CityDistrict;
  homes: CityPlace[];
  civic: CityPlace[];
  x: number;
  z: number;
  frontages: CityFrontage[];
  alleys?: number[];
}
export interface CityLayout {
  id: string;
  layout?: string;
  places: Map<string, CityPlace>;
  districts: Map<string, CityDistrict>;
  architecture: string;
  blocks: CityBlock[];
  xs: number[];
  zs: number[];
  width: number;
  depth: number;
  gap: number;
  channelX: number;
  channelWidth: number;
  bounds: [number, number, number, number];
  canal: boolean;
}

const buildingKinds = new Set(["house", "office", "school"]);
const townSkin = (group: { sceneRenderer?: string | undefined; worldLayout?: string | undefined }) => {
  const layout = nodeLayout(group);
  return layout === "city" || layout === "metropolis" || layout === "amsterdam";
};
const workroomNames = new Map([["archive", "Records room"], ["granary", "Grain store"], ["textiles", "Textile workshop"]]);
export const householdRole = (p: Person | null | undefined, relations: Relation[]): string =>
  p?.householdRole ||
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
  const venue = venueRoomSpec(place.use);
  if (kind === "house") {
    rooms.push(
      { type: "living", name: "Living room", people: [] },
      { type: "kitchen", name: "Kitchen", people: [] },
    );
    rooms.push({ type: "bath", name: "Bathroom", people: [] });
    rooms.push(...bedrooms(members, relations));
  } else if (venue) {
    const [type, name, count] = venue;
    for (let i = 0; i < count; i++)
      rooms.push({ type, name: name + " " + (i + 1), people: i ? [] : members });
  } else {
    const size = kind === "school" ? 8 : 4;
    for (let i = 0; i < Math.max(1, members.length); i += size) {
      const type = kind === "school" ? "classroom" : "office";
      rooms.push({
        type,
        name: (type === "classroom" ? "Classroom" : workroomNames.get(place.use ?? "") || "Office") + " " + (1 + i / size),
        people: members.slice(i, i + size),
      });
    }
  }
  const perFloor = venue?.[3] ?? (kind === "house" ? 6 : kind === "school" ? 2 : 3);
  const floors: FloorRoom[][] = [];
  for (let i = 0; i < rooms.length; i += perFloor) floors.push(rooms.slice(i, i + perFloor));
  if (kind === "office" && !venue && floors[0]) {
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

export function cityLayout(s: Society): CityLayout {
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
      if (g.id !== s.rootGroupId && (townSkin(g) || landmarkKind(s, g) === "district")) return g.id;
    return null;
  }
  function addPlace(t: Team, kind: string): void {
    places.set(t.id, {
      id: t.id,
      name: t.name,
      group: t,
      kind,
      cityArchitecture: sceneArchitecture(s, t, groups),
      use: t.sceneRenderer === "summit" ? "summit" : kind === "office" ? buildingUse(t) : kind,
      childSkin:
        t.id !== s.rootGroupId && knownSkin(t.sceneRenderer) && !townSkin(t)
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
  for (const t of s.teams) {
    let parent = groups.get(t.parentId);
    while (
      parent &&
      !(parent.id !== s.rootGroupId && knownSkin(parent.sceneRenderer) && !townSkin(parent))
    )
      parent = groups.get(parent.parentId);
    if (parent) continue;
    if (t.id === s.rootGroupId && !isHousehold(t) && s.teams.some((child) => child.parentId === t.id)) continue;
    if (t.id !== s.rootGroupId && townSkin(t) && !isHousehold(t)) {
      district(t.id);
      continue;
    }
    const venue = knownSkin(t.sceneRenderer) && !townSkin(t) && t.id !== s.rootGroupId;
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

  const blocks: CityBlock[] = [];
  for (const [id, d] of districts)
    if (!d.places.length && !["city", "amsterdam"].includes(nodeLayout(groups.get(id) ?? {}) ?? "")) districts.delete(id);
  for (const d of districts.values()) {
    const homes = d.places.filter((p) => p.kind === "house");
    const civic = d.places.filter((p) => p.kind !== "house");
    const count = Math.max(1, Math.ceil(homes.length / 10), Math.ceil(civic.length / 2));
    for (let i = 0; i < count; i++) {
      const from = Math.ceil((i * homes.length) / count),
        to = Math.ceil(((i + 1) * homes.length) / count);
      blocks.push({ district: d, homes: homes.slice(from, to), civic: civic.slice(i * 2, i * 2 + 2), x: 0, z: 0, frontages: [] });
    }
  }
  const layoutKind = sceneLayout(s);
  const amsterdam = layoutKind === "amsterdam";
  const cols = Math.max(1, Math.round(Math.sqrt(blocks.length * 0.72)));
  const rows = Math.max(1, Math.ceil(blocks.length / cols));
  const width = amsterdam ? 27.6 : 35,
    depth = amsterdam ? 16.6 : 18,
    gap = amsterdam ? 3.8 : 4,
    channelWidth = amsterdam ? 7.4 : 8;
  const bank = Math.ceil(cols / 2);
  const xs = Array.from({ length: cols }, (_, i) => i * (width + gap) + (i >= bank ? channelWidth + gap : 0));
  const zs = Array.from({ length: rows }, (_, i) => i * (depth + gap));
  blocks.forEach((b, index) => {
    b.x = xs[index % cols]!;
    b.z = zs[Math.floor(index / cols)]!;
    if (amsterdam) {
      const lotWidth = 2.72;
      b.alleys = [b.x - 3.62, b.x + 3.62];
      b.frontages = [-1, 1].map((side, row) => {
        const civicX = b.x + (row ? -8.6 : 8.6);
        const fillOffsets = row ? [5.88, 8.6, 11.32, -1.36, 1.36] : [-11.32, -8.6, -5.88, -1.36, 1.36];
        const plots = [...fillOffsets].sort((a, c) => a - c).map((dx) => b.x + dx);
        const publicSite = b.civic[row];
        if (publicSite) Object.assign(publicSite, { x: civicX, z: b.z + side * 4.25, side });
        const half = Math.ceil(b.homes.length / 2);
        const houses = row ? b.homes.slice(half) : b.homes.slice(0, half);
        for (const [i, home] of houses.entries()) {
          const offset = fillOffsets[i] ?? fillOffsets.at(-1)!;
          Object.assign(home, { x: b.x + offset, z: b.z + side * 4.11, side, lotWidth });
        }
        for (const home of houses) {
          home.attachedLeft = houses.some((other) => other !== home && Math.abs(home.x - other.x - lotWidth) < 0.01);
          home.attachedRight = houses.some((other) => other !== home && Math.abs(other.x - home.x - lotWidth) < 0.01);
        }
        return { side, plots, civicX };
      });
      return;
    }
    b.frontages = [-1, 1].map((side, row) => {
      // Vary where the public building meets the street on each side of the block.
      const civicSlot = (5 + index * 2 + row * 3) % 6;
      const plots: number[] = [];
      let edge = b.x - width / 2 + 0.3,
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
  const channelX = xs[bank - 1]! + width / 2 + gap + channelWidth / 2;
  const bounds: [number, number, number, number] = [
    -width / 2 - gap,
    Math.max(xs.at(-1)! + width / 2 + gap, channelX + channelWidth / 2 + 2),
    -depth / 2 - gap,
    zs.at(-1)! + depth / 2 + gap,
  ];
  return {
    id: s.id,
    layout: layoutKind,
    places,
    districts,
    architecture: sceneArchitecture(s, s, groups),
    blocks,
    xs,
    zs,
    width,
    depth,
    gap,
    channelX,
    channelWidth,
    bounds,
    canal: s.cityLandscape !== "park",
  };
}
