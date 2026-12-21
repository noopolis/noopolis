import { cityLayout, floorPlan } from "./city-layout.ts";
import type { CityPlace, FloorRoom } from "./city-layout.ts";
import { isVisitorVenueUse } from "./venue-programs.ts";
import { isOrgRoomType } from "./org-interiors.ts";
import { sceneArchitecture } from "@noopolis/model";
import type { Society } from "@noopolis/model";
import { romanHouseRooms } from "./roman-interiors.ts";
import type {
  MetropolisBlock, MetropolisBuilding, MetropolisLayout, MetropolisPlace, MetropolisSite,
} from "./metropolis-types.ts";

export type * from "./metropolis-types.ts";

const blockWidth = 28;
const blockDepth = 24;
const streetWidth = 5.6;
const canalWidth = 7.6;
const apartmentCapacity = 6;

// A building before the block grid gives it a shell. Every building has one by the time the layout is returned.
const staged = (draft: Omit<MetropolisBuilding, "unitSites" | "variant" | "shell">): MetropolisBuilding =>
  draft as MetropolisBuilding;
const blockOf = (district: string, sites: MetropolisBuilding[]): MetropolisBlock =>
  ({ district, sites, x: 0, z: 0, width: blockWidth, depth: blockDepth });

export function metropolisLayout(project: Society, architecture: string = sceneArchitecture(project)): MetropolisLayout {
  const { districts, canal } = cityLayout(project);
  const places = new Map<string, MetropolisSite>(), buildings = new Map<string, MetropolisBuilding>(),
    memberships = new Map<string, MetropolisSite[]>(), blocks: MetropolisBlock[] = [];
  const towers: CityPlace[] = architecture === "roman" ? [] : [...districts.values()]
    .flatMap(district => district.places)
    .filter(place => place.kind === "office" && !place.childSkin && place.members.length >= 20)
    .sort((a, b) => b.members.length - a.members.length)
    .slice(0, 2);
  const destination = (place: MetropolisPlace, building: MetropolisBuilding, floor = 0): MetropolisSite => {
    const site = { ...place, building, floor };
    places.set(site.id, site);
    for (const person of site.members) {
      const sites = memberships.get(person.id) || [];
      sites.push(site);
      memberships.set(person.id, sites);
    }
    return site;
  };

  for (const [districtIndex, district] of [...districts.values()].entries()) {
    const homes = district.places.filter(p => p.kind === "house" && !p.childSkin);
    // Visitor venues share the park's block, so adding one never moves the street grid.
    const venue = (p: CityPlace): boolean => isVisitorVenueUse(p.use);
    const publicSites = district.places.filter(p => !homes.includes(p) && !venue(p))
      .concat(district.places.filter(venue));
    const stackCount = Math.ceil(homes.length / apartmentCapacity);
    const stacks = Array.from({ length: stackCount }, (_, i): MetropolisBuilding => {
      const boundary = (n: number): number => {
        const balanced = Math.floor(n * homes.length / stackCount);
        if (n === 0 || n === stackCount || homes.length % stackCount) return balanced;
        const shift = balanced / n < apartmentCapacity && balanced / n >= 3;
        return shift ? balanced + (districtIndex % 2 ? 1 : -1) : balanced;
      };
      const households = homes.slice(boundary(i), boundary(i + 1));
      const first = households[0];
      if (!first) throw new Error("An apartment stack needs a household");
      const rooms = households.length === 1 && first.cityArchitecture === "roman" && "bedrooms" in first.plan &&
        first.plan.bedrooms >= 2 ? romanHouseRooms(first.plan.rooms) : undefined;
      const building = staged({
        id: "@apartments/" + first.id,
        name: households.length === 1 ? first.name : district.name + (stackCount > 1 ? " apartments " + (i + 1) : " apartments"),
        kind: "house",
        use: "apartments",
        members: households.flatMap(home => home.members),
        plan: { floors: rooms ? [rooms.filter(r => r.type !== "bedroom"), rooms.filter(r => r.type === "bedroom")]
          : households.map(home => home.plan.rooms) },
        district: district.id,
        x: 0, z: 0, side: -1,
      });
      building.unitSites = households.map((home, floor) => destination(home, building, floor));
      return building;
    });
    while (stacks.length || publicSites.length) {
      const sites: MetropolisBuilding[] = [];
      while (sites.length < 4 && (stacks.length || publicSites.length)) {
        const stack = stacks.shift();
        if (stack) sites.push(stack);
        const place: (CityPlace & { tower?: number }) | undefined = sites.length < 4 ? publicSites.shift() : undefined;
        if (place) {
          const rank = towers.indexOf(place);
          if (rank >= 0 && "bedrooms" in place.plan) {
            const { rooms } = place.plan;
            const work = rooms.filter((room) => !isOrgRoomType(room.type));
            const shared = rooms.filter((room) => isOrgRoomType(room.type));
            const primary = work.length ? work : rooms;
            const floorSize = Math.ceil(primary.length / 8);
            const floors: FloorRoom[][] = [];
            place.tower = rank + 1;
            for (let k = 0; k < primary.length; k += floorSize)
              floors.push(primary.slice(k, k + floorSize));
            // Place shared org rooms (meeting, breakroom, ops/reception) on lower tower floors without adding extra
            // stories or widening the tower past a standard office block.
            shared.forEach((room, k) => floors[k % floors.length]?.push(room));
            place.plan = { ...place.plan, floors };
          }
          const building = staged(place);
          building.unitSites = [destination(place, building)];
          sites.push(building);
        }
      }
      blocks.push(blockOf(district.id, sites));
    }
  }

  const unattached = project.people.filter(p => !memberships.has(p.id));
  if (unattached.length) {
    const hall = staged({
      id: "@hall/" + project.id,
      name: project.name,
      kind: "office",
      use: "community",
      members: unattached,
      district: project.id,
      plan: floorPlan({ kind: "office", use: "community", members: unattached }, project.relations),
      x: 0, z: 0, side: -1,
    });
    hall.unitSites = [];
    const block = blocks.find(item => item.sites.length < 4);
    if (block) block.sites.push(hall);
    else blocks.push(blockOf(project.id, [hall]));
  }
  if (!blocks.length) blocks.push(blockOf(project.id, []));

  const columns = Math.ceil(Math.sqrt(blocks.length));
  const rows = Math.ceil(blocks.length / columns);
  const canalAfter = Math.floor(columns / 2);
  const hasCanal = canal && columns > 1;
  const stepX = blockWidth + streetWidth;
  const stepZ = blockDepth + streetWidth;
  const tileCenterX = (col: number): number => col * stepX + (hasCanal && col >= canalAfter ? canalWidth + streetWidth : 0);
  for (let i = 0; i < rows * columns; i++) {
    const block = blocks[i] ?? blockOf(project.id, []);
    blocks[i] = block;
    block.x = tileCenterX(i % columns);
    block.z = Math.floor(i / columns) * stepZ;
    block.width = blockWidth;
    block.depth = blockDepth;
    block.sites.forEach((building, index) => {
      const side = index < 2 ? 1 : -1;
      const { kind, tower, use } = building;
      const wide = kind !== "house" && use !== "office";
      const storeyHeight = tower ? (tower === 1 ? 3.25 : 3.05) : kind === "house" ? 2.36 : 2.7;
      Object.assign(building, {
        cityArchitecture: building.cityArchitecture || architecture,
        x: block.x + (index % 2 ? 1 : -1) * (blockWidth / 4 - .2),
        z: block.z + side * (blockDepth / 4 + .2),
        side,
        variant: i + index * 2,
        shell: {
          width: tower ? 7.8 : wide ? 11.4 : 10.6,
          depth: tower ? 7.1 : wide ? 7.5 : 8.7,
          base: .52,
          height: building.plan.floors.length * storeyHeight,
        },
      });
      buildings.set(building.id, building);
    });
  }

  const left = -stepX / 2 - 1.65, near = -stepZ / 2 - 1.65;
  return {
    id: project.id, places, buildings, memberships, districts, blocks,
    canalX: hasCanal ? tileCenterX(canalAfter - 1) + blockWidth / 2 + streetWidth + canalWidth / 2 : null,
    canalWidth,
    streetWidth,
    bounds: [left, tileCenterX(columns - 1) - left, near, (rows - 1) * stepZ - near],
  };
}

// What the floor lookup reads of a destination: its floor and the building's plan.
export interface FloorSite {
  floor: number;
  building: {
    use: string;
    unitSites: readonly unknown[];
    plan: { floors: readonly (readonly { people: readonly { id: string }[] }[])[] };
    // A building whose guests go up (a café in a tower's sphere) opens on that floor.
    frame?: { guestFloor?: number | undefined } | undefined;
  };
}

export function metropolisFloor(site: FloorSite, personId?: string | null): number {
  const building = site.building;
  if (building.use === "apartments" && building.unitSites.length > 1) return site.floor;
  const floor = personId ? building.plan.floors.findIndex(rooms => rooms.some(room =>
    (room.people || []).some(person => person.id === personId))) : -1;
  return floor < 0 ? building.frame?.guestFloor ?? site.floor : floor;
}
