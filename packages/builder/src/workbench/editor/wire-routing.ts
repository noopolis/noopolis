// Rectilinear wire routes between canvas ports, around group headers and member tiles, and label placement.
import { absolute, port, TILE, type CanvasEdge, type CanvasFrame, type CanvasScene, type Point } from "@noopolis/model";

export interface Box { left: number; right: number; top: number; bottom: number }
export interface Obstacles { blocks: Box[]; groups: { frame: CanvasFrame; box: Box }[] }
// A wire segment already drawn, so later wires avoid running along it.
export interface Segment { horizontal: boolean; at: number; start: number; end: number }
export interface LabelPlace extends Point { box: Box; direction: "left" | "right" | "up" | "down" }
type Edge = Pick<CanvasEdge, "a" | "b" | "startSide" | "endSide">;
interface QueueItem { key: number; score: number; estimate: number }

const clearance = 8;
const rect = (x: number, y: number, w: number, h: number, pad = 0): Box => ({ left: x - pad, right: x + w + pad, top: y - pad, bottom: y + h + pad });
const meets = (a: Box, b: Box): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
const xy = (x: number, y: number): Point => ({ x, y });
const length = (a: Point, b: Point): number => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
const same = (a: Point, b: Point): boolean => a.x === b.x && a.y === b.y;
export function wireObstacles(scene: Pick<CanvasScene, "frames" | "actors" | "shared">): Obstacles {
  const blocks: Box[] = [],
    groups: Obstacles["groups"] = [];
  for (const f of scene.frames) {
    const { x, y } = absolute(f);
    blocks.push(rect(x, y, f.w, 44, clearance));
    groups.push({ frame: f, box: rect(x, y, f.w, f.h, clearance) });
  }
  for (const t of [...scene.actors, ...scene.shared]) {
    const { x, y } = absolute(t);
    if (t.shared) blocks.push(rect(x, y, t.w, t.h, clearance));
    else {
      blocks.push(rect(x + (t.w - TILE.portrait) / 2, y, TILE.portrait, TILE.portrait, clearance));
      blocks.push(rect(x + 3, y + TILE.portrait + 5, t.w - 6, t.h - TILE.portrait - 5, clearance));
    }
  }
  return { blocks, groups };
}
function compact(points: Point[]): Point[] | null {
  const out: Point[] = [];
  for (const p of points) {
    const b = out.at(-1),
      a = out.at(-2);
    if (b && same(b, p)) continue;
    if (a && b && ((a.x === b.x && b.x === p.x) || (a.y === b.y && b.y === p.y))) {
      if ((b.x - a.x) * (p.x - b.x) + (b.y - a.y) * (p.y - b.y) < 0) return null;
      out.pop();
    }
    out.push(p);
  }
  return out;
}
function clear(a: Point, b: Point, blocks: Box[]): boolean {
  const x = Math.min(a.x, b.x),
    y = Math.min(a.y, b.y),
    right = Math.max(a.x, b.x),
    bottom = Math.max(a.y, b.y);
  return !blocks.some((o) => x < o.right && right > o.left && y < o.bottom && bottom > o.top);
}
function traffic(a: Point, b: Point, used: Segment[]): number {
  const horizontal = a.y === b.y,
    lo = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y),
    hi = lo + length(a, b);
  let cost = 0;
  for (const seg of used) {
    if (seg.horizontal === horizontal) {
      if (seg.at === (horizontal ? a.y : a.x)) cost += Math.max(0, Math.min(hi, seg.end) - Math.max(lo, seg.start)) * 3;
    } else if (lo < seg.at && hi > seg.at && (horizontal ? a.y : a.x) > seg.start && (horizontal ? a.y : a.x) < seg.end)
      cost += 12;
  }
  return cost;
}
export function reserveRoute(points: Point[], used: Segment[]): void {
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    if (!a || !b) continue;
    const horizontal = a.y === b.y;
    const start = horizontal ? Math.min(a.x, b.x) : Math.min(a.y, b.y);
    used.push({ horizontal, at: horizontal ? a.y : a.x, start, end: start + length(a, b) });
  }
}
function tracks(start: number, end: number, lo: number, hi: number, boxes: Box[], key1: keyof Box, key2: keyof Box): number[] {
  const values = new Set([start, end, Math.round((start + end) / 2), lo, hi]);
  for (const b of boxes) for (const v of [b[key1], b[key2]]) if (v > lo && v < hi) values.add(v);
  return [...values].sort((a, b) => a - b);
}

