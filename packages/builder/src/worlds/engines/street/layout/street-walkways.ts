import type { PathEdge, Point3, RoadSection, StreetNetwork } from "./street-path-types.ts";

export interface WalkBuilding {
  entrance?: Point3;
  name?: string;
}

// A curb, door or bus stop may pin a long sidewalk without creating a new
// street. Corners, crossings and intersections with other paths divide it.
const surfaces = new Map(Object.entries({
  sidewalk: "Sidewalk", footpath: "Footpath", alley: "Alley", pavement: "Sidewalk", crossing: "Crossing",
  "bike-bridge": "Cycle bridge", "access-bridge": "Access bridge", "tram-street": "Tram bridge",
  bridge: "Footbridge", "park-path": "Park path", entrance: "Entrance", doorway: "Doorway",
  pier: "Pier", courtyard: "Courtyard", "regional-road": "Footway",
}));
const pointKey = (p: Point3) => [p[0], p[2]].map(n => Math.round(n * 1000).toString(36)).join(".");
const distance = (a: Point3, b: Point3) => Math.hypot(a[0] - b[0], a[2] - b[2]);
const entrance = (edge: PathEdge) => edge.surface === "entrance" || edge.surface === "doorway";

export function walkwayHalfWidth(surface: string): number {
  if (surface === "crossing") return 0.7;
  if (surface === "sidewalk" || surface === "pavement" || surface === "courtyard" || surface === "regional-road") return 0.46;
  if (surface === "park-path" || surface === "footpath" || surface === "alley") return 0.42;
  if (surface === "bridge" || surface === "pier") return 0.36;
  return 0.34;
}

function sameLine(before: Point3, at: Point3, after: Point3) {
  return Math.abs(distance(before, at) + distance(at, after) - distance(before, after)) < .00001;
}

function nearestRoad(at: Point3, roads: RoadSection[]) {
  let nearest: { road: RoadSection; side: string } | undefined, least = Infinity;
  for (const road of roads) {
    for (let i = 1; i < road.points.length; i++) {
      const from = road.points[i - 1]!, to = road.points[i]!;
      const dx = to[0] - from[0], dz = to[2] - from[2];
      const t = Math.max(0, Math.min(1, ((at[0] - from[0]) * dx + (at[2] - from[2]) * dz) / (dx * dx + dz * dz)));
      const ox = at[0] - from[0] - t * dx, oz = at[2] - from[2] - t * dz;
      const square = ox * ox + oz * oz;
      if (square >= least) continue;
      least = square;
      const side = Math.abs(dx) >= Math.abs(dz) ? (oz < 0 ? "north" : "south") : (ox < 0 ? "west" : "east");
      nearest = { road, side };
    }
  }
  return nearest;
}

export function prepareWalkways(network: StreetNetwork, buildings: Iterable<WalkBuilding> = []): void {
  if (network.walkways?.length) return;
  const graph = network.walk, sections: RoadSection[] = [];
  const doors = new Map<string, string | undefined>();
  for (const b of buildings) if (b.entrance) doors.set(pointKey(b.entrance), b.name);
  const marked = new Set<PathEdge | undefined>();
  function extend(edge: PathEdge, start: Point3, points: Point3[], members: (PathEdge | undefined)[]) {
    let previous = start, at = edge.to === start ? edge.from : edge.to;
    while (true) {
      points.push(at);
      const choices = [...graph.nodeAt(at)!.out.values()].filter(other => !other.transfer && surfaces.has(other.surface) && other.to !== previous);
      const continuations = choices.filter(other => other.surface === edge.surface);
      if (continuations.length !== 1 || choices.some(other => other.surface !== edge.surface && !entrance(other))) break;
      const next = continuations[0]!;
      if (marked.has(next) || (edge.surface !== "park-path" && !sameLine(previous, at, next.to))) break;
      const back = graph.nodeAt(next.to)!.out.get(graph.nodeAt(at)!);
      members.push(next, back);
      marked.add(next);
      marked.add(back);
      previous = at;
      at = next.to;
    }
  }
  for (const edge of graph.edges) {
    if (marked.has(edge) || edge.transfer || !surfaces.has(edge.surface)) continue;
    const back = graph.nodeAt(edge.to)!.out.get(graph.nodeAt(edge.from)!);
    const members: (PathEdge | undefined)[] = [edge, back], before: Point3[] = [], after: Point3[] = [];
    marked.add(edge);
    marked.add(back);
    extend(edge, edge.from, after, members);
    extend(edge, edge.to, before, members);
    const points = [...before.reverse(), ...after];
    if (pointKey(points[0]!) > pointKey(points.at(-1)!)) points.reverse();
    const surface = edge.surface;
    // Two curved paths can enclose a pond and meet at the same two gates.
    // A turning point distinguishes them without depending on straight curb pins.
    const corner = points.find((at, i) => i > 0 && i < points.length - 1 &&
      !sameLine(points[i - 1]!, at, points[i + 1]!));
    const id = "walk/" + surface + "/" + pointKey(points[0]!) + "/" + pointKey(points.at(-1)!) +
      (corner ? "/" + pointKey(corner) : "");
    for (const member of members) if (member) member.section = id;
    const middle = points[Math.floor((points.length - 1) / 2)]!;
    const next = points[Math.ceil((points.length - 1) / 2)]!;
    const near = nearestRoad(middle.map((v, i) => (v + next[i]!) / 2) as Point3, network.roads || []);
    const door = entrance(edge) && (doors.get(pointKey(points[0]!)) || doors.get(pointKey(points.at(-1)!)));
    const label = door ? door + " · entrance" : near ? near.road.label + " · " +
      (surface === "sidewalk" ? near.side + " sidewalk" : surfaces.get(surface)!.toLowerCase()) : surfaces.get(surface)!;
    const paving = surface === "crossing" && network.roadHeight ?
      points.map(([x, , z]): Point3 => [x, network.roadHeight!(x, z) + .013, z]) : points;
    sections.push({
      id, label, points: paving, surface, kind: "walkway", halfWidth: walkwayHalfWidth(surface)
    });
  }
  const labels = new Map<string, RoadSection[]>();
  for (const section of sections) {
    if (!labels.has(section.label)) labels.set(section.label, []);
    labels.get(section.label)!.push(section);
  }
  for (const matches of labels.values()) {
    if (matches.length < 2) continue;
    matches.sort((a, b) => a.id < b.id ? -1 : 1);
    for (const [i, section] of matches.entries()) section.label += " " + (i + 1);
  }
  network.walkways = sections;
}
