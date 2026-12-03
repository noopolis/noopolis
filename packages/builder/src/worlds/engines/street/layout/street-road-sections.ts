import type { PathEdge, PathGraph, PathNode, Point3, RoadSection, Transform } from "./street-path-types.ts";

const length = (a: Point3, b: Point3) => Math.hypot(...b.map((v, i) => v - a[i]!));

interface GridSection {
  points: Point3[];
  edges: PathEdge[];
  axis: 0 | 2;
  offset: number;
  vertical: boolean;
  halfWidth: number;
  reserved?: boolean;
}

export interface ReservedSection {
  prefix: string;
  label: string;
}

// A street section runs between two junctions. Door, stop, parking and bridge
// elevation pins do not divide a block into new roads.
// A reserved section, such as a terminal driveway, keeps its own numbering so the
// city's street and avenue names stay the same whether or not it is installed.
export function gridRoadSections(
  center: PathGraph,
  widthAt: (points: Point3[], vertical: boolean) => number,
  bridgeAt: (points: Point3[], vertical: boolean) => string | false,
  reservedAt: (points: Point3[]) => ReservedSection | null | false | undefined = () => null,
): RoadSection[] {
  const atJunction = (node: PathNode) => {
    if (node.out.size !== 2) return true;
    const [a, b] = [...node.out.keys()].map(n => n.at) as [Point3, Point3];
    return Math.abs((a[0] - node.at[0]) * (b[2] - node.at[2]) -
      (a[2] - node.at[2]) * (b[0] - node.at[0])) > .0001;
  };
  const seen = new Set<PathEdge | undefined>(), sections: GridSection[] = [];
  for (const node of center.nodes.values()) {
    if (!atJunction(node)) continue;
    for (const [next, first] of node.out) {
      if (seen.has(first)) continue;
      const points: Point3[] = [node.at], edges: PathEdge[] = [];
      let previous = node, current = next;
      while (true) {
        const forward = previous.out.get(current), backward = current.out.get(previous);
        seen.add(forward);
        seen.add(backward);
        edges.push(forward!, backward!);
        points.push(current.at);
        if (atJunction(current)) break;
        const following = [...current.out.keys()].find(neighbor => neighbor !== previous)!;
        previous = current;
        current = following;
      }
      const vertical = Math.abs(points[0]![0] - points.at(-1)![0]) < .00001;
      const axis = vertical ? 2 : 0, across = vertical ? 0 : 2;
      if (points[0]![axis] > points.at(-1)![axis]) points.reverse();
      sections.push({ points, edges, axis, offset: points[0]![across], vertical, halfWidth: widthAt(points, vertical) });
    }
  }
  const roads: RoadSection[] = [], reserved = new Map<string, number>();
  for (const section of sections) {
    const kind = reservedAt(section.points);
    if (!kind) continue;
    const number = (reserved.get(kind.prefix) || 0) + 1;
    reserved.set(kind.prefix, number);
    const id = kind.prefix + "/" + number;
    for (const edge of section.edges) edge.section = id;
    roads.push({ id, label: kind.label + " · " + number, kind: "road", points: section.points, halfWidth: section.halfWidth });
    section.reserved = true;
  }
  for (const vertical of [false, true]) {
    const grid = sections.filter(section => !section.reserved && section.vertical === vertical).sort((a, b) =>
      a.offset - b.offset || a.points[0]![a.axis] - b.points[0]![b.axis]);
    let previousOffset: number | undefined, line = 0, block = 0;
    for (const section of grid) {
      if (previousOffset !== section.offset) {
        previousOffset = section.offset;
        line++;
        block = 0;
      }
      block++;
      const kind = vertical ? "Avenue" : "Street", bridge = bridgeAt(section.points, vertical);
      const id = kind.toLowerCase() + "/" + line + "/" + block;
      for (const edge of section.edges) edge.section = id;
      const label = (bridge ? bridge + " · " : "") + kind + " " + line + " · block " + block;
      roads.push({ id, label, kind: "road", points: section.points, halfWidth: section.halfWidth });
    }
  }
  return roads;
}

export function scopedSection(id: string, scope: string): string {
  return id.startsWith("walk/") ? "walk/" + scope + "/" + id.slice(5) : scope + "/" + id;
}

export function placeRoad(section: RoadSection, scope: string, transform: Transform, name?: string): RoadSection {
  const points = section.points.map(transform), p = section.points[0]!, end = section.points.at(-1)!;
  const dx = end[0] - p[0], dz = end[2] - p[2], span = Math.hypot(dx, dz);
  const side: [number, number] = span ? [-dz / span, dx / span] : [1, 0];
  const margin = transform([p[0] + side[0] * section.halfWidth, p[1], p[2] + side[1] * section.halfWidth]);
  return {
    ...section, id: scopedSection(section.id, scope), label: (name || scope) + " · " + section.label,
    points, halfWidth: length(points[0]!, margin)
  };
}
