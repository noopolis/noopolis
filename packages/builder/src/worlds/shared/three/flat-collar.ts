// Where a collar stands around the neck of a library body. Its colour can be that of skin, its shape can not.
import type { FaceMesh } from "./flat-pieces.ts";
import { throatOf } from "./flat-night.ts";
import type { ResidentMetrics } from "./library/near.ts";

/** How far from the throat a collar reaches down and up, and how far it stands off the skin at least. */
const DOWN = .1, UP = .08, OFF = .004;

/** The corners that lie outside another surface, seen from the middle of the neck: flaps, collars, hoods, long hair. */
export function overNeck({ places, index, kind }: FaceMesh, m: ResidentMetrics): Set<number> {
  const { hollow } = throatOf(m), low = hollow - DOWN, high = hollow + UP, mid = -.01 * m.ratio;
  const near: { a: number; b: number; c: number; y0: number; y1: number }[] = [], corners = new Set<number>(), over = new Set<number>();
  for (let t = 0; t < index.length; t += 3) {
    const three = [index[t]!, index[t + 1]!, index[t + 2]!] as const, y = three.map((i) => places[i * 3 + 1]!);
    if (three.some((i) => kind(i) !== 0 || Math.abs(places[i * 3]!) > .2) || Math.max(...y) < low || Math.min(...y) > high) continue;
    near.push({ a: three[0] * 3, b: three[1] * 3, c: three[2] * 3, y0: Math.min(...y), y1: Math.max(...y) });
    for (const [k, i] of three.entries()) if (y[k]! > low && y[k]! < high) corners.add(i);
  }
  for (const i of corners) {
    const x = places[i * 3]!, y = places[i * 3 + 1]!, z = places[i * 3 + 2]! - mid, far = Math.hypot(x, z), dx = x / far, dz = z / far;
    const side = (k: number) => places[k]! * dz - (places[k + 2]! - mid) * dx, out = (k: number) => places[k]! * dx + (places[k + 2]! - mid) * dz;
    for (const { a, b, c, y0, y1 } of near) {
      if (y < y0 || y > y1) continue;
      // Seen along the ray the triangle is flat: is the ray inside, and how far out?
      const as = side(a), bs = side(b), cs = side(c), au = places[a + 1]! - y, bu = places[b + 1]! - y, cu = places[c + 1]! - y;
      const u = bs * cu - cs * bu, v = cs * au - as * cu, w = as * bu - bs * au, all = u + v + w;
      if (!all || u * all < 0 || v * all < 0 || w * all < 0) continue;
      const at = (out(a) * u + out(b) * v + out(c) * w) / all;
      if (at > 0 && at < far - OFF) { over.add(i); break; }
    }
  }
  return over;
}
