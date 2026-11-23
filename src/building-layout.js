import { sceneKind, isDelegation } from "./scene-kind.js";

export function buildingLayout(s) {
  const summit = sceneKind(s) === "summit";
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
  const paths = new Map();
  const depths = new Map(),
    ordered = [];
  function visit(group, level, parents = []) {
    if (depths.has(group.id)) return;
    paths.set(group.id, parents);
    ordered.push(group);
    depths.set(group.id, level);
    members.set(group.id, []);
    for (const child of children.get(group.id) || [])
      visit(child, level + 1, group === root ? [] : [...parents, group.name]);
  }
  visit(root, 0);
  for (const group of s.teams) if (!depths.has(group.id)) visit(group, 1);
  for (const person of s.people) {
    // The most specific membership gets the desk. Equal-depth memberships keep the author's ordering.
    const id = person.teamIds.reduce(
      (best, id) => ((depths.get(id) ?? -1) > (depths.get(best) ?? -1) ? id : best),
      root.id,
    );
    members.get(id).push(person);
  }
  const floors = [[]],
    rooms = [];
  const capacity = summit ? 8 : 6;
  for (const group of ordered) {
    const people = members.get(group.id);
    if (!people.length && children.has(group.id) && !(summit && depths.get(group.id) === 1)) continue;
    const parts = Math.max(1, Math.ceil(people.length / 8));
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
        color: group.color,
        parents: paths.get(group.id),
        delegation: summit && isDelegation(group),
        title: group.name + (office ? " · " + office : ""),
        office,
        floor: floors.length - 1,
        people: people.slice(part * 8, (part + 1) * 8),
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
  return { summit, floors, rooms, columns, rw, rd, hall, width, depth, story, root };
}
