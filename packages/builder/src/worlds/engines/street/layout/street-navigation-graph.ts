import { laneCourses } from "./street-navigation-lanes.ts";
import type { RoadGraph } from "./street-navigation-lanes.ts";

export type Pose = number[];
/** Progress marks: [time 0..1, node id]. */
export type Via = [number, number][];
/** Ordered rows of [progress, ...pose]. */
export type CourseRows = number[][];
export type WalkwayProfile = { lanes?: number; width?: number };
export type NavigationLink = [number, number, string?, WalkwayProfile?];

export interface NavigationBinding {
  rows: CourseRows;
  range: [number, number];
  bind: (via: Via) => void;
}

export interface NavigationGraph { nodes: Pose[]; links: NavigationLink[] }

interface Axis { dx: number; dz: number }
interface LanePart { start: number; end: number; section: string; height: number; grade: number }
interface PhysicalLine extends Axis { offset: number; parts: LanePart[] }
interface Span { left: number; right: number; section: string }
interface LaneMarks {
  section: string;
  marks: Map<number, number>;
  spans: [number, number][];
  order?: [number, number][];
  index?: Map<number, number>;
}
interface RoutePart { from: number; to: number; start: number; end: number; lane?: LaneMarks }

const tolerance = .00005;
const round = (n: number) => Math.round(n * 1e4) / 1e4;
const along = (point: Pose, lane: Axis) => point[0]! * lane.dx + point[2]! * lane.dz;
const across = (point: Pose, lane: Axis) => -point[0]! * lane.dz + point[2]! * lane.dx;
const fullTurn = 2 * Math.PI;
const bearingKey = (angle: number) => Math.round((angle + fullTurn) % fullTurn * 1000) % Math.round(fullTurn * 1000);

function physicalLanes(road: RoadGraph) {
  const directions = new Map<number, PhysicalLine[]>();
  for (const edge of road.edges) {
    if (!edge.section) continue;
    const dx = edge.to[0]! - edge.from[0]!;
    const dz = edge.to[2]! - edge.from[2]!;
    const length = Math.hypot(dx, dz);
    if (length < tolerance) continue;

    const key = bearingKey(Math.atan2(dz, dx));
    if (!directions.has(key)) directions.set(key, []);
    const parallels = directions.get(key)!;
    const axis = { dx: dx / length, dz: dz / length };
    const offset = across(edge.from, axis);
    let line: PhysicalLine | undefined = parallels.find(candidate => Math.abs(candidate.offset - offset) < .0001);
    if (!line) {
      line = { ...axis, offset, parts: [] };
      parallels.push(line);
    }
    line.parts.push({
      start: along(edge.from, line), end: along(edge.to, line), section: edge.section,
      height: edge.from[1]!, grade: (edge.to[1]! - edge.from[1]!) / length,
    });
  }
  for (const parallels of directions.values()) {
    for (const line of parallels) line.parts.sort((a, b) => a.start - b.start || a.end - b.end);
  }
  return (from: Pose, to: Pose): PhysicalLine | undefined => {
    if (Math.cos(from[3]! - to[3]!) < .99999999) return;
    const parallels = directions.get(bearingKey(from[3]!));
    const line = parallels?.find(lane => Math.abs(across(from, lane) - lane.offset) < .0002 &&
      Math.abs(across(to, lane) - lane.offset) < .0002);
    if (line && along(to, line) - along(from, line) > tolerance) return line;
  };
}

// One straight trip segment can cross several blocks. Intersect it with each
// section on the same lane and elevation, then remove the intermediate door pins.
function coveredSections(line: PhysicalLine, from: Pose, to: Pose, start: number, end: number): Span[] {
  const spans: Span[] = [];
  for (const part of line.parts) {
    if (part.start >= end - tolerance) break;
    if (part.end <= start + tolerance) continue;
    const left = Math.max(start, part.start);
    const right = Math.min(end, part.end);
    if (right <= left + tolerance) continue;
    const middle = (left + right) / 2;
    const roadHeight = part.height + (middle - part.start) * part.grade;
    const courseHeight = from[1]! + (to[1]! - from[1]!) * (middle - start) / (end - start);
    if (Math.abs(roadHeight - courseHeight) > .025) continue;
    const last = spans.at(-1);
    if (last?.section === part.section && left <= last.right + tolerance) last.right = Math.max(last.right, right);
    else spans.push({ left, right, section: part.section });
  }
  return spans;
}

// Link successive points only across a span that at least one road course covers.
function connectLaneMarks(lane: LaneMarks, link: (from: number, to: number, section?: string) => void) {
  const order = [...lane.marks].sort((a, b) => a[1] - b[1] || a[0] - b[0]);
  lane.order = order;
  lane.index = new Map(order.map(([id], i) => [id, i]));
  lane.spans.sort((a, b) => a[0] - b[0]);
  let reach = -Infinity, nextSpan = 0;
  for (let i = 1; i < order.length; i++) {
    const [previous, start] = order[i - 1]!;
    const [next, end] = order[i]!;
    while (nextSpan < lane.spans.length && lane.spans[nextSpan]![0] <= start + tolerance) {
      reach = Math.max(reach, lane.spans[nextSpan]![1]);
      nextSpan++;
    }
    if (end <= reach + tolerance) link(previous, next, lane.section);
  }
}

