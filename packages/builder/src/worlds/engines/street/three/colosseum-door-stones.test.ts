// The cuttings of the Colosseum in stone: whoever stands in one sees stone wherever he looks, and never through a joint.
import { expect, it } from "vitest";
import { CUTTINGS, slopeBeside } from "../layout/colosseum-stones.ts";
import { cuttingStone, type Fine } from "./colosseum-door-stones.ts";

type V = readonly [number, number, number];
const minus = (a: V, b: V): V => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: V, b: V): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V, b: V): V => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];

for (const fine of [0, 1, 2] as const satisfies readonly Fine[]) it(`shows no gap in floor or walls at fineness ${fine}`, () => {
  const cut = slopeBeside(CUTTINGS[0]!), { position: p, index } = cuttingStone(cut, fine), at = (i: number): V => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
  const faces = Array.from({ length: index.length / 3 }, (_, i) => { const a = at(index[i * 3]!); return { a, u: minus(at(index[i * 3 + 1]!), a), v: minus(at(index[i * 3 + 2]!), a) }; });
  /** Metres to the first face that looks at the eye. */
  const seen = (eye: V, way: V): number => Math.min(Infinity, ...faces.map(({ a, u, v }) => {
    const h = cross(way, v), det = dot(u, h);
    if (det < 1e-9) return Infinity;
    const s = minus(eye, a), x = dot(s, h) / det, q = cross(s, u), y = dot(way, q) / det, t = dot(v, q) / det;
    return x < 0 || y < 0 || x + y > 1 || t < 0 ? Infinity : t;
  }));
  const holes: string[] = [];
  for (let i = 0; i < 900; i++) {
    const s = (i * .7548776662) % 1, t = (i * .5698402910) % 1, z = -.02 - t * (cut.deep - .1), x = (s - .5) * 1.66;
    if (seen([x, 1, z], [0, -1, 0]) > 1.05) holes.push(`floor ${x.toFixed(3)} ${z.toFixed(3)}`);
    const side = i % 2 ? 1 : -1, back = -.95 - t * (cut.deep - 1.05), y = .04 + s * (cut.first - back * cut.rise + .5);
    if (seen([0, y, back], [side, 0, 0]) > .95) holes.push(`wall ${side} ${y.toFixed(3)} ${back.toFixed(3)}`);
  }
  expect(holes).toEqual([]);
});
