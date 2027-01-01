// Skin that clothes cover stays under them: where it stands out, it looks like a loose piece of another colour.
import { beforeAll, describe, expect, it } from "vitest";
import { loadPeopleFile } from "./files-node.ts";
import { BONES, FRAMES_ACROSS, MOTION_WIDTH, readNear, readPeople, type PeopleData } from "./pack.ts";

let romans: PeopleData;
beforeAll(async () => { romans = await readPeople((await loadPeopleFile("romans"))!); });

type Three = [number, number, number];
const less = (a: Three, b: Three): Three => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a: Three, b: Three): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: Three, b: Three): Three => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const CELL = .03, SPOT = .006;

/** Square centimetres of skin that stands out in some frames of motions: skin with cloth over it or just under it as the
 *  body is made, arms away from it, and cloth up to 2 cm under it and none over it in the frame. */
async function standsOut(id: string, acts: readonly (readonly [act: string, at: number])[]): Promise<number[]> {
  const body = await readNear((await loadPeopleFile(id))!), { joints, weights, index, solid, seat } = body, person = romans.persons.find((p) => p.id === id)!;
  const made = ({ places, span: [low, reach] }: Pick<typeof body, "places" | "span">, i: number): Three => [0, 1, 2].map((k) => low + places[i * 4 + k]! * reach / 65535) as Three;
  const posed = (act: string, at: number) => (i: number): Three => {
    const frame = person.clips[act]![0] + at, p = made(["sit", "lean", "clap", "raise"].includes(act) && seat || body, i), out: Three = [0, 0, 0];
    for (let k = 0; k < 4; k++) {
      const w = weights[i * 4 + k]! / 255; if (!w) continue;
      const from = Math.floor(frame / FRAMES_ACROSS) * MOTION_WIDTH * 4 + ((frame % FRAMES_ACROSS) * BONES + (joints[i * 4 + k]! & 127)) * 8, q = [...romans.motion.subarray(from, from + 8)].map((v) => v / 32767), l = Math.hypot(q[0]!, q[1]!, q[2]!, q[3]!), v = [q[0]! / l, q[1]! / l, q[2]! / l] as Three, t = cross(v, p), u = cross(v, t);
      for (let r = 0; r < 3; r++) out[r]! += w * (p[r]! + 2 * (q[3]! / l * t[r]! + u[r]!) + q[4 + r]! * 4);
    }
    return out;
  };
  // Skin and clothes are pieces of their own. The clothes are the largest piece without a hand.
  const count = body.places.length / 4, root = new Int32Array(count).map((_, i) => i), find = (i: number): number => { while (root[i] !== i) i = root[i] = root[root[i]!]!; return i; }, met = new Map<string, number>();
  for (let i = 0; i < count; i++) { const key = body.places.slice(i * 4, i * 4 + 3).join(), same = met.get(key); if (same === undefined) met.set(key, i); else root[find(i)] = find(same); }
  for (let t = 0; t < solid; t += 3) { root[find(index[t]!)] = find(index[t + 1]!); root[find(index[t + 1]!)] = find(index[t + 2]!); }
  const main = (i: number): number => { let k = 0; for (let n = 1; n < 4; n++) if (weights[i * 4 + n]! > weights[i * 4 + k]!) k = n; return joints[i * 4 + k]! & 127; }, from = (i: number, bone: number, end: number): boolean => { const b = main(i); return b >= bone && b < end || b >= bone + 26 && b < end + 26; }, hand = (i: number): boolean => from(i, 14, 30), arm = (i: number): boolean => from(i, 10, 30);
  const hands = new Set<number>(), size = new Map<number, number>();
  for (let t = 0; t < solid; t += 3) { const r = find(index[t]!); size.set(r, (size.get(r) ?? 0) + 1); if (hand(index[t]!)) hands.add(r); }
  const cloth = [...size].filter(([r]) => !hands.has(r)).sort((a, b) => b[1] - a[1])[0]![0];
  /** The corners of one shape, and whether cloth that looks the same way as the skin lies between `near` and `far` along the way out. */
  const shape = (corner: (i: number) => Three): { X: Three[]; meets(p: Three, n: Three, near: number, far: number): boolean } => {
    const X = Array.from({ length: count }, (_, i) => corner(i)), grid = new Map<string, number[]>(), cell = (p: Three): number[] => p.map((v) => Math.floor(v / CELL));
    for (let t = 0; t < solid; t += 3) if (find(index[t]!) === cloth) {
      const c = [0, 1, 2].map((k) => X[index[t + k]!]!), [a, b] = [Math.min, Math.max].map((most) => cell([0, 1, 2].map((k) => most(...c.map((p) => p[k]!))) as Three)) as [number[], number[]];
      for (let x = a[0]!; x <= b[0]!; x++) for (let y = a[1]!; y <= b[1]!; y++) for (let z = a[2]!; z <= b[2]!; z++) { const key = `${x},${y},${z}`; if (!grid.has(key)) grid.set(key, []); grid.get(key)!.push(t); }
    }
    return { X, meets(p, n, near, far) {
      const seen = new Set<number>();
      for (let s = near; s <= far + 1e-9; s += CELL / 3) for (const t of grid.get(cell([p[0] + n[0] * s, p[1] + n[1] * s, p[2] + n[2] * s]).join()) ?? []) {
        if (seen.has(t)) continue; seen.add(t);
        const a = X[index[t]!]!, e = less(X[index[t + 1]!]!, a), f = less(X[index[t + 2]!]!, a), m = cross(e, f), d = dot(m, n); if (d <= .2 * Math.hypot(...m)) continue;
        const o = less(p, a), h = -dot(m, o) / d, q = cross(o, n), u = dot(f, q) / -d, v = -dot(e, q) / -d;
        if (u >= 0 && v >= 0 && u + v <= 1 && h >= near && h <= far) return true;
      }
      return false;
    } };
  };
  const rest = shape((i) => made(body, i)), poses = acts.map(([act, at]) => shape(posed(act, at))), area = acts.map(() => 0);
  const face = (X: readonly Three[], t: number): { a: Three; e: Three; f: Three; n: Three; twice: number } => { const a = X[index[t]!]!, e = less(X[index[t + 1]!]!, a), f = less(X[index[t + 2]!]!, a), m = cross(e, f), twice = Math.hypot(...m); return { a, e, f, n: m.map((v) => v / Math.max(twice, 1e-12)) as Three, twice }; };
  for (let t = 0; t < solid; t += 3) {
    // An arm comes out of a wide sleeve by itself.
    if (!hands.has(find(index[t]!)) || [0, 1, 2].every((k) => arm(index[t + k]!))) continue;
    const still = face(rest.X, t), k = Math.max(1, Math.ceil(still.twice / 2 / SPOT ** 2)), moved = poses.map(({ X }) => face(X, t));
    for (let i = 0; i < k; i++) {
      const s = Math.sqrt((i + .5) / k), w = (i * .6180339887 + .5) % 1, place = ({ a, e, f }: typeof still): Three => a.map((c, j) => c + e[j]! * s * (1 - w) + f[j]! * s * w) as Three;
      if (rest.meets(place(still), still.n, -.02, .05)) moved.forEach((m, j) => { const p = place(m), { meets } = poses[j]!; if (meets(p, m.n, -.02, -.0005) && !meets(p, m.n, -.0005, .05)) area[j]! += m.twice / 2 / k * 1e4; });
    }
  }
  return area;
}

describe("skin under the clothes", () => {
  it("does not stand out of a tunic or a dress, seated, standing or walking", { timeout: 60_000 }, async () => {
    const acts = [["sit", 3], ["lean", 5], ["clap", 4], ["raise", 6], ["stand", 2], ["walk", 13]] as const;
    for (const { id } of romans.persons.filter((p) => /dress|belted|work|elder/.test(p.id))) {
      const areas = await standsOut(id, acts);
      expect.soft(areas.reduce((sum, v) => sum + v), `${id}: square centimetres in ${acts.map(([act], i) => `${act} ${areas[i]!.toFixed(1)}`).join(", ")}`).toBeLessThan(5.5);
    }
  });
});