function routeMarks(parts: RoutePart[]): Via {
  const via: Via = [];
  function mark(progress: number, id: number) {
    const time = Math.round(progress * 1e7) / 1e7;
    const last = via.at(-1);
    if (!last || (id !== last[1] && time > last[0])) via.push([time, id]);
  }
  for (const { from, to, lane, start, end } of parts) {
    mark(start, from);
    if (lane) {
      const left = lane.marks.get(from)!, right = lane.marks.get(to)!;
      for (let j = lane.index!.get(from)! + 1; j < lane.index!.get(to)!; j++) {
        const [id, position] = lane.order![j]!;
        mark(start + (end - start) * (position - left) / (right - left), id);
      }
    }
    mark(end, to);
  }
  return via;
}

// Curved junction samples stay shared poses. Overlapping straight courses split
// at each other's stops and turns, preserving the original trip's progress.
export function navigationGraph(network: { road: RoadGraph }, bindings: NavigationBinding[], includeDetours = true): NavigationGraph {
  const nodes: Pose[] = [], nodeByPose = new Map<string, number>(), links = new Map<string, NavigationLink>(), lanes = new Map<string, LaneMarks>();
  const laneBetween = physicalLanes(network.road);

  function node(pose: Pose): number {
    const fixed = pose.map(round);
    if (Math.abs(Math.abs(fixed[3]!) - Math.PI) < .00002) fixed[3] = round(Math.PI);
    const key = fixed.map(n => Math.round(n * 10000)).join("/");
    if (!nodeByPose.has(key)) {
      nodeByPose.set(key, nodes.length);
      nodes.push(fixed);
    }
    return nodeByPose.get(key)!;
  }
  function link(from: number, to: number, section?: string) {
    if (from === to) return;
    const key = from + "/" + to;
    if (!links.has(key) || section) links.set(key, section ? [from, to, section] : [from, to]);
  }
  function addSpan(firstPose: Pose, lastPose: Pose, start: number, end: number, parts?: RoutePart[], section?: string, line?: PhysicalLine) {
    const from = node(firstPose), to = node(lastPose);
    if (from === to) return;
    if (!section) {
      link(from, to);
      parts?.push({ from, to, start, end });
      return;
    }
    const key = section + "|" + bearingKey(firstPose[3]!) + "|" + Math.round(line!.offset * 1000);
    if (!lanes.has(key)) lanes.set(key, { section, marks: new Map(), spans: [] });
    const lane = lanes.get(key)!;
    const left = along(nodes[from]!, line!), right = along(nodes[to]!, line!);
    lane.marks.set(from, left);
    lane.marks.set(to, right);
    lane.spans.push([left, right]);
    parts?.push({ from, to, start, end, lane });
  }
  function trace(from: Pose, to: Pose, begin: number, end: number, parts?: RoutePart[]) {
    const line = laneBetween(from, to);
    if (!line) {
      addSpan(from, to, begin, end, parts);
      return;
    }
    const left = along(from, line), right = along(to, line);
    const fraction = (distance: number) => (distance - left) / (right - left);
    const progress = (distance: number) => begin + (end - begin) * fraction(distance);
    function at(distance: number): Pose {
      if (distance <= left + tolerance) return from;
      if (distance >= right - tolerance) return to;
      return from.map((v, i) => v + (to[i]! - v) * fraction(distance));
    }
    let cursor = left;
    for (const span of coveredSections(line, from, to, left, right)) {
      if (span.left > cursor + tolerance) addSpan(at(cursor), at(span.left), progress(cursor), progress(span.left), parts);
      if (span.right > cursor + tolerance) {
        const start = Math.max(span.left, cursor);
        addSpan(at(start), at(span.right), progress(start), progress(span.right), parts, span.section, line);
        cursor = span.right;
      }
    }
    if (right > cursor + tolerance) addSpan(at(cursor), to, progress(cursor), end, parts);
  }
  function addCourse(rows: CourseRows, range: [number, number], parts?: RoutePart[]) {
    for (let i = 1; i < rows.length; i++) {
      const from = rows[i - 1]!, to = rows[i]!;
      if (from[0]! < range[0] - 1e-8 || to[0]! > range[1] + 1e-8) continue;
      trace(from.slice(1), to.slice(1), from[0]!, to[0]!, parts);
    }
  }
  if (includeDetours) for (const course of laneCourses(network.road)) addCourse(course, [0, 1]);
  const routes = bindings.map(({ rows, range }) => {
    const parts: RoutePart[] = [];
    addCourse(rows, range, parts);
    return parts;
  });
  for (const lane of lanes.values()) connectLaneMarks(lane, link);
  for (const [index, parts] of routes.entries()) {
    const via = routeMarks(parts);
    const connected = via.every(([, id], i) => !i || links.has(via[i - 1]![1] + "/" + id));
    if (via.length > 1 && connected) bindings[index]!.bind(via);
  }
  return { nodes, links: [...links.values()] };
}