// Search the rectilinear visibility grid only if simple channels are blocked.
function gridPath(start: Point, end: Point, xs: number[], ys: number[], blocks: Box[], used: Segment[], out: number, into: number): Point[] | null {
  const width = xs.length,
    count = width * ys.length;
  const source = ys.indexOf(start.y) * width + xs.indexOf(start.x),
    goal = ys.indexOf(end.y) * width + xs.indexOf(end.x);
  const coords = (n: number): Point => xy(xs[n % width] ?? 0, ys[Math.floor(n / width)] ?? 0);
  const queue: QueueItem[] = [],
    costs = new Map<number, number>(),
    previous = new Map<number, number>();
  function push(key: number, score: number, estimate: number): void {
    const v = { key, score, estimate };
    let i = queue.length;
    queue.push(v);
    while (i) {
      const parent = (i - 1) >> 1;
      const above = queue[parent];
      if (!above || above.estimate <= estimate) break;
      queue[i] = above;
      i = parent;
    }
    queue[i] = v;
  }
  function pop(): QueueItem | undefined {
    const first = queue[0],
      tail = queue.pop();
    if (queue.length && tail) {
      let i = 0;
      while (i * 2 + 1 < queue.length) {
        let child = i * 2 + 1;
        const left = queue[child], right = queue[child + 1];
        if (right && left && right.estimate < left.estimate) child++;
        const next = queue[child];
        if (!next || next.estimate >= tail.estimate) break;
        queue[i] = next;
        i = child;
      }
      queue[i] = tail;
    }
    return first;
  }
  costs.set(source * 2, 0);
  push(source * 2, 0, length(start, end));
  while (queue.length) {
    const item = pop();
    if (!item) break;
    const { key, score } = item;
    if (score !== costs.get(key)) continue;
    const n = Math.floor(key / 2),
      a = coords(n);
    if (n === goal) {
      const path: Point[] = [];
      for (let k: number | undefined = key; k !== undefined; k = previous.get(k)) path.push(coords(Math.floor(k / 2)));
      return path.reverse();
    }
    for (const next of [n - 1, n + 1, n - width, n + width]) {
      if (next < 0 || next >= count) continue;
      const b = coords(next),
        vertical = Number(a.x === b.x);
      if ((a.x !== b.x && a.y !== b.y) || !clear(a, b, blocks)) continue;
      if ((n === source && (b.x - a.x) * out < 0) || (next === goal && (b.x - a.x) * into < 0)) continue;
      const k = next * 2 + vertical,
        candidate = score + length(a, b) + (vertical !== key % 2 ? 20 : 0) + traffic(a, b, used);
      if (candidate >= (costs.get(k) ?? Infinity)) continue;
      costs.set(k, candidate);
      previous.set(k, key);
      push(k, candidate, candidate + length(b, end));
    }
  }
  return null;
}

