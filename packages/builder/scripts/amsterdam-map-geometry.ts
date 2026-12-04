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

function intersect(a: P, b: P, c: P, d: P): P {
  const r: P = [b[0] - a[0], b[1] - a[1]], s: P = [d[0] - c[0], d[1] - c[1]];
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / (r[0] * s[1] - r[1] * s[0]);
  return [a[0] + r[0] * t, a[1] + r[1] * t];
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

/** A polyline cut to a convex outline: the runs that lie inside it. */
export function clipLine(line: readonly P[], clip: readonly P[]): P[][] {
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
