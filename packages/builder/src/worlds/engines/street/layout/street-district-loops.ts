import type { Point2 } from "./street-path-types.ts";

// [left, right, near, far] in the ground plane.
export type Rectangle = [number, number, number, number];
export type Loop = Point2[];
export interface ParcelGeometry {
  loops: Loop[];
  bounds: Rectangle;
  labelBounds: Rectangle;
  anchor: Point2;
}

interface CellGrid {
  xs: number[];
  zs: number[];
  cells: Set<number>;
  stride: number;
}
interface Component {
  loops: Loop[];
  boxes: Rectangle[];
  area: number;
  centroid: Point2;
}

// A district is a union of axis-aligned block parcels. Build a compressed
// grid from their actual edges so a canal or a missing block stays empty.
const snap = (n: number) => Math.round(n * 1e6) / 1e6;
const axis = (values: number[]) => [...new Set(values.map(snap))].sort((a, b) => a - b);

function grid(rectangles: Rectangle[]): CellGrid {
  const xs = axis(rectangles.flatMap(([l, r]) => [l, r]));
  const zs = axis(rectangles.flatMap(([, , n, f]) => [n, f]));
  const xi = new Map(xs.map((x, i) => [x, i])), zi = new Map(zs.map((z, i) => [z, i]));
  // A spare column separates the right edge of one row from the next row.
  const stride = xs.length, cells = new Set<number>();
  for (const [l, r, n, f] of rectangles) {
    for (let z = zi.get(snap(n))!; z < zi.get(snap(f))!; z++)
      for (let x = xi.get(snap(l))!; x < xi.get(snap(r))!; x++) cells.add(z * stride + x);
  }
  return { xs, zs, cells, stride };
}

function traceComponent(cells: number[], map: CellGrid): Component {
  const { xs, zs, stride } = map;
  const boundary = new Map<number, number>(), offsets = [1, stride, -1, -stride];
  function edge(vertex: number, direction: number) {
    boundary.set(vertex, (boundary.get(vertex) || 0) | (1 << direction));
  }
  let area = 0, xMoment = 0, zMoment = 0;
  const boxes: Rectangle[] = [];
  for (const cell of cells) {
    const x = cell % stride, z = Math.floor(cell / stride);
    const l = xs[x]!, r = xs[x + 1]!, n = zs[z]!, f = zs[z + 1]!, size = (r - l) * (f - n);
    boxes.push([l, r, n, f]);
    area += size;
    xMoment += size * (l + r) / 2;
    zMoment += size * (n + f) / 2;
    if (!map.cells.has(cell - stride)) edge(cell, 0);
    if (!map.cells.has(cell + 1)) edge(cell + 1, 1);
    if (!map.cells.has(cell + stride)) edge(cell + stride + 1, 2);
    if (!map.cells.has(cell - 1)) edge(cell + stride, 3);
  }
  const loops: Loop[] = [];
  while (boundary.size) {
    const start = boundary.keys().next().value!, points: Loop = [];
    let v = start, previous = -1;
    do {
      const available = boundary.get(v)!;
      // At a corner where two pieces touch, follow the current piece's edge.
      const turns = previous < 0 ? [0, 1, 2, 3] :
        [(previous + 1) % 4, previous, (previous + 3) % 4, (previous + 2) % 4];
      const direction = turns.find(next => available & (1 << next))!;
      if (direction !== previous) points.push([xs[v % stride]!, zs[Math.floor(v / stride)]!]);
      const rest = available & ~(1 << direction);
      if (rest) boundary.set(v, rest);
      else boundary.delete(v);
      v += offsets[direction]!;
      previous = direction;
    } while (v !== start);
    const [a, b] = points as [Point2, Point2], last = points.at(-1)!;
    if ((last[0] === a[0] && a[0] === b[0]) || (last[1] === a[1] && a[1] === b[1])) points.shift();
    loops.push(points);
  }
  return { loops, boxes, area, centroid: [xMoment / area, zMoment / area] };
}

export function districtBounds(loops: Loop[]): Rectangle {
  const bounds: Rectangle = [Infinity, -Infinity, Infinity, -Infinity];
  for (const loop of loops) for (const [x, z] of loop) {
    bounds[0] = Math.min(bounds[0], x);
    bounds[1] = Math.max(bounds[1], x);
    bounds[2] = Math.min(bounds[2], z);
    bounds[3] = Math.max(bounds[3], z);
  }
  return bounds;
}

// Choose a point well inside the largest occupied component, with the area
// centroid as a tie breaker. A hole or the gap between islands cannot win.
function interiorAnchor({ loops, boxes, centroid: [cx, cz] }: Component): Point2 {
  const edges = loops.flatMap(loop => loop.map(([x, z], i): Rectangle => {
    const [xx, zz] = loop[(i + 1) % loop.length]!;
    return [Math.min(x, xx), Math.max(x, xx), Math.min(z, zz), Math.max(z, zz)];
  }));
  let anchor: Point2 | undefined, best = -1, centrality = Infinity;
  function consider(x: number, z: number) {
    let clearance = Infinity;
    for (const [l, r, n, f] of edges) {
      const dx = Math.max(l - x, 0, x - r), dz = Math.max(n - z, 0, z - f);
      clearance = Math.min(clearance, dx * dx + dz * dz);
    }
    const center = (x - cx) ** 2 + (z - cz) ** 2;
    if (clearance > best + 1e-8 || (Math.abs(clearance - best) < 1e-8 && center < centrality)) {
      best = clearance;
      centrality = center;
      anchor = [x, z];
    }
  }
  for (const [l, r, n, f] of boxes) {
    consider((l + r) / 2, (n + f) / 2);
    consider(Math.max(l, Math.min(r, cx)), Math.max(n, Math.min(f, cz)));
  }
  return anchor!;
}

export function districtParcelGeometry(rectangles: Rectangle[]): ParcelGeometry | null {
  const map = grid(rectangles), remaining = new Set(map.cells), components: Component[] = [];
  while (remaining.size) {
    const start = remaining.values().next().value!, cells = [start];
    remaining.delete(start);
    for (const cell of cells) for (const step of [1, -1, map.stride, -map.stride]) {
      const next = cell + step;
      if (remaining.delete(next)) cells.push(next);
    }
    components.push(traceComponent(cells, map));
  }
  if (!components.length) return null;
  components.sort((a, b) => b.area - a.area || a.centroid[0] - b.centroid[0] || a.centroid[1] - b.centroid[1]);
  const loops = components.flatMap(c => c.loops), largest = components[0]!;
  return { loops, bounds: districtBounds(loops), labelBounds: districtBounds(largest.loops), anchor: interiorAnchor(largest) };
}
