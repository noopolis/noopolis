// Kerb-line smoothness for the junction audit: where the upright kerb faces along a street turn sharply from one
// piece to the next, away from the junctions' own kerb returns.
import type { Point2 } from "../../../shared/layout/street-paths-graph.ts";
import { insideRing, type JunctionCores } from "./city-junction-cores.ts";

/** The joints between two kerb faces that turn more than `limitDeg`, outside every junction's outline and returns. */
export function kerbKinks(faces: readonly (readonly [Point2, Point2])[], cores: JunctionCores, limitDeg: number): Point2[] {
  const ends = new Map<string, number[]>(), keyOf = ([x, z]: Point2): string => `${Math.round(x * 500)},${Math.round(z * 500)}`;
  faces.forEach(([a, b], f) => {
    for (const p of [a, b]) {
      const k = keyOf(p), list = ends.get(k);
      if (list) list.push(f);
      else ends.set(k, [f]);
    }
  });
  // Faces joined end to end; a closed loop of four or fewer is a box standing on the street (a planter, a tree pit,
  // a bay divider), not a kerb line.
  const parent = faces.map((_, f) => f), root = (f: number): number => (parent[f] === f ? f : (parent[f] = root(parent[f]!)));
  for (const list of ends.values()) for (const f of list.slice(1)) parent[root(f)] = root(list[0]!);
  const size = new Map<number, number>(), open = new Set<number>();
  faces.forEach((_, f) => size.set(root(f), (size.get(root(f)) ?? 0) + 1));
  for (const list of ends.values()) if (list.length !== 2) open.add(root(list[0]!));
  const box = (f: number): boolean => !open.has(root(f)) && size.get(root(f))! <= 4;
  const limit = Math.cos((limitDeg * Math.PI) / 180), kinks: Point2[] = [];
  for (const list of ends.values()) {
    if (list.length !== 2 || box(list[0]!)) continue;
    const [f, g] = [faces[list[0]!]!, faces[list[1]!]!];
    // The shared end p, and the far ends of the two faces.
    const shared = keyOf(f[0]) === keyOf(g[0]) || keyOf(f[0]) === keyOf(g[1]) ? f[0] : f[1];
    const far = (face: readonly [Point2, Point2]): Point2 => (keyOf(face[0]) === keyOf(shared) ? face[1] : face[0]);
    const [p, a, b] = [shared, far(f), far(g)];
    const ux = p[0] - a[0], uz = p[1] - a[1], vx = b[0] - p[0], vz = b[1] - p[1];
    const lu = Math.hypot(ux, uz), lv = Math.hypot(vx, vz);
    if (lu < 0.05 || lv < 0.05 || (ux * vx + uz * vz) / (lu * lv) >= limit) continue;
    const near = cores.near(p[0] - 0.5, p[0] + 0.5, p[1] - 0.5, p[1] + 0.5);
    if (near.some((core) => insideRing(core.ring, p[0], p[1]) || core.zones.some((zone) => insideRing(zone, p[0], p[1])))) continue;
    kinks.push(p);
  }
  return kinks;
}
