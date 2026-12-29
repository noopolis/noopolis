// The sheets of a car model taken apart for bending (street-car-crash.ts): corners as plain lists, triangles cut along
// straight planes, long edges halved. Two triangles that share an edge are cut at the same place, so no gap opens.
import type { BufferGeometry } from "three";
import type { CarCut } from "../layout/index.ts";

/** The corners of a model as plain lists; `index` has four numbers a triangle: its corners and the sheet it belongs to. */
export interface Corners { position: number[]; normal: number[]; part: number[]; light: number[] | null; index: number[] }

export function cornersOf(geometry: BufferGeometry): Corners {
  const at = (name: string): number[] => Array.from(geometry.getAttribute(name).array), from = geometry.getIndex()!.array, index: number[] = [];
  for (let i = 0; i < from.length; i += 3) index.push(from[i]!, from[i + 1]!, from[i + 2]!, 0);
  return { position: at("position"), normal: at("normal"), part: at("carPart"), light: geometry.hasAttribute("carLight") ? at("carLight") : null, index };
}

/** A new corner on the edge from `a` to `b`. */
function between(c: Corners, a: number, b: number, t: number): number {
  const mix = (list: number[], size: number): void => { for (let i = 0; i < size; i++) list.push(list[a * size + i]! + (list[b * size + i]! - list[a * size + i]!) * t); };
  mix(c.position, 3); mix(c.normal, 4); if (c.light) mix(c.light, 4);
  c.part.push(c.part[a]!);
  return c.part.length - 1;
}

/** Cuts the triangles of `among` (each by the place of the first of its four numbers) along a plane; `among` gets the new ones. */
export function cutAlong(c: Corners, [a, b, d, e]: CarCut, among: number[], takes?: (triangle: number) => boolean): void {
  const { position, index } = c, made = new Map<number, number>(), size = position.length, end = among.length;
  const off = (v: number): number => { const s = a * position[v * 3]! + b * position[v * 3 + 1]! + d * position[v * 3 + 2]! - e; return Math.abs(s) < 4e-4 ? 0 : s; };
  for (let n = 0; n < end; n++) {
    const i = among[n]!, s0 = off(index[i]!), s1 = off(index[i + 1]!), s2 = off(index[i + 2]!);
    if (s0 >= 0 && s1 >= 0 && s2 >= 0 || s0 <= 0 && s1 <= 0 && s2 <= 0 || takes && !takes(i)) continue;
    const v = [index[i]!, index[i + 1]!, index[i + 2]!], s = [s0, s1, s2];
    const sheet = index[i + 3]!, cross = (p: number, q: number): number => {
      const [lo, hi] = v[p]! < v[q]! ? [p, q] : [q, p], key = v[lo]! * size + v[hi]!, known = made.get(key);
      if (known !== undefined) return known;
      const corner = between(c, v[lo]!, v[hi]!, s[lo]! / (s[lo]! - s[hi]!));
      made.set(key, corner);
      return corner;
    };
    // Turned so that the first corner stands alone on its side, or on the plane itself.
    const zero = s.indexOf(0), alone = zero >= 0 ? zero : [0, 1, 2].find((k) => s[k]! * s[(k + 1) % 3]! < 0 && s[k]! * s[(k + 2) % 3]! < 0)!, [p, q, r] = [alone, (alone + 1) % 3, (alone + 2) % 3] as const;
    if (zero >= 0) { const m = cross(q, r); index[i] = v[p]!; index[i + 1] = v[q]!; index[i + 2] = m; among.push(index.length); index.push(v[p]!, m, v[r]!, sheet); continue; }
    const m = cross(p, q), o = cross(p, r);
    index[i] = v[p]!; index[i + 1] = m; index[i + 2] = o;
    among.push(index.length, index.length + 4);
    index.push(m, v[q]!, v[r]!, sheet, m, v[r]!, o, sheet);
  }
}

/** Halves edges longer than `fine` (m) of the triangles whose sheet `moves`, `passes` times at most. */
export function halve(c: Corners, fine: number, passes: number, moves: (sheet: number) => boolean): void {
  const { position } = c, long = (a: number, b: number): boolean => Math.hypot(position[a * 3]! - position[b * 3]!, position[a * 3 + 1]! - position[b * 3 + 1]!, position[a * 3 + 2]! - position[b * 3 + 2]!) > fine;
  for (let pass = 0; pass < passes; pass++) {
    const halves = new Map<number, number>(), size = position.length, out: number[] = [], half = (a: number, b: number): number => {
      const key = Math.min(a, b) * size + Math.max(a, b);
      let known = halves.get(key);
      if (known === undefined) halves.set(key, known = between(c, Math.min(a, b), Math.max(a, b), .5));
      return known;
    };
    for (let i = 0; i < c.index.length; i += 4) {
      const v = [c.index[i]!, c.index[i + 1]!, c.index[i + 2]!] as const, sheet = c.index[i + 3]!, cut = moves(sheet) ? [long(v[0], v[1]), long(v[1], v[2]), long(v[2], v[0])] : [], many = cut.filter(Boolean).length;
      if (!many) { out.push(...v, sheet); continue; }
      // Turned so that the first edge is cut, and with two cuts the last one is not.
      const turn = many === 1 ? cut.indexOf(true) : many === 2 ? (cut.indexOf(false) + 1) % 3 : 0, [a, b, d] = [v[turn]!, v[(turn + 1) % 3]!, v[(turn + 2) % 3]!], ab = half(a, b);
      if (many === 1) { out.push(a, ab, d, sheet, ab, b, d, sheet); continue; }
      const bd = half(b, d);
      if (many === 2) { out.push(ab, b, bd, sheet, a, ab, bd, sheet, a, bd, d, sheet); continue; }
      const da = half(d, a);
      out.push(a, ab, da, sheet, ab, b, bd, sheet, da, bd, d, sheet, ab, bd, da, sheet);
    }
    c.index = out;
    if (!halves.size) return;
  }
}
