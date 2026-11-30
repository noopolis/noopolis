// Which site, room and district a key (a group, a place or a room) names in a street scene. DOM-free:
// the Node live session reaches it through the street paths context.
import type { Society, Team } from "@noopolis/model";
import type { Bounds4 } from "../layout/indoor-walk.ts";
import type { LocatedRoom } from "./live-anchor-types.ts";

// A room of a nested building's plan, which a key can name with its group and its own key.
export type NavRoom = LocatedRoom & { groupId: string };
const isNavRoom = (room: unknown): room is NavRoom =>
  typeof room === "object" && room !== null && "groupId" in room && typeof room.groupId === "string" && "key" in room;

export interface NavBuilding { district: string; childSkin?: string | null | undefined; plan: { rooms?: readonly unknown[] | undefined } }
export interface NavSite { id: string; building: NavBuilding }
export interface NavDistrict { id: string; parent?: string | undefined; bounds?: Bounds4 | undefined }
interface NavBlock { district: unknown; sites: readonly unknown[]; x: number; z: number; width: number; depth: number }
// The fields of a street scene the navigation reads; a built scene fits.
export interface NavCity<S extends NavSite, D extends NavDistrict> {
  places: ReadonlyMap<string, S>;
  districts: ReadonlyMap<string, D>;
  blocks?: readonly NavBlock[] | undefined;
  bounds: Bounds4;
  regions?: ReadonlyMap<string, unknown> | undefined;
}
export type NavigatedDistrict<D extends NavDistrict> = D & { parent: string; bounds: Bounds4 };
export interface StreetNavigation<S extends NavSite, D extends NavDistrict> {
  districts: Map<string, NavigatedDistrict<D>>;
  parents(id: string): NavigatedDistrict<D>[];
  resolve(id: string, key?: string): { site?: S | undefined; room?: NavRoom | undefined; district?: NavigatedDistrict<D> | null | undefined };
}

export function roomIn(building: NavBuilding | undefined, id: string, key: string | undefined): NavRoom | undefined {
  if (!building?.childSkin) return;
  const rooms = (building.plan.rooms ?? []).filter(isNavRoom);
  return rooms.find(r => r.groupId === id && r.key === key) || rooms.find(r => r.groupId === id);
}

function districtBounds(city: NavCity<NavSite, NavDistrict>, id: string): Bounds4 {
  const blocks = (city.blocks ?? []).filter(block => block.district === id && block.sites.length);
  return blocks.length ? [
    Math.min(...blocks.map(b => b.x - b.width / 2 - 1)), Math.max(...blocks.map(b => b.x + b.width / 2 + 1)),
    Math.min(...blocks.map(b => b.z - b.depth / 2 - 1)), Math.max(...blocks.map(b => b.z + b.depth / 2 + 1)),
  ] : city.bounds;
}

export function streetNavigation<S extends NavSite, D extends NavDistrict>(city: NavCity<S, D>, project: Society): StreetNavigation<S, D> {
  const groups = new Map<string, Team>(project.teams.map(t => [t.id, t]));
  const districts = new Map<string, NavigatedDistrict<D>>([...city.districts].map(([id, d]) => [
    id, { ...d, parent: d.parent || project.id, bounds: d.bounds && (city.regions || !city.blocks?.length) ? d.bounds : districtBounds(city, id) },
  ]));
  const parents = (id: string): NavigatedDistrict<D>[] => {
    const path: NavigatedDistrict<D>[] = [];
    for (let d = districts.get(id); d && d.id !== project.id; d = districts.get(d.parent)) path.unshift(d);
    return path;
  };
  function resolve(id: string, key?: string): ReturnType<StreetNavigation<S, D>["resolve"]> {
    let group = groups.get(id);
    while (group && !city.places.has(group.id) && !districts.has(group.id)) group = group.parentId ? groups.get(group.parentId) : undefined;
    const site = city.places.get(group?.id || id), district = districts.get(site?.building.district || group?.id || id);
    const room = id !== site?.id ? roomIn(site?.building, id, key) : undefined;
    return { site, district: district?.id !== project.id ? district : null, room };
  }
  return { districts, parents, resolve };
}
