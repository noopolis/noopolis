import { landmarkKind } from "./orbit-scope.js";
import { buildingUse } from "./city-architecture.js";
import { sceneArchitecture } from "./architecture-kits.js";
import { buildingLayout } from "./building-layout.js";
import { isHousehold, knownSkin, sceneSubtree } from "./scene-kind.js";
export { hasCity, isHousehold } from "./scene-kind.js";

const buildingKinds = new Set(["house", "office", "school"]);
const townSkin = group => group.sceneRenderer === "city" || group.sceneRenderer === "metropolis";
const workroomNames = new Map([["archive", "Records room"], ["granary", "Grain store"], ["textiles", "Textile workshop"]]);
// Venues for visitors get rooms for their guests, not only desks for their staff.
const venueRooms = { mall: ["shop", "Shop", 6, 3], restaurant: ["dining", "Dining room", 2, 2] };
export const householdRole = (p, relations) =>
  p?.householdRole ||
  (p?.role === "Student" && relations.some((r) => r.to === p.id && r.type === "Cares for") ? "child" : "adult");

function bedrooms(members, relations) {
  const adults = new Set(members.filter((p) => householdRole(p, relations) !== "child").map((p) => p.id));
  const partners = new Map();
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
    rooms = [];
  for (const p of members) {
    if (!people.has(p.id)) continue;
    const partner = people.get(partners.get(p.id));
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

export function floorPlan(place, relations) {
  const { kind, members } = place;
  const rooms = [];
  if (kind === "house") {
    rooms.push(
      { type: "living", name: "Living room", people: [] },
      { type: "kitchen", name: "Kitchen", people: [] },
    );
    rooms.push({ type: "bath", name: "Bathroom", people: [] });
    rooms.push(...bedrooms(members, relations));
  } else if (venueRooms[place.use]) {
    const [type, name, count] = venueRooms[place.use];
    for (let i = 0; i < count; i++)
      rooms.push({ type, name: name + " " + (i + 1), people: i ? [] : members });
  } else {
    const size = kind === "school" ? 8 : 4;
    for (let i = 0; i < Math.max(1, members.length); i += size) {
      const type = kind === "school" ? "classroom" : "office";
      rooms.push({
        type,
        name: (type === "classroom" ? "Classroom" : workroomNames.get(place.use) || "Office") + " " + (1 + i / size),
        people: members.slice(i, i + size),
      });
    }
  }
  const perFloor = venueRooms[place.use]?.[3] ?? (kind === "house" ? 6 : kind === "school" ? 2 : 3);
  const floors = [];
  for (let i = 0; i < rooms.length; i += perFloor) floors.push(rooms.slice(i, i + perFloor));
  return {
    rooms,
    floors,
    bedrooms: rooms.filter((r) => r.type === "bedroom").length,
    desks: kind === "house" ? 0 : members.length,
  };
}

export function cityLayout(s) {
  const groups = new Map(s.teams.map((g) => [g.id, g]));
  const places = new Map(),
    districts = new Map();
  function district(id) {
    if (!districts.has(id)) districts.set(id, { id, name: groups.get(id)?.name || s.name, places: [] });
    return districts.get(id);
  }
  function districtOf(t) {
    for (let g = groups.get(t.parentId); g; g = groups.get(g.parentId))
      if (g.id !== s.rootGroupId && (townSkin(g) || landmarkKind(s, g) === "district")) return g.id;
    return null;
  }
  function addPlace(t, kind) {
    places.set(t.id, {
      id: t.id,
      name: t.name,
      group: t,
      kind,
      cityArchitecture: sceneArchitecture(s, t, groups),
      use: t.sceneRenderer === "summit" ? "summit" : kind === "office" ? buildingUse(t) : kind,
      childSkin:
        t.id !== s.rootGroupId && knownSkin(t.sceneRenderer) && !townSkin(t)
          ? t.sceneRenderer
          : null,
      members: [],
    });
    if (kind === "house" && districtOf(t)) district(districtOf(t));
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
    const kind = venue
      ? "office"
      : !t.mapSymbol && !isHousehold(t) && t.buildingUse
        ? "office"
        : landmarkKind(s, t);
    if (buildingKinds.has(kind)) addPlace(t, kind);
  }
  const workTeam = (t) =>
    t && !t.mapSymbol && !knownSkin(t.sceneRenderer) && (!t.groupType || t.groupType === "Team");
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
  const venue = new Map();
  for (const t of s.teams) {
    let g = t;
    while (g && !places.has(g.id)) g = groups.get(g.parentId);
    if (g) venue.set(t.id, g.id);
  }
  for (const p of s.people) {
    for (const id of new Set(p.teamIds.map((id) => venue.get(id)).filter(Boolean))) places.get(id).members.push(p);
  }
  for (const p of places.values()) {
    const t = p.group;
    // Early Ward files store the district in the workplace description or school name.
    const legacy = [...districts.values()].find(
      (d) => t.description === "A local workplace in " + d.name + "." || t.name === d.name + " School",
    );
    p.district = (groups.has(t.cityDistrict) && t.cityDistrict) || legacy?.id || districtOf(t) || s.id;
    district(p.district).places.push(p);
    p.plan = p.childSkin ? buildingLayout(sceneSubtree(s, t, p.childSkin), { embedRooms: true }) : floorPlan(p, s.relations);
  }
  for (const spot of s.outdoorPlaces || []) {
    const place = { ...spot, use: "park", members: [], plan: { floors: [[]], rooms: [] } };
    places.set(spot.id, place);
    district(spot.district).places.push(place);
  }

  const blocks = [];
  for (const [id, d] of districts)
    if (!d.places.length && groups.get(id)?.sceneRenderer !== "city") districts.delete(id);
  for (const d of districts.values()) {
    const homes = d.places.filter((p) => p.kind === "house");
    const civic = d.places.filter((p) => p.kind !== "house");
    const count = Math.max(1, Math.ceil(homes.length / 10), Math.ceil(civic.length / 2));
    for (let i = 0; i < count; i++) {
      const from = Math.ceil((i * homes.length) / count),
        to = Math.ceil(((i + 1) * homes.length) / count);
      blocks.push({ district: d, homes: homes.slice(from, to), civic: civic.slice(i * 2, i * 2 + 2) });
    }
  }
  const cols = Math.max(1, Math.round(Math.sqrt(blocks.length * 0.72)));
  const rows = Math.max(1, Math.ceil(blocks.length / cols));
  const width = 35,
    depth = 18,
    gap = 4,
    channelWidth = 8;
  const bank = Math.ceil(cols / 2);
  const xs = Array.from({ length: cols }, (_, i) => i * (width + gap) + (i >= bank ? channelWidth : 0));
  const zs = Array.from({ length: rows }, (_, i) => i * (depth + gap));
  blocks.forEach((b, index) => {
    b.x = xs[index % cols];
    b.z = zs[Math.floor(index / cols)];
    b.frontages = [-1, 1].map((side, row) => {
      // Vary where the public building meets the street on each side of the block.
      const civicSlot = (5 + index * 2 + row * 3) % 6;
      const plots = [];
      let edge = b.x - width / 2 + 0.3,
        civicX;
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
  const channelX = xs[bank - 1] + width / 2 + gap / 2 + channelWidth / 2;
  const bounds = [
    -width / 2 - gap,
    Math.max(xs.at(-1) + width / 2 + gap, channelX + channelWidth / 2 + 2),
    -depth / 2 - gap,
    zs.at(-1) + depth / 2 + gap,
  ];
  return {
    id: s.id,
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
