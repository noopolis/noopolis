// Plane geometry the map bake needs: the clip outline, clipping shapes to it and stitching relation rings.
export type P = [number, number];

const cross = (o: P, a: P, b: P): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** The convex hull, counter-clockwise in x/z (monotone chain). */
export function convexHull(points: readonly P[]): P[] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const half = (list: P[]): P[] => {
    const out: P[] = [];
    for (const p of list) {
      while (out.length >= 2 && cross(out[out.length - 2]!, out[out.length - 1]!, p) <= 0) out.pop();
      out.push(p);
    }
    out.pop();
    return out;
  };
  return [...half(sorted), ...half([...sorted].reverse())];
}

/** A convex counter-clockwise polygon grown outward by `distance`. */
export function grow(hull: readonly P[], distance: number): P[] {
  const n = hull.length;
  const lines = hull.map((a, i) => {
    const b = hull[(i + 1) % n]!, dx = b[0] - a[0], dz = b[1] - a[1], length = Math.hypot(dx, dz);
    // Counter-clockwise in x/z: the outward normal points right of the edge.
    const nx = dz / length, nz = -dx / length;
    return { a: [a[0] + nx * distance, a[1] + nz * distance] as P, d: [dx, dz] as P };
  });
  return lines.map((line, i) => {
    const prev = lines[(i + n - 1) % n]!;
    const det = prev.d[0] * line.d[1] - prev.d[1] * line.d[0];
    if (Math.abs(det) < 1e-9) return line.a;
    const t = ((line.a[0] - prev.a[0]) * line.d[1] - (line.a[1] - prev.a[1]) * line.d[0]) / det;
    return [prev.a[0] + prev.d[0] * t, prev.a[1] + prev.d[1] * t];
  });
}

const inside = (clip: readonly P[], i: number, p: P): boolean => cross(clip[i]!, clip[(i + 1) % clip.length]!, p) >= 0;

/** True when a counter-clockwise simple polygon has no reflex (concave) corners. */
export function isConvex(ring: readonly P[]): boolean {
  const n = ring.length;
  if (n < 3) return false;
  for (let i = 0; i < n; i++) {
    if (cross(ring[i]!, ring[(i + 1) % n]!, ring[(i + 2) % n]!) < -1e-9) return false;
  }
  return true;
}

function intersect(a: P, b: P, c: P, d: P): P {
  const r: P = [b[0] - a[0], b[1] - a[1]], s: P = [d[0] - c[0], d[1] - c[1]];
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / (r[0] * s[1] - r[1] * s[0]);
  return [a[0] + r[0] * t, a[1] + r[1] * t];
}

function segHit(a: P, b: P, c: P, d: P): [number, number] | null {
  const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1];
  const denom = rx * sz - rz * sx;
  if (Math.abs(denom) < 1e-12) return null;
  const qx = c[0] - a[0], qz = c[1] - a[1];
  const t = (qx * sz - qz * sx) / denom, u = (qx * rz - qz * rx) / denom;
  return t > 0 && t < 1 && u > 0 && u < 1 ? [t, u] : null;
}

/** A polygon clipped to a convex counter-clockwise outline (Sutherland-Hodgman). */
export function clipPolygon(subject: readonly P[], clip: readonly P[]): P[] {
  let out = [...subject];
  for (let i = 0; i < clip.length && out.length; i++) {
    const input = out, a = clip[i]!, b = clip[(i + 1) % clip.length]!;
    out = [];
    for (let j = 0; j < input.length; j++) {
      const p = input[j]!, q = input[(j + 1) % input.length]!;
      const pIn = inside(clip, i, p), qIn = inside(clip, i, q);
      if (pIn) out.push(p);
      if (pIn !== qIn) out.push(intersect(p, q, a, b));
    }
  }
  return out;
}

/** A counter-clockwise polygon clipped to any simple counter-clockwise outline (convex or concave). */
export function clipPolygonPieces(subject: readonly P[], clip: readonly P[]): P[][] {
  if (subject.length < 3 || clip.length < 3) return [];
  return clipPieces(subject, clip).filter((piece) => withinClip(piece, clip));
}

