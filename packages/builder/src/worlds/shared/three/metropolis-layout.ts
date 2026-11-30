// @ts-nocheck
import { cityLayout, floorPlan } from "../layout/city-layout.ts";
import { sceneArchitecture } from "@noopolis/model";
import { romanHouseRooms } from "./roman-interiors.ts";

const blockWidth = 28;
const blockDepth = 24;
const streetWidth = 5.6;
const canalWidth = 7.6;
const apartmentCapacity = 6;

export function metropolisLayout(project, architecture = sceneArchitecture(project)) {
  const { districts, canal } = cityLayout(project);
  const places = new Map(), buildings = new Map(), memberships = new Map(), blocks = [];
  const towers = architecture === "roman" ? [] : [...districts.values()]
    .flatMap(district => district.places)
    .filter(place => place.kind === "office" && !place.childSkin && place.members.length >= 20)
    .sort((a, b) => b.members.length - a.members.length)
    .slice(0, 2);
  const destination = (place, building, floor = 0) => {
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
    const venue = p => p.use === "mall" || p.use === "restaurant";
    const publicSites = district.places.filter(p => !homes.includes(p) && !venue(p))
      .concat(district.places.filter(venue));
    const stackCount = Math.ceil(homes.length / apartmentCapacity);
    const stacks = Array.from({ length: stackCount }, (_, i) => {
      const boundary = n => {
        const balanced = Math.floor(n * homes.length / stackCount);
        if (n === 0 || n === stackCount || homes.length % stackCount) return balanced;
        const shift = balanced / n < apartmentCapacity && balanced / n >= 3;
        return shift ? balanced + (districtIndex % 2 ? 1 : -1) : balanced;
      };
      const households = homes.slice(boundary(i), boundary(i + 1));
      const first = households[0];
      const twoStorey = households.length === 1 && first.cityArchitecture === "roman" && first.plan.bedrooms >= 2;
      const rooms = twoStorey && romanHouseRooms(first.plan.rooms);
      const building = {
        id: "@apartments/" + households[0].id,
        name: households.length === 1 ? first.name : district.name + (stackCount > 1 ? " apartments " + (i + 1) : " apartments"),
        kind: "house",
        use: "apartments",
        members: households.flatMap(home => home.members),
        plan: { floors: twoStorey ? [rooms.filter(r => r.type !== "bedroom"), rooms.filter(r => r.type === "bedroom")]
          : households.map(home => home.plan.rooms) },
        district: district.id,
        unitSites: [],
      };
      building.unitSites = households.map((home, floor) => destination(home, building, floor));
      return building;
    });
    while (stacks.length || publicSites.length) {
      const sites = [];
      while (sites.length < 4 && (stacks.length || publicSites.length)) {
        if (stacks.length) sites.push(stacks.shift());
        if (sites.length < 4 && publicSites.length) {
          const building = publicSites.shift();
          const rank = towers.indexOf(building);
          if (rank >= 0) {
            const { rooms } = building.plan;
            const floorSize = Math.ceil(rooms.length / 8);
            building.tower = rank + 1;
            building.plan = { ...building.plan, floors: [] };
            for (let k = 0; k < rooms.length; k += floorSize)
              building.plan.floors.push(rooms.slice(k, k + floorSize));
          }
          building.unitSites = [destination(building, building)];
          sites.push(building);
        }
      }
      blocks.push({ district: district.id, sites });
    }
  }

  const unattached = project.people.filter(p => !memberships.has(p.id));
  if (unattached.length) {
    const hall = {
      id: "@hall/" + project.id,
      name: project.name,
      kind: "office",
      use: "community",
      members: unattached,
      district: project.id,
      unitSites: [],
    };
    hall.plan = floorPlan(hall, project.relations);
    const block = blocks.find(item => item.sites.length < 4);
    if (block) block.sites.push(hall);
    else blocks.push({ district: project.id, sites: [hall] });
  }
  if (!blocks.length) blocks.push({ district: project.id, sites: [] });

  const columns = Math.ceil(Math.sqrt(blocks.length));
  const rows = Math.ceil(blocks.length / columns);
  const canalAfter = Math.floor(columns / 2);
  const hasCanal = canal && columns > 1;
  const stepX = blockWidth + streetWidth;
  const stepZ = blockDepth + streetWidth;
  const tileCenterX = col => col * stepX + (hasCanal && col >= canalAfter ? canalWidth : 0);
  for (let i = 0; i < rows * columns; i++) {
    if (!blocks[i]) blocks[i] = { district: project.id, sites: [] };
    const block = blocks[i];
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
    canalX: hasCanal ? tileCenterX(canalAfter - 1) + (stepX + canalWidth) / 2 : null,
    canalWidth,
    streetWidth,
    bounds: [left, tileCenterX(columns - 1) - left, near, (rows - 1) * stepZ - near],
  };
}

export function metropolisFloor(site, personId) {
  const building = site.building;
  if (!personId || (building.use === "apartments" && building.unitSites.length > 1)) return site.floor;
  const floor = building.plan.floors.findIndex(rooms => rooms.some(room =>
    (room.people || []).some(person => person.id === personId)));
  return floor < 0 ? site.floor : floor;
}
