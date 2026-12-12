// Measure the Float32 buffers the house tiles upload. All positions are in world units until reporting.
import { CITY_UNIT } from "../src/worlds/engines/street/layout/city-map-format.ts";
import { GROUND_Y } from "../src/worlds/engines/street/layout/city-map-levels.ts";
import type { MapBuilding } from "../src/worlds/engines/street/layout/city-map-data.ts";
import { projectOnSegment } from "../src/worlds/engines/street/layout/city-map-plane.ts";
import { inFootprint, type Point2 } from "../src/worlds/shared/layout/index.ts";
import { triangulate, type Point3 } from "../src/worlds/engines/street/three/city-backdrop-sink.ts";
import type { roofSurvey } from "./city-map-bake-roofs.ts";

export type Survey = Awaited<ReturnType<typeof roofSurvey>>;
export type Triangle = readonly [Point3, Point3, Point3];
export const ground = (p: Point3): Point2 => [p[0], p[2]];
export const vertex = (data: Float32Array, i: number): Point3 => [data[i]!, data[i + 1]!, data[i + 2]!];
export const cross = (a: Point3, b: Point3, c: Point3): number =>
  (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]);

// The highest hit of a vertical ray, including overlapping roof pieces but never a vertical cheek.
export function surface(faces: Triangle[]) {
  const planes = faces.flatMap(([a, b, c]) => {
    const det = cross(a, b, c);
    if (Math.abs(det) < 1e-9) return [];
    return [{ a, bx: (b[0] - a[0]) / det, bz: (b[2] - a[2]) / det, by: b[1] - a[1],
      cx: (c[0] - a[0]) / det, cz: (c[2] - a[2]) / det, cy: c[1] - a[1],
      l: Math.min(a[0], b[0], c[0]), r: Math.max(a[0], b[0], c[0]), n: Math.min(a[2], b[2], c[2]), f: Math.max(a[2], b[2], c[2]) }];
  });
  return (x: number, z: number): number => {
    let h = -Infinity;
    for (const p of planes) {
      if (x < p.l || x > p.r || z < p.n || z > p.f) continue;
      const dx = x - p.a[0], dz = z - p.a[2], u = dx * p.cz - dz * p.cx, v = dz * p.bx - dx * p.bz;
      if (u >= -1e-7 && v >= -1e-7 && u + v <= 1.0000001) h = Math.max(h, p.a[1] + p.by * u + p.cy * v);
    }
    return h;
  };
}

export function reference(match: ReturnType<Survey["match"]>) {
  const triangles: Triangle[] = [];
  if (match.covered >= 0.5) for (const bag of match.chosen) bag.faces.forEach((face, i) => {
    const rings = [face, ...bag.holes[i]!];
    const heights = new Map<string, number>();
    const groundRings = rings.map(ring => ring.map(([x, z, y]): Point2 => {
      heights.set(x + "," + z, GROUND_Y + y);
      return [x, z];
    }));
    const at = ([x, z]: Point2): Point3 => [x, heights.get(x + "," + z)!, z];
    for (const [a, b, c] of triangulate(groundRings)) triangles.push([at(a), at(b), at(c)]);
  });
  return { bag: [...new Set(match.chosen.flatMap(b => b.ids))].join(" "), osm: match.osm.join(" "), height: surface(triangles) };
}

// Uniform grid, approximately half a metre on ordinary houses, scaled for large complexes.
export function coverage(b: MapBuilding, roof: ReturnType<typeof surface>, faces: Triangle[], ref?: ReturnType<typeof reference>,
  siblings: ReturnType<typeof surface>[] = []) {
  let [l, r, n, f] = b.box;
  for (const face of faces) for (const [x,, z] of face) {
    l = Math.min(l, x); r = Math.max(r, x); n = Math.min(n, z); f = Math.max(f, z);
  }
  const step = Math.max(0.02, Math.min(0.2, Math.sqrt((r - l) * (f - n) / 400)), Math.sqrt((r - l) * (f - n) / 3000));
  let fingerprint = 2166136261, inside = 0, missing = 0, outside = 0, samples = 0, sum = 0;
  for (let x = l + step / 2; x < r; x += step) for (let z = n + step / 2; z < f; z += step) {
    const h = roof(x, z);
    if (!inFootprint([x, z], b.rings)) { if (Number.isFinite(h)) outside++; continue; }
    inside++;
    fingerprint = Math.imul(fingerprint ^ (Number.isFinite(h) ? Math.round(h * 1000) : -1), 16777619);
    if (!Number.isFinite(h)) { missing++; continue; }
    // BAG records the exterior. A stacked part underneath another roof has no survey hit here.
    if (!ref || siblings.some(s => s !== roof && s(x, z) > h + 0.001)) continue;
    const target = ref.height(x, z);
    if (target !== undefined && Number.isFinite(target)) { sum += Math.abs(h - target); samples++; }
  }
  return { fingerprint, samples, maeM: samples ? sum * CITY_UNIT / samples : null, uncovered: inside ? missing / inside : 1,
    outside: outside / Math.max(1, inside) };
}