export function wireRoute(edge: Edge, obstacles: Obstacles, used: Segment[] = [], lane = 0): Point[] {
  const a = port(edge.a, "out", edge.startSide),
    b = port(edge.b, "in", edge.endSide);
  const out = edge.startSide === "left" ? -1 : 1,
    into = edge.endSide === "right" ? -1 : 1;
  const stub = 17 + Math.min(lane, 6) * 5,
    s = xy(a.x + out * stub, a.y),
    t = xy(b.x - into * stub, b.y);
  const margin = 96 + Math.min(lane, 6) * 12;
  const area = rect(Math.min(s.x, t.x), Math.min(s.y, t.y), Math.abs(s.x - t.x), Math.abs(s.y - t.y), margin);
  const allowed = new Set<CanvasFrame>();
  for (const end of [edge.a, edge.b]) for (let f: CanvasFrame | null = ("group" in end ? end.group : end); f; f = f.parent) allowed.add(f);
  const boxes = [...obstacles.blocks];
  for (const { frame, box } of obstacles.groups) if (!allowed.has(frame)) boxes.push(box);
  const nearby = routeInArea(a, s, t, b, out, into, area, boxes, used);
  if (nearby) return nearby;
  // A tall intervening group can span the entire first search area.
  if (clear(s, s, boxes) && clear(t, t, boxes)) {
    const outer = { ...area };
    for (const box of boxes) {
      outer.left = Math.min(outer.left, box.left - margin);
      outer.top = Math.min(outer.top, box.top - margin);
      outer.right = Math.max(outer.right, box.right + margin);
      outer.bottom = Math.max(outer.bottom, box.bottom + margin);
    }
    const around = routeInArea(a, s, t, b, out, into, outer, boxes, used);
    if (around) return around;
  }
  // When user-placed ports overlap, keep the tie visible and editable.
  return compact([a, s, xy(s.x, area.bottom), xy(t.x, area.bottom), t, b]) || [a, b];
}
function routeInArea(a: Point, s: Point, t: Point, b: Point, out: number, into: number, area: Box, boxes: Box[], segments: Segment[]): Point[] | null {
  const blocks = boxes.filter((o) => meets(o, area));
  const used = segments.filter((line) =>
    line.horizontal
      ? line.at >= area.top && line.at <= area.bottom && line.end >= area.left && line.start <= area.right
      : line.at >= area.left && line.at <= area.right && line.end >= area.top && line.start <= area.bottom,
  );
  const xs = tracks(s.x, t.x, area.left, area.right, blocks, "left", "right"),
    ys = tracks(s.y, t.y, area.top, area.bottom, blocks, "top", "bottom");
  let best: Point[] | null = null,
    bestCost = Infinity;
  function consider(inner: Point[]): void {
    const way = compact([a, s, ...inner, t, b]);
    if (!way) return;
    const segment = [s, ...inner, t];
    let cost = (way.length - 2) * 20;
    for (let i = 1; i < segment.length; i++) {
      const p = segment[i - 1],
        q = segment[i];
      if (!p || !q) return;
      if ((p.x !== q.x && p.y !== q.y) || !clear(p, q, blocks)) return;
      cost += length(p, q) + traffic(p, q, used);
      if (cost >= bestCost) return;
    }
    if (cost < bestCost) {
      best = way;
      bestCost = cost;
    }
  }
  consider([]);
  // A straight unoccupied connector is already optimal.
  if (best && bestCost === length(s, t)) return best;
  for (const y of ys) consider([xy(s.x, y), xy(t.x, y)]);
  for (const x of xs) consider([xy(x, s.y), xy(x, t.y)]);
  if (best) return best;
  const found = gridPath(s, t, xs, ys, blocks, used, out, into);
  if (found) consider(found);
  return best;
}

export function roundedPath(points: Point[]): string {
  const at = (p: Point): string => p.x + " " + p.y;
  const toward = (a: Point, b: Point, d: number): Point => {
    const n = length(a, b);
    return xy(a.x + ((b.x - a.x) * d) / n, a.y + ((b.y - a.y) * d) / n);
  };
  const first = points[0], last = points.at(-1);
  if (!first || !last) return "";
  let path = "M" + at(first);
  for (let i = 1; i < points.length - 1; i++) {
    const p = points[i],
      before = points[i - 1],
      after = points[i + 1];
    if (!p || !before || !after) continue;
    const r = Math.min(8, length(p, before) / 2, length(p, after) / 2);
    path += " L" + at(toward(p, before, r)) + " Q" + at(p) + "," + at(toward(p, after, r));
  }
  return path + " L" + at(last);
}

