import { sceneKind, isDelegation, knownSkin } from "./scene-kind.js";
import { buildingUse } from "./city-architecture.js";
import { isBuildingSkin } from "./renderers/index.js";
import { sceneArchitecture } from "./architecture-kits.js";

export function buildingLayout(s, { embedRooms = false } = {}) {
  const kind = sceneKind(s), summit = kind === "summit", mind = kind === "mind";
  const groups = new Map(s.teams.map((t) => [t.id, t])),
    root = groups.get(s.rootGroupId) || s;
  const children = new Map(),
    members = new Map();
  for (const group of s.teams) {
    if (group === root) continue;
    const parent = groups.has(group.parentId) ? group.parentId : root.id;
    if (!children.has(parent)) children.set(parent, []);
    children.get(parent).push(group);
  }
  const paths = new Map(),
    ancestors = new Map(),
    containers = new Map();
  const depths = new Map(),
    ordered = [],
    uses = new Map();
  const isPortal = group => group !== root && knownSkin(group.sceneRenderer) &&
    !(embedRooms && isBuildingSkin(group.sceneRenderer));
  function visit(group, level, parents = [], ids = [], container = null, parentUse) {
    if (depths.has(group.id)) return;
    paths.set(group.id, parents);
    ancestors.set(group.id, ids);
    if (container) containers.set(group.id, container);
    else ordered.push(group);
    depths.set(group.id, level);
    uses.set(group.id, buildingUse(group, parentUse));
    members.set(group.id, []);
    const childContainer = container || (isPortal(group) ? group.id : null);
    for (const child of children.get(group.id) || [])
      visit(
        child,
        level + 1,
        group === root ? [] : [...parents, group.name],
        group === root ? [] : [...ids, group.id],
        childContainer,
        uses.get(group.id),
      );
  }
  visit(root, 0);
  for (const group of s.teams) if (!depths.has(group.id)) visit(group, 1);
  for (const person of s.people) {
    // The most specific membership gets the desk. Equal-depth memberships keep the author's ordering.
    const id = person.teamIds.reduce(
      (best, id) => ((depths.get(id) ?? -1) > (depths.get(best) ?? -1) ? id : best),
      root.id,
    );
    members.get(containers.get(id) || id).push(person);
  }
  const floors = [[]],
    rooms = [];
  const declaredDelegations = ordered.some(isDelegation);
  const capacity = summit ? 8 : 6;
  for (const group of ordered) {
    const people = members.get(group.id);
    const portal = isPortal(group);
    if (!portal && !people.length && children.has(group.id) && (!summit || group === root)) continue;
    const parts = portal ? 1 : Math.max(1, Math.ceil(people.length / 8));
    let floor = floors.at(-1);
    if (floor.length && parts <= capacity && floor.length + parts > capacity) {
      floor = [];
      floors.push(floor);
    }
    for (let part = 0; part < parts; part++) {
      if (floor.length === capacity) {
        floor = [];
        floors.push(floor);
      }
      const office = parts > 1 ? (summit && isDelegation(group) ? "Room " : "Office ") + (part + 1) : "";
      const room = {
        groupId: group.id,
        key: group.id + "/" + (part + 1),
        name: group.name,
        use: uses.get(group.id),
        cityArchitecture: sceneArchitecture(s, group, groups),
        color: group.color,
        parents: paths.get(group.id),
        depth: depths.get(group.id),
        path: [...ancestors.get(group.id), group.id],
        delegation:
          summit &&
          (isDelegation(group) ||
            (!declaredDelegations && depths.get(group.id) === 1 && group.summitRole !== "press")),
        chamber: mind && !portal && !people.length,
        shortLabel: group.shortLabel,
        title: group.name + (office ? " · " + office : ""),
        office,
        floor: floors.length - 1,
        people: portal ? [] : people.slice(part * 8, (part + 1) * 8),
      };
      floor.push(room);
      rooms.push(room);
    }
  }
  const columns = Math.max(1, Math.ceil(Math.max(...floors.map((f) => f.length)) / 2));
  const rw = summit ? 6.45 : 8.05,
    rd = summit ? 5.25 : 6.45,
    hall = summit ? 6.3 : 2.6;
  const width = columns * rw,
    depth = rd * 2 + hall,
    story = 3.35;
  for (const floor of floors)
    floor.forEach((room, i) => {
      room.x = ((i % columns) + 0.5) * rw - width / 2;
      room.side = i < columns ? -1 : 1;
      room.z = (room.side * (hall + rd)) / 2;
    });
  if (mind) return mindLayout({ summit, mind, rooms, story, root });
  return { summit, mind, floors, rooms, columns, rw, rd, hall, width, depth, story, root };
}

// A mind keeps one floor: archetype compartments across the back with the council
// between them, and the lead's compartment (the persona) alone at the front, behind the face.
function mindLayout({ rooms, root, ...rest }) {
  const lead = (r) => r.groupId === root.leadId || r.people.some((p) => p.id === root.leadId);
  const face = rooms.find(lead) || rooms.at(-1);
  const back = rooms.filter((r) => r !== face);
  const council = back.findIndex((r) => r.chamber);
  if (council >= 0) back.splice(Math.floor((back.length - 1) / 2), 0, ...back.splice(council, 1));
  const rw = 5.8, rd = 5.4, hall = 2.6, columns = Math.max(1, back.length);
  const width = columns * rw, depth = rd * 2 + hall;
  back.forEach((room, i) => Object.assign(room, { x: (i + 0.5) * rw - width / 2, side: -1, z: -(hall + rd) / 2 }));
  Object.assign(face, { x: 0, side: 1, z: (hall + rd) / 2, face: true });
  const floor = [...back, face];
  for (const room of floor) room.floor = 0;
  return { ...rest, root, floors: [floor], rooms: floor, columns, rw, rd, hall, width, depth };
}
