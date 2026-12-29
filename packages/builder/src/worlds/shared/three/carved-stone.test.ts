// Carved stones: what is modelled in code looks outward, a file of stones comes back as it was made, and sizes hold their line.
import { gzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { StoneMesh, type StoneArrays } from "./carved-stone-mesh.ts";
import { openStonePack } from "./carved-stone-pack.ts";
import { levelOf } from "./carved-stone.ts";

/** Six times the volume a closed body holds; positive when all its triangles look outward. */
const volume = ({ position: p, index }: StoneArrays): number => {
  let sum = 0;
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [index[i]! * 3, index[i + 1]! * 3, index[i + 2]! * 3] as [number, number, number];
    sum += p[a]! * (p[b + 1]! * p[c + 2]! - p[b + 2]! * p[c + 1]!) + p[a + 1]! * (p[b + 2]! * p[c]! - p[b]! * p[c + 2]!) + p[a + 2]! * (p[b]! * p[c + 1]! - p[b + 1]! * p[c]!);
  }
  return sum / 6;
};
const alike = ({ position: p, normal: n, index }: StoneArrays): boolean => {
  for (let i = 0; i < index.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => index[i + k]!) as [number, number, number], e = (v: number, k: number): number => p[v * 3 + k]! - p[a * 3 + k]!;
    const flat = [e(b, 1) * e(c, 2) - e(b, 2) * e(c, 1), e(b, 2) * e(c, 0) - e(b, 0) * e(c, 2), e(b, 0) * e(c, 1) - e(b, 1) * e(c, 0)];
    if (flat.reduce((s, v, k) => s + v * n[a * 4 + k]!, 0) < -1e-9) return false;
  }
  return true;
};

describe("the modeller", () => {
  it("turns boxes, turned bodies and mouldings with their fronts out", () => {
    const box = new StoneMesh(), jar = new StoneMesh(), bar = new StoneMesh(), finish = { kind: "marble" } as const;
    box.box([0, 0, 0], [1, 2, 3], finish);
    expect(volume(box.arrays())).toBeCloseTo(6, 5);
    jar.turned([[0, 0], [1, 0], [1, 0], [1, 2], [1, 2], [0, 2]], 64, finish);
    expect(volume(jar.arrays())).toBeCloseTo(Math.PI * 2, 1); expect(alike(jar.arrays())).toBe(true);
    // A bar of 1 by 1, its section against the clock, drawn along x.
    bar.moulding([[0, 0], [1, 0], [1, 1], [0, 1]], [0, 2].map((x) => (a: number, b: number) => [x, b, -a] as const), finish, true);
    expect(alike(bar.arrays())).toBe(true); expect(bar.triangles).toBe(8);
  });
});

it("a file of stones comes back with its copies turned and mirrored", async () => {
  // One corner trio a metre before the middle, once as it is and once mirrored, at a quarter turn.
  const corners = [[0, -1, 0], [.5, -1, 0], [0, -1, .5]].map(([x, y, z]) => [x! * 8192, y! * 8192, z! * 8192, 0, -42, 0, 50]), steps: number[] = [];
  for (let c = 0; c < 7; c++) corners.forEach((row, i) => steps.push(row[c]! - (i ? corners[i - 1]![c]! : 0)));
  const split = (a: readonly number[]): number[] => [...a.map((v) => v & 255), ...a.map((v) => (v >> 8) & 255)], body = [...split(steps), ...split([0, 0, 0])];
  const withHead = (list: object, ...rest: readonly Uint8Array[]): Uint8Array<ArrayBuffer> => { const head = new TextEncoder().encode(JSON.stringify(list)), out = new Uint8Array(4 + head.length + rest.reduce((n, r) => n + r.length, 0)); new DataView(out.buffer).setUint32(0, head.length, true); let at = 4; for (const part of [head, ...rest]) { out.set(part, at); at += part.length; } return out; };
  const shapes = gzipSync(new Uint8Array(body));
  const { one } = await openStonePack(withHead({ units: [8192, 42, 63, 8191], stones: { one: { down: [], shapes: [0, shapes.length], levels: [[[0, 3, 1, [0, Math.PI / 2], 1, 0]]] } } }, new Uint8Array(shapes))), { position, normal, index } = one!.levels[0]!.arrays;
  expect(index).toHaveLength(12); expect(alike(one!.levels[0]!.arrays)).toBe(true);
  expect([...position.slice(0, 9)]).toEqual([0, 0, 1, .5, 0, 1, 0, .5, 1]);
  expect([...position.slice(9, 18)].map((v) => v + 0)).toEqual([0, 0, 1, -.5, 0, 1, 0, .5, 1]);
  expect([...normal.slice(0, 3)]).toEqual([0, 0, 127]); expect(normal[6 * 4]).toBe(127);
  expect(position[18]).toBeCloseTo(1, 5);
});

it("a stone keeps its size a little past the line where others change", () => {
  expect(levelOf(300, [200, 50, 0], 3)).toBe(0); expect(levelOf(190, [200, 50, 0], 3)).toBe(1); expect(levelOf(190, [200, 50, 0], 0)).toBe(0); expect(levelOf(10, [200, 50, 0], 1)).toBe(2);
});
