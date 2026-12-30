import { readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { sitsIn, sitting, sizeOf, type Shown } from "./figure.ts";
import { loadPeopleFile } from "./files-node.ts";
import { BONES, FRAMES_ACROSS, cornerOf, laySeats, MOTION_WIDTH, readNear, readPeople, type LibraryPerson, type PeopleData, type Range } from "./pack.ts";

let romans: PeopleData;
beforeAll(async () => { romans = await readPeople((await loadPeopleFile("romans"))!); });
const shown = (sits: number): Shown => ({ a: 0, b: 0, mix: 0, hand: undefined, back: undefined, sits });

/** A corner of the far shape where the body holds it in a frame, metres. */
function placeIn({ shape, motion, span }: PeopleData, [own, c]: readonly [number, number], frame: number): [number, number, number] {
  const far = (v: number): number => v / 65535 * span[1] + span[0], p = [far(shape[own]! & 65535), far(shape[own]! >>> 16), far(shape[own + 1]! & 65535)] as const, out: [number, number, number] = [0, 0, 0];
  for (let k = 0; k < 4; k++) {
    const weight = (shape[c + 4]! >>> 8 * k & 255) / 255, bone = shape[c + 3]! >>> 8 * k & 255;
    if (!weight) continue;
    const at = Math.floor(frame / FRAMES_ACROSS) * MOTION_WIDTH * 4 + (frame % FRAMES_ACROSS) * BONES * 8 + bone * 8, q = [0, 1, 2, 3].map((i) => motion[at + i]!), long = Math.hypot(...q), [x, y, z, w] = q.map((v) => v / long) as [number, number, number, number];
    const t = [2 * (y * p[2] - z * p[1]), 2 * (z * p[0] - x * p[2]), 2 * (x * p[1] - y * p[0])] as const, turned = [p[0] + w * t[0] + y * t[2] - z * t[1], p[1] + w * t[1] + z * t[0] - x * t[2], p[2] + w * t[2] + x * t[1] - y * t[0]] as const;
    for (let i = 0; i < 3; i++) out[i]! += weight * (turned[i]! + motion[at + 4 + i]! / 32767 * 4);
  }
  return out;
}

describe("clothes on a seat", () => {
  it("are those of the seat while somebody sits, and run into the standing ones on the way up", () => {
    for (const act of ["sit", "lean", "clap", "raise"] as const) expect(sitsIn(act, 0)).toBe(1);
    for (const act of ["stand", "walk", "ride"] as const) expect(sitsIn(act, 0)).toBe(0);
    expect([0, .5, 1].map((up) => sitsIn("rise", up))).toEqual([1, .5, 0]);
    expect(sitting(shown(1), shown(0), .25)).toBe(.75);
    expect(sitting(shown(1), shown(1), .25)).toBe(1);
  });
  it("change the far shape halfway up, and only for who has them", () => {
    const levels = [[0, 9], [9, 6], [15, 3], [18, 3]] as unknown as LibraryPerson["levels"], seats = [[21, 9], [30, 6], [36, 3], [39, 3]] as unknown as LibraryPerson["levels"];
    expect(sizeOf({ levels, seats } as LibraryPerson, 1, 1)).toEqual([30, 6]);
    expect(sizeOf({ levels, seats } as LibraryPerson, 1, .5)).toEqual([9, 6]);
    expect(sizeOf({ levels } as LibraryPerson, 1, 1)).toEqual([9, 6]);
  });
  it("move each distinct place once, wherever its corners are", () => {
    // Four corners of one size, the first and the third at the same place.
    const shape = new Uint32Array(4 * 8), one: Range = [0, 4], none: Range = [0, 0];
    [[100, 200, 300], [1000, 65535, 0], [100, 200, 300], [5, 6, 7]].forEach(([x, y, z], i) => shape.set([(x! | y! << 16) >>> 0, z! | 9 << 16, 70 + i, 3], i * 8));
    const moves = [[1, 0, -1], [2, 1, 0], [-3, 0, 0], [4, 4, 4], [-4, -4, -4]].map((row) => [...row, ...row]), packed = new Uint8Array(60);
    moves.flatMap((row) => row.map((v, i) => { const d = v - (row[i - 1] ?? 0); return (d << 1 ^ d >> 31) & 65535; })).forEach((v, i) => { packed[i] = v & 255; packed[30 + i] = v >> 8; });
    const { shape: out, corners, persons } = laySeats(shape, 4, [{ id: "a", falls: 1, levels: [one, one, none, none] } as unknown as LibraryPerson, { id: "b", levels: [one, none, none, none] } as unknown as LibraryPerson], packed);
    const at = (sits: boolean, i: number) => cornerOf({ shape: out }, sits ? persons[0]!.seats![0][0] : 0, i), place = (sits: boolean) => (i: number) => { const [c] = at(sits, i); return [out[c]! & 65535, out[c]! >>> 16, out[c + 1]! & 65535]; }, turned = at(true, 0)[0] + 1;
    expect(corners).toBe(10); // eight texels, three for the seated corners of the largest size, one left empty, eight for whole corners
    expect(persons[0]!.seats!.slice(0, 2)).toEqual([[-8, 4], [6, 4]]); expect(persons[1]!.seats).toBeUndefined();
    expect([0, 1, 2, 3].map(place(true))).toEqual([[116, 232, 252], [1000, 65535, 0], [116, 232, 252], [0, 6, 7]]);
    expect([out[turned]! << 8 >> 24, out[turned]! >> 24]).toEqual([32, -32]);
    expect([0, 1, 2, 3].map((i) => out[at(true, i)[1] + 2])).toEqual([70, 71, 72, 73]);
    // A small size is whole: the seated place in a corner that has all the rest too.
    expect([0, 1, 2, 3].map((i) => { const [c, rest] = cornerOf({ shape: out }, persons[0]!.seats![1][0], i); return [c - rest, out[c]! & 65535, out[c]! >>> 16, out[c + 1]! & 65535, out[c + 2]]; })).toEqual([[0, 116, 232, 252, 70], [0, 1000, 65535, 0, 71], [0, 116, 232, 252, 72], [0, 0, 6, 7, 73]]);
    expect([0, 1, 2, 3].map(place(false))).toEqual([[100, 200, 300], [1000, 65535, 0], [100, 200, 300], [5, 6, 7]]);
  });
  it("hang together in every size: no side of a triangle grows long on the seat, nothing is under the floor", () => {
    const falls = romans.persons.filter((p) => p.seats), { shape, span } = romans, far = (a: readonly number[], b: readonly number[]): number => Math.hypot(a[0]! - b[0]!, a[1]! - b[1]!, a[2]! - b[2]!);
    const rest = (c: number): number[] => [shape[c * 8]! & 65535, shape[c * 8]! >>> 16, shape[c * 8 + 1]! & 65535].map((v) => v / 65535 * span[1]);
    expect(falls.length).toBe(romans.persons.length);
    for (const p of falls) for (const [size, [first, count]] of p.seats!.entries()) {
      const at = Array.from({ length: count }, (_, i) => placeIn(romans, cornerOf(romans, first, i), p.clips["sit"]![0])), stood = p.levels[size]![0];
      const torn = at.filter((a, i) => { const j = i % 3 === 2 ? i - 2 : i + 1, was = far(rest(stood + i), rest(stood + j)); return far(a, at[j]!) > Math.max(was * 1.5, was + .06) + .05; });
      expect(torn.length, `${p.id} size ${size}`).toBe(0);
      expect(Math.min(...at.map(([, y]) => y)), p.id).toBeGreaterThan(-.06);
    }
  });
  it("come with the near body of everybody who has them far away", async () => {
    for (const { id, falls } of romans.persons) {
      const { seat, places, woven } = await readNear((await loadPeopleFile(id))!);
      expect(!!seat, id).toBe(!!falls);
      expect(woven, id).toBe(/toga|palla/.test(id)); // the hem of a tunic is a drawing and keeps it
      if (seat) expect(seat.places.length, id).toBe(places.length);
    }
    expect(readdirSync(join(import.meta.dirname, "files")).length).toBeGreaterThan(33);
  });
});
