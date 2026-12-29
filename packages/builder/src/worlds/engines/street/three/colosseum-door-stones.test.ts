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

it("lays the floor with thin joints of dust: 3 to 8 mm wide and at most 35 percent darker than the slabs", () => {
  const cut = slopeBeside(CUTTINGS[0]!), { position: p, look, index } = cuttingStone(cut, 0), at = (i: number): V => [p[i * 3]!, p[i * 3 + 1]!, p[i * 3 + 2]!];
  // The faces that lie under the line x = .11 of the landing, seen from above.
  const X = .11, faces = Array.from({ length: index.length / 3 }, (_, i) => [index[i * 3]!, index[i * 3 + 1]!, index[i * 3 + 2]!].map((k) => ({ p: at(k), light: look[k * 4 + 1]! / 255 }))).filter((f) => f.every((c) => Math.abs(c.p[1]) < .06 && c.p[2] < .06));
  const above = (z: number): { y: number; light: number } => faces.reduce((top, [a, b, c]) => {
    const [ux, uz, vx, vz, x, dz] = [b!.p[0] - a!.p[0], b!.p[2] - a!.p[2], c!.p[0] - a!.p[0], c!.p[2] - a!.p[2], X - a!.p[0], z - a!.p[2]], det = ux * vz - uz * vx;
    if (Math.abs(det) < 1e-9) return top;
    const s = (x * vz - dz * vx) / det, t = (ux * dz - uz * x) / det, y = a!.p[1] + s * (b!.p[1] - a!.p[1]) + t * (c!.p[1] - a!.p[1]);
    return s < 0 || t < 0 || s + t > 1 || y <= top.y ? top : { y, light: a!.light + s * (b!.light - a!.light) + t * (c!.light - a!.light) };
  }, { y: -9, light: 0 });
  const STEP = .00025, line = Array.from({ length: Math.floor((cut.deep - .2) / STEP) }, (_, i) => above(-.1 - i * STEP)), joints: { wide: number; dark: number }[] = [];
  for (let i = 40; i + 40 < line.length; i++) {
    const near = (line[i - 40]!.light + line[i + 40]!.light) / 2, dip = (k: number): boolean => line[k]!.light < near * .97;
    if (!dip(i)) continue;
    let end = i, least = 1;
    while (end < line.length && dip(end)) least = Math.min(least, line[end++]!.light);
    joints.push({ wide: (end - i) * STEP, dark: 1 - least / near });
    i = end + 40;
  }
  expect(joints.length).toBeGreaterThanOrEqual(4);
  for (const { wide, dark } of joints) { expect(wide).toBeGreaterThanOrEqual(.003); expect(wide).toBeLessThanOrEqual(.008); expect(dark).toBeLessThanOrEqual(.35); }
});
