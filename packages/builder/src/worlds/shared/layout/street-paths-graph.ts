// @ts-nocheck
import { roundRoadTurns, sampleTurn } from "./street-turns.ts";

// Nodes meet in the ground plane. Each point keeps the height of its sidewalk or road.
const keyOf = ([x, , z]) => Math.round(x * 10000) + "/" + Math.round(z * 10000);
const distance = (a, b) => Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);

export class StreetGraph {
  constructor(directed = false) {
    this.nodes = new Map();
    this.edges = [];
    this.directed = directed;
  }
  nodeAt(point) {
    return this.nodes.get(keyOf(point));
  }
  node(point) {
    const key = keyOf(point);
    if (!this.nodes.has(key)) this.nodes.set(key, { at: point, out: new Map() });
    return this.nodes.get(key);
  }
  link(a, b, surface, section) {
    const start = this.node(a),
      end = this.node(b);
    if (start === end || start.out.has(end)) return;
    const edge = { from: start.at, to: end.at, surface, length: distance(start.at, end.at), ...(section && { section }) };
    start.out.set(end, edge);
    if (!this.directed) end.out.set(start, { ...edge, from: end.at, to: start.at });
    this.edges.push(edge);
  }
  paths(startPoint) {
    const start = this.nodeAt(startPoint);
    const costs = new Map(),
      via = new Map(),
      queue = [];
    if (start) {
      costs.set(start, 0);
      queue.push(start);
    }
    // These small city graphs are searched only while compiling a new trip.
    while (queue.length) {
      let best = 0;
      for (let i = 1; i < queue.length; i++) if (costs.get(queue[i]) < costs.get(queue[best])) best = i;
      const [node] = queue.splice(best, 1);
      for (const [to, edge] of node.out) {
        const cost = costs.get(node) + edge.length;
        if (cost >= (costs.get(to) ?? Infinity)) continue;
        if (!costs.has(to)) queue.push(to);
        costs.set(to, cost);
        via.set(to, { node, edge });
      }
    }
    return {
      distance: (end) => costs.get(this.nodeAt(end)) ?? Infinity,
      to: (end) => {
        let node = this.nodeAt(end);
        if (!costs.has(node)) return null;
        const legs = [];
        while (node !== start) {
          const step = via.get(node);
          legs.push(step.edge);
          node = step.node;
        }
        return legs.reverse();
      },
    };
  }
}

// Split every crossing of a horizontal and a vertical line, plus doors and stops, into vertices.
export function axisNetwork(lines, pins, height, directed = false) {
  const graph = new StreetGraph(directed);
  for (const l of lines) l.breaks = new Set([l.lo, l.hi]);
  const h = lines.filter((l) => !l.vertical),
    v = lines.filter((l) => l.vertical);
  for (const row of h)
    for (const col of v)
      if (row.c >= col.lo && row.c <= col.hi && col.c >= row.lo && col.c <= row.hi) {
        row.breaks.add(col.c);
        col.breaks.add(row.c);
      }
  // Collinear segments can share a curb or run across two adjoining blocks.
  const ends = [
    ...pins,
    ...lines.flatMap((l) =>
      l.vertical
        ? [
            [l.c, l.lo],
            [l.c, l.hi],
          ]
        : [
            [l.lo, l.c],
            [l.hi, l.c],
          ],
    ),
  ];
  for (const l of lines) {
    for (const p of ends) {
      const c = p[l.vertical ? 0 : 1],
        along = p[l.vertical ? 1 : 0];
      if (Math.abs(c - l.c) < 0.00001 && along >= l.lo && along <= l.hi) l.breaks.add(along);
    }
    const points = [...l.breaks]
      .sort((a, b) => a - b)
      .map((n) => {
        const [x, z] = l.vertical ? [l.c, n] : [n, l.c];
        return [x, height(x, z, l.surface), z];
      });
    for (let i = 1; i < points.length; i++) graph.link(points[i - 1], points[i], l.surface);
  }
  return graph;
}

export function addLine(lines, x, z, xx, zz, surface) {
  const vertical = Math.abs(x - xx) < 0.00001;
  if (!vertical && Math.abs(z - zz) > 0.00001) throw Error("Street segments must follow one axis.");
  const a = vertical ? z : x,
    b = vertical ? zz : xx;
  if (Math.abs(a - b) < 0.00001) return;
  lines.push({ vertical, c: vertical ? x : z, lo: Math.min(a, b), hi: Math.max(a, b), surface });
}

export const shifted = (point, dx, dz, offset) => [point[0] - dz * offset, point[1], point[2] + dx * offset];

// Parallel directed lanes meet only at intersections. Turns stay within the junction.
export function trafficLanes(centers, offset) {
  const lane = new StreetGraph(true);
  const heading = (a, b) => [Math.sign(b[0] - a[0]), Math.sign(b[2] - a[2])];
  for (const node of centers.nodes.values()) {
    const neighbors = [...node.out.keys()];
    for (const next of neighbors) {
      const [dx, dz] = heading(node.at, next.at);
      const depart = shifted(node.at, dx, dz, offset);
      lane.link(depart, shifted(next.at, dx, dz, offset), "lane", node.out.get(next).section);
      for (const prev of neighbors) {
        if (prev === next && neighbors.length > 1) continue;
        const [ix, iz] = heading(prev.at, node.at);
        lane.link(shifted(node.at, ix, iz, offset), depart, "junction");
      }
    }
  }
  return lane;
}

export function sampledPath(source) {
  if (!source.length) return null;
  const legs = roundRoadTurns(source);
  let length = 0;
  const ends = legs.map((leg) => (length += leg.length));
  function pose(leg, offset) {
    const { from, to, mode, surface, rideId } = leg;
    const amount = Math.max(0, Math.min(leg.length, offset));
    const location = leg.curve ? sampleTurn(leg, amount) : {
      at: amount === leg.length ? [...to] : from.map((v, i) => v + (to[i] - v) * (amount / leg.length)),
      heading: Math.atan2(to[2] - from[2], to[0] - from[0]),
    };
    return { ...location, mode, surface, ...(rideId && { rideId }) };
  }
  function atDistance(metres) {
    const step = Math.max(0, Math.min(length, metres));
    let lo = 0, hi = legs.length - 1;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (ends[mid] < step) lo = mid + 1;
      else hi = mid;
    }
    return pose(legs[lo], step - (ends[lo - 1] || 0));
  }
  const isPrivateVehicle = leg => leg.mode === "drive" || leg.mode === "cart";
  const first = legs.findIndex(isPrivateVehicle);
  const last = legs.findLastIndex(isPrivateVehicle);
  const driveRange = first < 0 ? null : {
    start: ends[first - 1] || 0, end: ends[last],
    entry: pose(legs[first], 0), exit: pose(legs[last], legs[last].length),
  };
  return { legs, length, driveRange, atDistance, at: progress => atDistance(progress * length) };
}
