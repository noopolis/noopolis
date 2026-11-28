import { steppedBridge } from "./street-footbridge.js";
import { pedestrianDiameter } from "./indoor-walk.js";

const round = (n, scale) => Math.round(n * scale) / scale;
const pointKey = p => p.slice(0, 3).map(n => Math.round(n * 1e5)).join("/");
const between = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// Interior floors can share X/Z while differing in height. Only known foot
// gates may join the street: a coincident vehicle node belongs to another lane.
export function pedestrianGraph(navigation, streetScale) {
  const { nodes, links } = navigation;
  const points = new Map(), connected = new Map(links.map(edge => [edge[0] + "/" + edge[1], edge]));
  const single = new Set(navigation.single_file || []);
  for (const [a, b, section] of links) if (section?.startsWith("walk/")) {
    if (section.includes("walk/bridge/") && steppedBridge(nodes[a], nodes[b])) single.add(section);
    points.set(pointKey(nodes[a]), a);
    points.set(pointKey(nodes[b]), b);
  }
  const clearances = {};
  function index(at, scale) {
    const key = pointKey(at);
    if (!points.has(key)) {
      points.set(key, nodes.length);
      nodes.push([...at.slice(0, 3).map(n => round(n, 1e5)), 0]);
    }
    const id = points.get(key);
    if (scale > 0 && scale < streetScale) clearances[id] = round(pedestrianDiameter * scale, 1e5);
    return id;
  }
  function join(a, b, leg) {
    if (a === b) return;
    const section = leg.single || leg.section;
    for (const [from, to] of [[a, b], [b, a]]) {
      const pair = from + "/" + to;
      let edge = connected.get(pair);
      if (!edge) {
        edge = section ? [from, to, section] : [from, to];
        connected.set(pair, edge);
        links.push(edge);
      } else if (!edge[2] && leg.single) edge[2] = leg.single;
      if (leg.single && edge[2] === leg.single) single.add(leg.single);
    }
  }
  function gates(legs, from, to) {
    if (!legs.length || from >= to) return [];
    const length = legs.reduce((sum, leg) => sum + leg.length, 0);
    let previous = index(legs[0].from, legs[0].fromScale), distance = 0;
    const via = [[round(from, 1e8), previous]];
    for (const leg of legs) {
      distance += leg.length;
      const next = index(leg.to, leg.toScale);
      const progress = round(from + distance / length * (to - from), 1e8);
      if (next === previous || progress <= via.at(-1)[0]) continue;
      join(previous, next, leg);
      via.push([progress, next]);
      previous = next;
    }
    return via;
  }
  return {
    gates,
    index,
    remember(via) { for (const [, id] of via || []) points.set(pointKey(nodes[id]), id); },
    matches(id, at) { return between(nodes[id], at) < .001; },
    finish() {
      if (single.size) navigation.single_file = [...single].sort();
      if (Object.keys(clearances).length) navigation.foot_clearance = clearances;
    },
  };
}

export function indoorEdges(from, to) {
  const anchor = from || to;
  if (anchor?.parkPath) return from
    ? [...anchor.parkPath].reverse().map(leg => ({ ...leg, from: leg.to, to: leg.from }))
    : anchor.parkPath;
  if (!anchor?.indoor) return [];
  const building = anchor.inside.id;
  return anchor.indoor(from, to).legs.map(({ a, b, span }) => {
    let single;
    if (a.floor !== b.floor || a.surface === "stair-aisle" || b.surface === "stair-aisle")
      single = "walk/stairs/" + building;
    else if ((a.opening && b.surface === "hall") || (b.opening && a.surface === "hall"))
      single = "walk/door/" + building + "/" + pointKey(a.opening || b.opening);
    return { from: a.at, to: b.at, fromScale: a.scale, toScale: b.scale, length: span, ...(single && { single }) };
  });
}

export function extendWalk(graph, source, before, after) {
  if (!source?.length) return [];
  graph.remember(source);
  const [start, first] = source[0], [end, last] = source.at(-1);
  const entrance = start > 0 && before?.length && graph.matches(first, before.at(-1).to)
    ? graph.gates(before, 0, start) : [];
  const exit = end < 1 && after?.length && graph.matches(last, after[0].from)
    ? graph.gates(after, end, 1) : [];
  return [...entrance.slice(0, -1), ...source, ...exit.slice(1)];
}

// A signed stop keeps its original boarding coordinate. The final fraction
// of the timed access walk takes the rider along the platform to a free spot.
export function platformWalk(graph, via, slot, mainLength, entering) {
  if (!slot?.distance || !slot.path || !via.length || !(mainLength > 0)) return via;
  const lastId = (entering ? via.at(-1) : via[0])[1];
  graph.remember(via);
  if (!graph.matches(lastId, slot.path.legs[0].from)) return via;
  const segments = [];
  let left = slot.distance;
  for (const leg of slot.path.legs) {
    if (left <= .000001) break;
    const length = Math.min(left, leg.length);
    const to = left >= leg.length ? leg.to : leg.from.map((n, i) => n + (leg.to[i] - n) * length / leg.length);
    segments.push({ from: leg.from, to, length });
    left -= length;
  }
  if (!segments.length) return via;
  const part = slot.distance / (mainLength + slot.distance);
  const resized = via.map(([p, n]) => [round((entering ? 0 : part) + p * (1 - part), 1e8), n]);
  if (entering) return [...resized, ...graph.gates(segments, 1 - part, 1).slice(1)];
  const reversed = segments.reverse().map(seg => ({ from: seg.to, to: seg.from, length: seg.length }));
  return [...graph.gates(reversed, 0, part).slice(0, -1), ...resized];
}
