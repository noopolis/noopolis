// Joins polygons that touch along shared edges into one outline, as cadastral surveys split a lot's building into
// volumes that meet wall to wall. Every edge two pieces share is dropped and the rest are chained back into rings:
// exact for pieces that meet along common edges (a vertex of one lying on the other's edge is split there first),
// and pieces that do not touch stay apart. Rings are [x, y] points, first point not repeated.

export type Ring = [number, number][];
/** An outer ring (counter-clockwise) and the holes (clockwise) inside it. */
export interface Piece { outer: Ring; holes: Ring[] }

export const ringArea = (ring: readonly (readonly [number, number])[]): number => {
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const [x1, y1] = ring[i]!, [x2, y2] = ring[(i + 1) % ring.length]!;
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
};

function inside([x, y]: readonly [number, number], ring: Ring): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i]!, [xj, yj] = ring[j]!;
    if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) hit = !hit;
  }
  return hit;
}

/** Drops repeated points and points on a straight line between their neighbours (within `eps`). */
export function simplifyRing(ring: Ring, eps: number): Ring {
  let out = ring.filter((p, i) => { const q = ring[(i + 1) % ring.length]!; return Math.abs(p[0] - q[0]) > eps || Math.abs(p[1] - q[1]) > eps; });
  for (let changed = true; changed && out.length > 3;) {
    changed = false;
    for (let i = 0; i < out.length && out.length > 3; i++) {
      const a = out[(i + out.length - 1) % out.length]!, b = out[i]!, c = out[(i + 1) % out.length]!;
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) <= eps * Math.max(len, eps)) {
        out = out.filter((_, k) => k !== i);
        changed = true;
      }
    }
  }
  return out;
}

/** The union of `rings` that meet along shared edges, as outer rings with their holes. `eps` is the snapping size. */
export function unionTouching(rings: readonly Ring[], eps: number): Piece[] {
  const key = (p: readonly [number, number]): string => Math.round(p[0] / eps) + "," + Math.round(p[1] / eps);
  const points = new Map<string, [number, number]>();
  for (const ring of rings) for (const p of ring) if (!points.has(key(p))) points.set(key(p), p);
  const all = [...points.values()];
  // Directed edges of every ring turned counter-clockwise, split at any vertex lying on them.
  const edges = new Map<string, number>(), ends = new Map<string, [string, string]>();
  for (const raw of rings) {
    const ring = ringArea(raw) < 0 ? [...raw].reverse() : raw;
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i]!, b = ring[(i + 1) % ring.length]!, len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (len <= eps) continue;
      const on = all.filter((p) => {
        const t = ((p[0] - a[0]) * (b[0] - a[0]) + (p[1] - a[1]) * (b[1] - a[1])) / (len * len);
        return t > 1e-9 && t < 1 - 1e-9 && Math.abs((p[0] - a[0]) * (b[1] - a[1]) - (p[1] - a[1]) * (b[0] - a[0])) / len <= eps;
      }).sort((p, q) => Math.hypot(p[0] - a[0], p[1] - a[1]) - Math.hypot(q[0] - a[0], q[1] - a[1]));
      const chain = [a, ...on, b];
      for (let k = 0; k + 1 < chain.length; k++) {
        const from = key(chain[k]!), to = key(chain[k + 1]!);
        if (from === to) continue;
        const back = to + ">" + from;
        if ((edges.get(back) ?? 0) > 0) edges.set(back, edges.get(back)! - 1);
        else { edges.set(from + ">" + to, (edges.get(from + ">" + to) ?? 0) + 1); ends.set(from + ">" + to, [from, to]); }
      }
    }
  }
  const outgoing = new Map<string, string[]>();
  for (const [id, count] of edges) for (let n = 0; n < count; n++) {
    const [from] = ends.get(id)!;
    outgoing.set(from, [...(outgoing.get(from) ?? []), id]);
  }
  const loops: Ring[] = [];
  for (const [start, list] of outgoing) {
    while (list.length) {
      const loop: Ring = [];
      let at = start;
      for (let guard = 0; guard <= edges.size; guard++) {
        const next = outgoing.get(at)?.pop();
        if (!next) break;
        loop.push(points.get(at)!);
        at = ends.get(next)![1];
        if (at === start) break;
      }
      if (loop.length > 2) loops.push(simplifyRing(loop, eps));
    }
  }
  const outers = loops.filter((ring) => ringArea(ring) > 0), holes = loops.filter((ring) => ringArea(ring) < 0);
  return outers.map((outer) => ({ outer, holes: holes.filter((hole) => inside(hole[0]!, outer) && ringArea(outer) > -ringArea(hole)) }))
    .filter((piece) => piece.outer.length > 2);
}
