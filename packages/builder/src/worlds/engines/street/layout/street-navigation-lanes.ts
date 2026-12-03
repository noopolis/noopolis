import { sampledPath } from "../../../shared/layout/street-paths-graph.ts";
import { serviceStations } from "../../../shared/layout/street-clearance-path.ts";
import type { StreetEdge, StreetGraph } from "../../../shared/layout/street-paths-graph.ts";
import type { Point3 } from "../../../shared/layout/street-turns.ts";

export type Vec3 = Point3;
export type RoadEdge = StreetEdge;
export type RoadGraph = Pick<StreetGraph, "edges" | "nodeAt">;

interface LaneRun { firstHalf: RoadEdge[]; secondHalf: RoadEdge[]; first: RoadEdge; last: RoadEdge }

const heading = (edge: RoadEdge) => Math.atan2(edge.to[2]! - edge.from[2]!, edge.to[0]! - edge.from[0]!);
const aligned = (a: RoadEdge, b: RoadEdge) => a.section === b.section && Math.cos(heading(a) - heading(b)) > .99999999;

// A decision point lies on the lane between two intersections. Its turns
// come from actual directed graph connections and use the normal street spline.
export function laneCourses(graph: RoadGraph): number[][][] {
  const incoming = new Map<Vec3, RoadEdge[]>(), outgoing = new Map<Vec3, RoadEdge[]>();
  const sections = graph.edges.filter(edge => edge.section);
  function append<K, V>(map: Map<K, V[]>, key: K, edge: V) {
    if (!map.has(key)) map.set(key, []);
    map.get(key)!.push(edge);
  }
  for (const edge of sections) {
    append(incoming, edge.to, edge);
    append(outgoing, edge.from, edge);
  }
  const used = new Set<RoadEdge>(), runs: LaneRun[] = [];
  function collectLane(first: RoadEdge) {
    if (used.has(first)) return;
    const legs: RoadEdge[] = [];
    let edge: RoadEdge | null | undefined = first;
    while (edge && !used.has(edge)) {
      used.add(edge);
      legs.push(edge);
      const current: RoadEdge = edge;
      const next = outgoing.get(current.to)?.filter(other => aligned(current, other)) || [];
      edge = next.length === 1 ? next[0] : null;
    }
    const halfway = legs.reduce((sum, leg) => sum + leg.length, 0) / 2;
    const firstHalf: RoadEdge[] = [], secondHalf: RoadEdge[] = [];
    let distance = 0;
    for (const leg of legs) {
      const remaining = halfway - distance;
      if (remaining < .000001) secondHalf.push(leg);
      else if (remaining >= leg.length - .000001) firstHalf.push(leg);
      else {
        const middle = leg.from.map((v, i) => v + remaining / leg.length * (leg.to[i]! - v)) as Point3;
        firstHalf.push({ ...leg, to: middle, length: remaining });
        secondHalf.push({ ...leg, from: middle, length: leg.length - remaining });
      }
      distance += leg.length;
    }
    runs.push({ firstHalf, secondHalf, first, last: legs.at(-1)! });
  }
  for (const edge of sections) {
    if (incoming.get(edge.from)?.filter(other => aligned(edge, other)).length !== 1) collectLane(edge);
  }
  for (const edge of sections) collectLane(edge);

  const beginnings = new Map<Vec3, LaneRun[]>();
  for (const run of runs) append(beginnings, run.first.from, run);
  const courses: number[][][] = [];
  function addCourse(legs: RoadEdge[]) {
    const path = sampledPath(legs.map(leg => ({ ...leg, mode: "drive" })));
    if (path) courses.push(serviceStations(path, true));
  }
  for (const run of runs) {
    // Include the straight approach to an actual dead end, even in a component
    // with a single unidirectional road and no legal turn at its far end.
    addCourse(run.firstHalf);
    addCourse(run.secondHalf);
    const at = run.last.to, turns: { to: LaneRun; junction: RoadEdge[] }[] = [];
    for (const to of beginnings.get(at) || []) turns.push({ to, junction: [] });
    for (const [node, edge] of graph.nodeAt(at)!.out) {
      if (edge.section || edge.surface !== "junction") continue;
      for (const to of beginnings.get(node.at) || []) turns.push({ to, junction: [edge] });
    }
    for (const { to, junction } of turns) {
      const uturn = Math.cos(heading(run.last) - heading(to.first)) < -.999999;
      if (uturn && !junction.length && turns.length > 1) continue;
      addCourse([...run.secondHalf, ...junction, ...to.firstHalf]);
    }
  }
  return courses;
}
