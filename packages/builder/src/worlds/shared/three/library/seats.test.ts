import { readdirSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { sitsIn, sitting, sizeOf, type Shown } from "./figure.ts";
import { loadPeopleFile } from "./files-node.ts";
import { BONES, FRAMES_ACROSS, cornerOf, laySeats, MOTION_WIDTH, readNear, readPeople, type LibraryPerson, type PeopleData, type Range } from "./pack.ts";
import { crowdVertex } from "./shader.ts";

let romans: PeopleData;
beforeAll(async () => { romans = await readPeople((await loadPeopleFile("romans"))!); });
const shown = (sits: number): Shown => ({ a: 0, b: 0, mix: 0, hand: undefined, back: undefined, sits });

/** The turns and places of all bones in a frame, twelve numbers a bone. */
function bonesIn({ motion }: PeopleData, frame: number): Float32Array {
  const out = new Float32Array(BONES * 12), row = Math.floor(frame / FRAMES_ACROSS) * MOTION_WIDTH * 4 + (frame % FRAMES_ACROSS) * BONES * 8;
  for (let b = 0; b < BONES; b++) {
    const at = row + b * 8, long = Math.hypot(motion[at]!, motion[at + 1]!, motion[at + 2]!, motion[at + 3]!), [x, y, z, w] = [0, 1, 2, 3].map((i) => motion[at + i]! / long) as [number, number, number, number], t = (i: number): number => motion[at + 4 + i]! / 32767 * 4;
    out.set([1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), t(0), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), t(1), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), t(2)], b * 12);
  }
  return out;
}
/** Corners at rest with their four bones: where a frame holds them, three numbers each. */
interface Skin { readonly rest: Float32Array; readonly joints: Uint8Array; readonly weights: Float32Array }
function held({ rest, joints, weights }: Skin, bones: Float32Array): Float32Array {
  const out = new Float32Array(rest.length);
  for (let i = 0; i < rest.length; i += 3) for (let k = 0; k < 4; k++) {
    const w = weights[i / 3 * 4 + k]!, b = joints[i / 3 * 4 + k]! * 12, x = rest[i]!, y = rest[i + 1]!, z = rest[i + 2]!;
    if (!w) continue;
    out[i]! += w * (bones[b]! * x + bones[b + 1]! * y + bones[b + 2]! * z + bones[b + 3]!);
    out[i + 1]! += w * (bones[b + 4]! * x + bones[b + 5]! * y + bones[b + 6]! * z + bones[b + 7]!);
    out[i + 2]! += w * (bones[b + 8]! * x + bones[b + 9]! * y + bones[b + 10]! * z + bones[b + 11]!);
  }
  return out;
}
/** The four bones of `count` corners. */
const boned = (count: number, joint: (i: number, k: number) => number, weight: (i: number, k: number) => number): Omit<Skin, "rest"> => {
  const joints = new Uint8Array(count * 4), weights = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) for (let k = 0; k < 4; k++) { joints[i * 4 + k] = joint(i, k); weights[i * 4 + k] = weight(i, k) / 255; }
  return { joints, weights };
};
function farSkin(range: Range): Skin {
  const { shape, span } = romans, [first, count] = range, rest = new Float32Array(count * 3), bones = (i: number): number => cornerOf(romans, first, i)[1];
  for (let i = 0; i < count; i++) { const [c] = cornerOf(romans, first, i); [shape[c]! & 65535, shape[c]! >>> 16, shape[c + 1]! & 65535].forEach((v, j) => { rest[i * 3 + j] = v / 65535 * span[1] + span[0]; }); }
  return { rest, ...boned(count, (i, k) => shape[bones(i) + 3]! >>> 8 * k & 255, (i, k) => shape[bones(i) + 4]! >>> 8 * k & 255) };
}
/** How far the longest side of a triangle goes over one and a half times its length at rest, metres. */
function grown(at: Float32Array, rest: Float32Array, index?: Uint16Array): number {
  const side = (v: Float32Array, a: number, b: number): number => { const x = v[a]! - v[b]!, y = v[a + 1]! - v[b + 1]!, z = v[a + 2]! - v[b + 2]!; return Math.sqrt(x * x + y * y + z * z); }, count = index?.length ?? at.length / 3;
  let most = 0;
  for (let i = 0; i < count; i++) { const j = i % 3 === 2 ? i - 2 : i + 1, a = (index ? index[i]! : i) * 3, b = (index ? index[j]! : j) * 3; most = Math.max(most, side(at, a, b) - 1.5 * side(rest, a, b)); }
  return most;
}
const lowest = (at: Float32Array): number => { let low = 9; for (let i = 1; i < at.length; i += 3) low = Math.min(low, at[i]!); return low; };
/** Every frame of the motions of a seat, and how much of the seat is in it. */
const frames = ({ clips }: LibraryPerson): { act: string; frame: number; sits: number }[] => (["sit", "lean", "clap", "part", "raise", "rise"] as const).flatMap((act) => {
  const [first, count] = clips[act]!;
  return Array.from({ length: count }, (_, i) => ({ act, frame: first + i, sits: act === "part" ? 1 : sitsIn(act, i / (count - 1)) }));
});