function collapsed([a, b, c]: Triangle): boolean {
  const [x, y, z] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], [u, v, w] = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  return !(Math.hypot(y * w - v * z, z * u - x * w, x * v - y * u) > 1e-8);
}

interface Edge { a: Point3; b: Point3; count: number; sign: number; slope: boolean }

// Adapt val3dity 302, 303, 307 to an open-bottom, party-wall culled render mesh. Check visible
// interior boundaries on both sides: T-junctions and hidden underlays are not holes.
export function inspectMesh(b: MapBuilding, flats: Float32Array, walls: Float32Array, bespoke = false) {
  const edges = new Map<string, Edge>(), slopes: Triangle[] = [], sides: Triangle[] = [];
  let roofDegenerate = 0, wallDegenerate = 0, inverted = 0, nonManifold = 0, openM = 0;
  const key = (p: Point3): string => p.map(n => Math.round(n * 10000)).join(",");
  for (const data of [flats, walls]) {
    const wall = data === walls, stride = wall ? 10 : 6;
    for (let i = 0; i < data.length; i += stride * 3) {
      const tri: Triangle = [vertex(data, i), vertex(data, i + stride), vertex(data, i + stride * 2)];
      // Room interiors and hull bands are separate from the exterior shell.
      if (!wall && !bespoke && (data[i + 5]! < -3 || (b.use === "houseboat" && tri.every(p => p[1] <= GROUND_Y)))) continue;
      if (collapsed(tri)) { if (wall) wallDegenerate++; else roofDegenerate++; continue; }
      const area = cross(...tri), slope = !wall && Math.abs(area) > 1e-8;
      // A raised roof piece's side may be a facade (raisedSide): any upright face closes a step.
      if (slope) slopes.push(tri);
      else sides.push(tri);
      if (slope && !bespoke && area < -1e-6) inverted++;
      const keys = tri.map(key);
      for (let j = 0; j < 3; j++) {
        const k = (j + 1) % 3, p = keys[j]!, q = keys[k]!;
        if (p === q) continue;
        const id = p < q ? p + "/" + q : q + "/" + p, sign = p < q ? 1 : -1;
        const edge = edges.get(id);
        if (edge) { edge.count++; edge.sign += sign; }
        else edges.set(id, { a: tri[j]!, b: tri[k]!, sign, count: 1, slope });
      }
    }
  }
  const roof = surface(slopes);
  for (const edge of edges.values()) {
    if (edge.count > 2) nonManifold++;
    if (edge.count === 2 && edge.sign) inverted++;
    if (edge.count !== 1 || !edge.slope || bespoke) continue;
    const { a, b: end } = edge, dx = end[0] - a[0], dz = end[2] - a[2], len = Math.hypot(dx, dz);
    if (len < 0.04) continue;
    const nx = -dz / len * 0.002, nz = dx / len * 0.002;
    const cuts = Math.min(32, Math.ceil(len / 0.2));
    for (let i = 0; i < cuts; i++) {
      const t = (i + 0.5) / cuts, x = a[0] + dx * t, z = a[2] + dz * t, y = a[1] + (end[1] - a[1]) * t;
      if (!inFootprint([x + nx, z + nz], b.rings) || !inFootprint([x - nx, z - nz], b.rings)) continue;
      const left = roof(x + nx, z + nz), right = roof(x - nx, z - nz);
      if (Math.abs(Math.max(left, right) - y) > 0.04 || Math.abs(left - right) < 0.05) continue;
      const spans = sides.flatMap(face => {
        const hit = verticalSlice(face, [x, z]);
        return hit ? [hit] : [];
      });
      if (reach(spans, Math.min(left, right)) < y - 0.04) openM += len / cuts * CITY_UNIT;
    }
  }
  return { slopes, roof, metrics: { roofDegenerate, wallDegenerate, inverted, nonManifold, openM } };
}

// Intersect a vertical triangle with the plumb line at p. The union of the two halves gives the wall interval.
export function verticalSlice(face: Triangle, p: Point2): [number, number] | undefined {
  let low = Infinity, high = -Infinity;
  for (let j = 0; j < 3; j++) {
    const a = face[j]!, b = face[(j + 1) % 3]!;
    if (a[0] === b[0] && a[2] === b[2]) continue;
    const { distance, t } = projectOnSegment(p, ground(a), ground(b));
    if (distance > 0.0002) continue;
    const y = a[1] + (b[1] - a[1]) * t;
    low = Math.min(low, y); high = Math.max(high, y);
  }
  return high >= low ? [low, high] : undefined;
}

export function reach(spans: [number, number][], start: number): number {
  let top = start;
  for (const [lo, hi] of spans.sort((a, b) => a[0] - b[0])) if (lo <= top + 0.04) top = Math.max(top, hi);
  return top;
}