export function labelPosition(points: Point[], w: number, h: number, obstacles: Box[], labels: Box[]): LabelPlace {
  let best: LabelPlace | undefined,
    score = Infinity;
  const first = points[0] ?? xy(0, 0), last = points.at(-1) ?? first;
  const centre = xy((first.x + last.x) / 2, (first.y + last.y) / 2);
  const area = {
    left: Math.min(...points.map((p) => p.x)) - w,
    top: Math.min(...points.map((p) => p.y)) - h * 2,
    right: Math.max(...points.map((p) => p.x)) + w,
    bottom: Math.max(...points.map((p) => p.y)) + h * 2,
  };
  const nearby = obstacles
    .filter((o) => meets(o, area))
    .map((o) => ({
      left: o.left + clearance,
      right: o.right - clearance,
      top: o.top + clearance,
      bottom: o.bottom - clearance,
    }));
  const taken = labels.filter((o) => meets(o, area));
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i];
    if (!a || !b) continue;
    const flat = a.y === b.y,
      len = length(a, b);
    for (const ratio of [0.5, 0.33, 0.67, 0.2, 0.8])
      for (const offset of [0, -h / 2 - 4, h / 2 + 4]) {
        const x = a.x + (b.x - a.x) * ratio + (flat ? 0 : offset),
          y = a.y + (b.y - a.y) * ratio + (flat ? offset : 0);
        const box = rect(x - w / 2, y - h / 2, w, h, 2);
        let cost =
          length({ x, y }, centre) * 0.035 +
          Math.abs(offset) * 0.7 +
          (flat ? 0 : 18) +
          Math.max(0, (flat ? w : h) + 12 - len);
        for (const o of nearby) if (meets(box, o)) cost += 10000;
        for (const o of taken) if (meets(box, o)) cost += 12000;
        if (cost < score) {
          score = cost;
          best = { x, y, box, direction: flat ? (b.x > a.x ? "right" : "left") : b.y > a.y ? "down" : "up" };
        }
      }
  }
  if (!best) throw Error("A wire label needs a route with at least one segment.");
  // No spot on the wire is clear of faces and other labels: take the nearest clear spot beside it instead.
  if (score >= 10000) best = clearSpot(points, w, h, obstacles, labels) ?? best;
  labels.push(best.box);
  return best;
}

const toSegment = (p: Point, a: Point, b: Point): number => {
  const dx = b.x - a.x, dy = b.y - a.y, span = dx * dx + dy * dy;
  const t = span ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / span)) : 0;
  return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
};

// The clear label spot nearest the route, searched in rings around each segment's middle; none within reach leaves
// the label on the wire.
function clearSpot(points: Point[], w: number, h: number, obstacles: Box[], labels: Box[]): LabelPlace | undefined {
  const reach = 6 * h, step = h / 2;
  const blocked = (box: Box): boolean =>
    obstacles.some((o) => meets(box, { left: o.left + clearance, right: o.right - clearance, top: o.top + clearance, bottom: o.bottom - clearance }))
    || labels.some((o) => meets(box, o));
  let best: LabelPlace | undefined, score = Infinity;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1], b = points[i];
    if (!a || !b) continue;
    const mid = xy((a.x + b.x) / 2, (a.y + b.y) / 2);
    for (let dy = -reach; dy <= reach; dy += step)
      for (let dx = -reach; dx <= reach; dx += step) {
        const x = mid.x + dx, y = mid.y + dy;
        const gap = Math.min(...points.slice(1).map((q, n) => toSegment(xy(x, y), points[n] ?? q, q)));
        if (gap >= score) continue;
        const box = rect(x - w / 2, y - h / 2, w, h, 2);
        if (blocked(box)) continue;
        score = gap;
        best = { x, y, box, direction: a.y === b.y ? (b.x > a.x ? "right" : "left") : b.y > a.y ? "down" : "up" };
      }
  }
  return best;
}
