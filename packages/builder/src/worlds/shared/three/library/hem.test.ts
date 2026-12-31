import { describe, expect, it } from "vitest";
import { loadPeopleFile } from "./files-node.ts";
import { readNear } from "./pack.ts";

describe("the cut edges of the clothes", () => {
  it("run in one curve round the neck and arms of a mantle, standing and seated", async () => {
    for (let n = 1; n <= 5; n++) {
      const { places, index, span, seat } = await readNear((await loadPeopleFile(`roman-palla-${n}`))!), ids = new Map<string, number>(), first: number[] = [];
      const point = Array.from({ length: places.length / 4 }, (_, i) => { const key = places.slice(i * 4, i * 4 + 3).join(); if (!ids.has(key)) { ids.set(key, first.length); first.push(i); } return ids.get(key)!; });
      const edges = new Map<string, number>(), beside = new Map<number, number[]>();
      for (let t = 0; t < index.length; t += 3) for (let k = 0; k < 3; k++) { const e = [point[index[t + k]!]!, point[index[t + (k + 1) % 3]!]!].sort((a, b) => a - b).join(); edges.set(e, (edges.get(e) ?? 0) + 1); }
      for (const [e, count] of edges) if (count === 1) { const [a, b] = e.split(",").map(Number) as [number, number]; if (a !== b) { beside.set(a, [...beside.get(a) ?? [], b]); beside.set(b, [...beside.get(b) ?? [], a]); } }
      for (const [of, [low, reach]] of [[places, span], [seat!.places, seat!.span]] as const) {
        const at = (i: number): number[] => [0, 1, 2].map((k) => low + of[first[i]! * 4 + k]! * reach / 65535);
        let neck = 0, sharp = 0;
        for (const [i, both] of beside) {
          const p = at(i);
          if (both.length !== 2 || p[1]! < 1.29 || p[1]! > 1.37 || Math.abs(p[0]!) > .11) continue;
          const [a, b] = both.map((j) => at(j).map((v, k) => v - p[k]!)) as [number[], number[]], turn = Math.acos(Math.max(-1, Math.min(1, -a.reduce((s, v, k) => s + v * b[k]!, 0) / Math.hypot(...a) / Math.hypot(...b))));
          neck++; if (turn > 1) sharp++;
        }
        expect(neck, `roman-palla-${n}`).toBeGreaterThan(15); // The three small patches under the fold have a few corners of their own.
        expect(sharp, `roman-palla-${n}: corners like the teeth of a saw`).toBeLessThan(12);
      }
    }
  });
});
