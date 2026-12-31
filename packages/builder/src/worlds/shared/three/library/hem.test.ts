import { describe, expect, it } from "vitest";
import { loadPeopleFile } from "./files-node.ts";
import { readNear, type NearBody } from "./pack.ts";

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
  it("give a toga a round neck, standing and seated", async () => {
    for (let n = 1; n <= 12; n++) {
      const body = await readNear((await loadPeopleFile(`roman-toga-${n}`))!);
      for (const { places, span: [low, reach] } of [body, body.seat!]) {
        const at = (i: number): number[] => [0, 1, 2].map((k) => low + places[i * 4 + k]! * reach / 65535), key = (i: number): string => places.slice(i * 4, i * 4 + 3).join();
        const edges = new Map<string, [number, number, number]>();
        for (let t = 0; t < body.solid; t += 3) for (let k = 0; k < 3; k++) { const a = body.index[t + k]!, b = body.index[t + (k + 1) % 3]!, id = [key(a), key(b)].sort().join("|"); edges.set(id, [a, b, (edges.get(id)?.[2] ?? 0) + 1]); }
        // The open edge in front of the neck: cut in short pieces, no long straight ones that meet in a corner.
        const front = [...edges.values()].filter(([a, b, count]) => { const p = at(a), q = at(b); return count === 1 && a !== b && Math.min(p[2]!, q[2]!) > (places === body.places ? .06 : -9) && [a, b].every((i) => { const x = low0(body, i); return x[1]! > 1.415 && x[1]! < 1.47 && Math.abs(x[0]!) < .07 && x[2]! > .06; }); });
        expect(front.length, `roman-toga-${n}`).toBeGreaterThan(7);
        expect(Math.max(...front.map(([a, b]) => Math.hypot(...at(a).map((v, k) => v - at(b)[k]!)))), `roman-toga-${n}: a long straight piece`).toBeLessThan(.02);
      }
    }
  });
  it("keep the skin inside the collar of a toga", async () => {
    for (let n = 1; n <= 12; n++) {
      const body = await readNear((await loadPeopleFile(`roman-toga-${n}`))!), ids = new Map<string, number>(), part: number[] = [];
      const point = Array.from({ length: body.places.length / 4 }, (_, i) => { const key = body.places.slice(i * 4, i * 4 + 3).join(); if (!ids.has(key)) { ids.set(key, part.length); part.push(part.length); } return ids.get(key)!; });
      const root = (i: number): number => { while (part[i] !== i) i = part[i] = part[part[i]!]!; return i; };
      const open = new Map<string, number>();
      for (let t = 0; t < body.solid; t += 3) for (let k = 0; k < 3; k++) { const a = body.index[t + k]!, b = body.index[t + (k + 1) % 3]!, id = [point[a]!, point[b]!].sort((x, y) => x - y).join(); part[root(point[a]!)] = root(point[b]!); open.set(id, open.has(id) ? -1 : a); }
      const stands = Array.from({ length: point.length }, (_, i) => low0(body, i)), near = (i: number): boolean => Math.abs(stands[i]![0]!) < .16 && Math.abs(stands[i]![2]!) < .16;
      const ring = [...open.values()].filter((i) => i >= 0 && near(i) && stands[i]![1]! > 1.415 && stands[i]![1]! < 1.5 && stands[i]![1]! > 0), cloth = root(point[ring.find((i) => stands[i]![2]! > .08)!]!), edge = ring.filter((i) => root(point[i]!) === cloth);
      const mid = [0, 1, 2].map((k) => edge.reduce((sum, i) => sum + stands[i]![k]!, 0) / edge.length), far = (i: number): number => Math.hypot(stands[i]![0]! - mid[0]!, stands[i]![2]! - mid[2]!);
      const skin = stands.map((_, i) => i).filter((i) => near(i) && stands[i]![1]! > 1.36 && stands[i]![1]! < mid[1]! && root(point[i]!) !== cloth);
      expect(edge.length, `roman-toga-${n}`).toBeGreaterThan(30); expect(skin.length).toBeGreaterThan(10);
      expect(Math.max(...skin.map(far)), `roman-toga-${n}: skin outside the cloth`).toBeLessThan(Math.max(...edge.map(far)) + .015);
      // Just over the edge of the cloth the neck reaches it all round.
      const turn = (i: number): number => Math.atan2(stands[i]![0]! - mid[0]!, stands[i]![2]! - mid[2]!), cut = (i: number): number => edge.reduce((best, j) => Math.abs(turn(j) - turn(i)) < Math.abs(turn(best) - turn(i)) ? j : best);
      const band = stands.map((_, i) => i).filter((i) => near(i) && root(point[i]!) !== cloth && far(i) > .03 && stands[i]![1]! - stands[cut(i)]![1]! > .002 && stands[i]![1]! - stands[cut(i)]![1]! < .02);
      expect(Math.max(0, ...band.map((i) => far(cut(i)) - far(i))), `roman-toga-${n}: a notch between the neck and the cloth`).toBeLessThan(.01);
      // The inside of the collar looks at the ground, so it lies in shade beside the neck.
      expect(stands.filter(([, y], i) => near(i) && y! > 1.38 && y! < 1.52 && body.normals[i * 4 + 1]! < -125).length, `roman-toga-${n}: the inside of the collar`).toBeGreaterThan(60);
    }
  });
});
/** Where a corner is on the standing body. */
function low0({ places, span: [low, reach] }: NearBody, i: number): number[] { return [0, 1, 2].map((k) => low + places[i * 4 + k]! * reach / 65535); }