describe("clothes on a seat", () => {
  it("are those of the seat while somebody sits, and run into the standing ones on the way up", () => {
    for (const act of ["sit", "lean", "clap", "raise"] as const) expect(sitsIn(act, 0)).toBe(1);
    for (const act of ["stand", "walk", "ride"] as const) expect(sitsIn(act, 0)).toBe(0);
    expect([0, .5, 1].map((up) => sitsIn("rise", up))).toEqual([1, .5, 0]);
    expect(sitting(shown(1), shown(0), .25)).toBe(.75);
    expect(sitting(shown(1), shown(1), .25)).toBe(1);
  });
  it("change the far shape as they begin to rise, and only for who has them", () => {
    const levels = [[0, 9], [9, 6], [15, 3], [18, 3]] as unknown as LibraryPerson["levels"], seats = [[21, 9], [30, 6], [36, 3], [39, 3]] as unknown as LibraryPerson["levels"];
    expect(sizeOf({ levels, seats } as LibraryPerson, 1, 1)).toEqual([30, 6]);
    expect(sizeOf({ levels, seats } as LibraryPerson, 1, .8)).toEqual([9, 6]);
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
  it("hang together far away in every frame: no side of a triangle grows longer than on the standing shape, nothing is under the floor", { timeout: 60_000 }, () => {
    expect(romans.persons.filter((p) => p.seats).length).toBe(romans.persons.length);
    for (const p of romans.persons) for (const size of [0, 1, 2, 3] as const) {
      const stands = farSkin(p.levels[size]), sat = farSkin(p.seats![size]);
      for (const { act, frame, sits } of frames(p)) {
        const bones = bonesIn(romans, frame), wears = sizeOf(p, size, sits) === p.levels[size] ? stands : sat, at = held(wears, bones), long = grown(at, stands.rest);
        if (long > .1) expect(long, `${p.id} size ${size} ${act} ${frame}`).toBeLessThan(grown(held(stands, bones), stands.rest) + .02);
        expect(lowest(at), `${p.id} size ${size} ${act} ${frame}`).toBeGreaterThan(-.03);
      }
    }
  });
  it("hang together near by in every frame, also where an arm goes up beside a toga", { timeout: 60_000 }, async () => {
    for (const p of romans.persons) {
      const { places, span, seat, index, joints, weights } = await readNear((await loadPeopleFile(p.id))!), count = places.length / 4, bones = boned(count, (i, k) => joints[i * 4 + k]! & 127, (i, k) => weights[i * 4 + k]!);
      const rest = (from: Uint16Array, [low, reach]: readonly [number, number]): Float32Array => Float32Array.from({ length: count * 3 }, (_, i) => from[Math.floor(i / 3) * 4 + i % 3]! / 65535 * reach + low), stood = rest(places, span), sat = rest(seat!.places, seat!.span);
      for (const { act, frame, sits } of frames(p)) {
        const all = bonesIn(romans, frame), at = held({ rest: sits === 1 ? sat : stood.map((v, i) => v + (sat[i]! - v) * sits), ...bones }, all), long = grown(at, stood, index);
        if (long > .1) expect(long, `${p.id} ${act} ${frame}`).toBeLessThan(grown(held({ rest: stood, ...bones }, all), stood, index) + .02);
        expect(lowest(at), `${p.id} ${act} ${frame}`).toBeGreaterThan(-.03);
      }
    }
  });
  it("leave no hand in the lap: every corner on a triangle of a hand is at its own wrist, also while the arms are up", { timeout: 60_000 }, () => {
    const HANDS = [[31, 46, 31], [10, 25, 10]] as const, right = [49, 50, 51, 52, 53, 54, 58, 59, 60, 62, 63]; // the right hand and its copies that stay with the cloth
    for (const p of romans.persons.filter(({ id }) => /toga|palla/.test(id))) for (const size of [0, 1, 2] as const) {
      const skin = farSkin(p.seats![size]), full = farSkin(p.levels[0]);
      for (const [low, high, wrist] of HANDS) {
        const on = (i: number): number => [0, 1, 2, 3].reduce((sum, k) => { const j = skin.joints[i * 4 + k]!; return sum + (j >= low && j <= high || wrist === 31 && right.includes(j) ? skin.weights[i * 4 + k]! : 0); }, 0);
        const hand = Array.from({ length: skin.rest.length / 9 }, (_, t) => t * 3).filter((i) => on(i) + on(i + 1) + on(i + 2) > 1.5), middle = [0, 0, 0]; let sum = 0;
        for (let i = 0; i < full.weights.length; i++) if (full.joints[i] === wrist) { const c = Math.floor(i / 4) * 3; sum += full.weights[i]!; middle.forEach((_, k) => { middle[k]! += full.weights[i]! * full.rest[c + k]!; }); }
        const one: Skin = { rest: Float32Array.from(middle, (v) => v / sum), joints: Uint8Array.of(wrist, 0, 0, 0), weights: Float32Array.of(1, 0, 0, 0) };
        if (size < 2) expect(hand.length, `${p.id} size ${size}`).toBeGreaterThan(1);
        for (const { act, frame } of frames(p).filter(({ act }) => act === "raise" || act === "clap")) {
          const bones = bonesIn(romans, frame), at = held(skin, bones), [x, y, z] = held(one, bones) as unknown as [number, number, number];
          for (const i of hand) for (let c = i * 3; c < i * 3 + 9; c += 3) if (on(c / 3) > .5) expect(Math.hypot(at[c]! - x, at[c + 1]! - y, at[c + 2]! - z), `${p.id} size ${size} ${act} ${frame}`).toBeLessThan(.25);
        }
      }
    }
  });
  it("lie under the hands on a lap, never over them", async () => {
    for (const p of romans.persons.filter(({ id }) => /belted|dress/.test(id))) {
      const { seat, index, joints, weights } = await readNear((await loadPeopleFile(p.id))!), count = joints.length / 4, [low, reach] = seat!.span, [first, long] = p.clips["sit"]!;
      const at = held({ rest: Float32Array.from({ length: count * 3 }, (_, i) => seat!.places[Math.floor(i / 3) * 4 + i % 3]! / 65535 * reach + low), ...boned(count, (i, k) => joints[i * 4 + k]! & 127, (i, k) => weights[i * 4 + k]!) }, bonesIn(romans, first + (long >> 1)));
      const main = Array.from({ length: count }, (_, i) => { let best = 0; for (let k = 1; k < 4; k++) if (weights[i * 4 + k]! > weights[i * 4 + best]!) best = k; return joints[i * 4 + best]! & 127; });
      const hand = main.flatMap((j, i) => j > 12 && j < 30 || j > 38 && j < 56 ? [i * 3] : []), cloth: number[][] = [];
      for (let t = 0; t < index.length; t += 3) { const of = [index[t]!, index[t + 1]!, index[t + 2]!]; if (of.every((i) => main[i]! < 6 || main[i]! > 29 && main[i]! < 34 || main[i]! > 55 && main[i]! < 60)) cloth.push(of.map((i) => i * 3)); }
      const covered = hand.filter((i) => cloth.some(([a, b, c]) => {
        const [ax, ay, az, bx, by, bz, cx, cy, cz] = [a!, b!, c!].flatMap((k) => [at[k]!, at[k + 1]!, at[k + 2]!]) as [number, number, number, number, number, number, number, number, number], d = (bx - ax) * (cz - az) - (cx - ax) * (bz - az);
        const x = at[i]! - ax, z = at[i + 2]! - az, u = (x * (cz - az) - (cx - ax) * z) / d, v = ((bx - ax) * z - x * (bz - az)) / d, over = ay + u * (by - ay) + v * (cy - ay) - at[i + 1]!;
        return Math.abs(d) > 1e-9 && u >= 0 && v >= 0 && u + v <= 1 && over > .001 && over < .12;
      }));
      expect(hand.length, p.id).toBeGreaterThan(200); expect(covered.length / hand.length, `${p.id}: cloth over a hand`).toBeLessThan(.02);
    }
  });
  it("are read by both shaders: near mixed with the standing place, far in the largest size in its stead", () => {
    const near = crowdVertex(true), far = crowdVertex(false, true);
    expect(near).toContain("float sits=seatSpan.y>0. ? personPart.x : 0.;"); expect(near).toContain("p=mix(p,seat.xyz*seatSpan.y+seatSpan.x,sits);"); expect(near).toContain("atRest(p,n);");
    expect(far).toContain("int first=int(personPart.x),sat=-first;"); expect(far).toContain("if(sat>0) rest.xy=a.xy; a=rest;");
    expect(crowdVertex(false)).not.toContain("sat>0");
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