// A piece of an intersection lies in the clip's box and covers no more than the clip or its own box. A subject ring
// that crosses itself (a multipolygon assembled from a partial download) can break that; such a piece is dropped.
function withinClip(piece: readonly P[], clip: readonly P[]): boolean {
  const box = (ring: readonly P[]): [number, number, number, number] => {
    const xs = ring.map((p) => p[0]), zs = ring.map((p) => p[1]);
    return [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  };
  const [l, r, n, f] = box(clip), [pl, pr, pn, pf] = box(piece), slack = 1e-3;
  const area = Math.abs(signedArea(piece));
  return pl >= l - slack && pr <= r + slack && pn >= n - slack && pf <= f + slack
    && area <= Math.abs(signedArea(clip)) + slack && area <= (pr - pl) * (pf - pn) + slack;
}

function clipPieces(subject: readonly P[], clip: readonly P[]): P[][] {
  if (isConvex(clip)) {
    const one = clipPolygon(subject, clip);
    return one.length >= 3 ? [one] : [];
  }
  // Tiny deterministic perturbation on clip vertices guarantees strictly transverse crossings (no vertex-on-edge degeneracies).
  const cRing: P[] = clip.map(([x, z], i) => [x + ((i * 7 + 3) % 11 - 5) * 1.1e-7, z + ((i * 13 + 5) % 11 - 5) * 1.3e-7]);
  interface Node { p: P; xing: boolean; entry: boolean; visited: boolean; next?: Node; twin?: Node }
  const sLists: { t: number; node: Node }[][] = subject.map(() => []);
  const cLists: { u: number; node: Node }[][] = cRing.map(() => []);
  let crossings = 0;
  for (let i = 0; i < subject.length; i++) {
    const a = subject[i]!, b = subject[(i + 1) % subject.length]!;
    for (let j = 0; j < cRing.length; j++) {
      const c = cRing[j]!, d = cRing[(j + 1) % cRing.length]!;
      const hit = segHit(a, b, c, d);
      if (!hit) continue;
      const [t, u] = hit;
      const p: P = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      // Subject crosses into CCW clip when edge direction points left of clip edge (cross(c, d, b) > 0).
      const entry = cross(c, d, b) > 0;
      const sn: Node = { p, xing: true, entry, visited: false };
      const cn: Node = { p, xing: true, entry, visited: false, twin: sn };
      sn.twin = cn;
      sLists[i]!.push({ t, node: sn });
      cLists[j]!.push({ u, node: cn });
      crossings++;
    }
  }
  if (crossings === 0) {
    if (pointInPolygon(subject[0]!, cRing)) return [[...subject]];
    if (pointInPolygon(cRing[0]!, subject)) return [[...clip]];
    return [];
  }
  const buildLoop = (ring: readonly P[], lists: { t?: number; u?: number; node: Node }[][]): Node[] => {
    const nodes: Node[] = [];
    for (let i = 0; i < ring.length; i++) {
      nodes.push({ p: ring[i]!, xing: false, entry: false, visited: false });
      const items = lists[i]!.sort((a, b) => (a.t ?? a.u ?? 0) - (b.t ?? b.u ?? 0));
      for (const item of items) nodes.push(item.node);
    }
    for (let i = 0; i < nodes.length; i++) nodes[i]!.next = nodes[(i + 1) % nodes.length]!;
    return nodes;
  };
  const sNodes = buildLoop(subject, sLists);
  buildLoop(cRing, cLists);
  const pieces: P[][] = [];
  for (const start of sNodes) {
    if (!start.xing || !start.entry || start.visited) continue;
    const out: P[] = [];
    let cur: Node = start, onSubject = true;
    for (let guard = 0; guard < sNodes.length + cRing.length + crossings * 4 + 8; guard++) {
      cur.visited = true;
      if (cur.twin) cur.twin.visited = true;
      out.push(cur.p);
      cur = cur.next!;
      if (cur.xing) {
        if (cur === start || cur.twin === start) break;
        if ((onSubject && !cur.entry) || (!onSubject && cur.entry)) {
          cur = cur.twin!;
          onSubject = !onSubject;
        }
      }
      if (cur === start) break;
    }
    if (out.length >= 3 && Math.abs(signedArea(out)) > 1e-6) pieces.push(out);
  }
  return pieces;
}

/** A polyline cut to a simple outline (convex or concave): the runs that lie inside it. */
export function clipLine(line: readonly P[], clip: readonly P[]): P[][] {
  if (isConvex(clip)) {
    const runs: P[][] = [];
    let run: P[] = [];
    for (let i = 0; i + 1 < line.length; i++) {
      let [a, b] = [line[i]!, line[i + 1]!];
      let t0 = 0, t1 = 1, keep = true;
      for (let e = 0; e < clip.length && keep; e++) {
        const c = clip[e]!, d = clip[(e + 1) % clip.length]!;
        const fa = cross(c, d, a), fb = cross(c, d, b);
        if (fa < 0 && fb < 0) keep = false;
        else if (fa < 0) t0 = Math.max(t0, fa / (fa - fb));
        else if (fb < 0) t1 = Math.min(t1, fa / (fa - fb));
      }
      if (!keep || t0 >= t1) {
        if (run.length > 1) runs.push(run);
        run = [];
        continue;
      }
      const at = (t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
      [a, b] = [at(t0), at(t1)];
      if (!run.length || t0 > 0) {
        if (run.length > 1) runs.push(run);
        run = [a];
      }
      run.push(b);
      if (t1 < 1) {
        runs.push(run);
        run = [];
      }
    }
    if (run.length > 1) runs.push(run);
    return runs;
  }
  const runs: P[][] = [];
  let run: P[] = [];
  for (let i = 0; i + 1 < line.length; i++) {
    const a = line[i]!, b = line[i + 1]!;
    const ts: number[] = [0, 1];
    for (let e = 0; e < clip.length; e++) {
      const c = clip[e]!, d = clip[(e + 1) % clip.length]!;
      const rx = b[0] - a[0], rz = b[1] - a[1], sx = d[0] - c[0], sz = d[1] - c[1];
      const denom = rx * sz - rz * sx;
      if (Math.abs(denom) < 1e-12) continue;
      const t = ((c[0] - a[0]) * sz - (c[1] - a[1]) * sx) / denom;
      const u = ((c[0] - a[0]) * rz - (c[1] - a[1]) * rx) / denom;
      if (t > 1e-9 && t < 1 - 1e-9 && u >= -1e-9 && u <= 1 + 1e-9) ts.push(t);
    }
    ts.sort((x, y) => x - y);
    const at = (t: number): P => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
    for (let k = 0; k + 1 < ts.length; k++) {
      const t0 = ts[k]!, t1 = ts[k + 1]!;
      if (t1 - t0 < 1e-9) continue;
      const mid = at((t0 + t1) / 2);
      if (!pointInPolygon(mid, clip)) {
        if (run.length > 1) runs.push(run);
        run = [];
        continue;
      }
      const p0 = at(t0), p1 = at(t1);
      if (!run.length || t0 > 0) {
        if (run.length > 1) runs.push(run);
        run = [p0];
      }
      run.push(p1);
      if (t1 < 1) {
        runs.push(run);
        run = [];
      }
    }
  }
  if (run.length > 1) runs.push(run);
  return runs;
}

export function pointInPolygon(p: P, ring: readonly P[]): boolean {
  let hit = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[i]!, b = ring[j]!;
    if ((a[1] > p[1]) !== (b[1] > p[1]) && p[0] < (b[0] - a[0]) * (p[1] - a[1]) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}

export function centroid(ring: readonly P[]): P {
  let x = 0, z = 0;
  for (const p of ring) {
    x += p[0];
    z += p[1];
  }
  return [x / ring.length, z / ring.length];
}

export const signedArea = (ring: readonly P[]): number =>
  ring.reduce((sum, p, i) => { const q = ring[(i + 1) % ring.length]!; return sum + p[0] * q[1] - q[0] * p[1]; }, 0) / 2;

/** Joins relation member ways that share end nodes into closed rings. Open leftovers are dropped. */
export function stitchRings(parts: { nodes: string[]; points: P[] }[]): P[][] {
  const rings: P[][] = [], open = parts.map((part) => ({ ...part }));
  while (open.length) {
    const ring = open.shift()!;
    while (ring.nodes[0] !== ring.nodes.at(-1)) {
      const tail = ring.nodes.at(-1)!;
      const next = open.findIndex((part) => part.nodes[0] === tail || part.nodes.at(-1) === tail);
      if (next < 0) break;
      const [part] = open.splice(next, 1);
      const forward = part!.nodes[0] === tail;
      const nodes = forward ? part!.nodes : [...part!.nodes].reverse(), points = forward ? part!.points : [...part!.points].reverse();
      ring.nodes = [...ring.nodes, ...nodes.slice(1)];
      ring.points = [...ring.points, ...points.slice(1)];
    }
    if (ring.nodes.length > 3 && ring.nodes[0] === ring.nodes.at(-1)) rings.push(ring.points.slice(0, -1));
  }
  return rings;
}
