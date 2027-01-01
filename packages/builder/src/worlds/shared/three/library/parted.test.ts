// Between a clap and the lap, leaning or rising the hands part instead of going through each other.
import { beforeAll, describe, expect, it } from "vitest";
import { Motions, type Shown } from "./figure.ts";
import { loadPeopleFile } from "./files-node.ts";
import type { Act, Choice, Figure } from "./frame.ts";
import { BONES, FRAMES_ACROSS, MOTION_WIDTH, readNear, readPeople, type LibraryPerson, type PeopleData } from "./pack.ts";

let romans: PeopleData;
beforeAll(async () => { romans = await readPeople((await loadPeopleFile("romans"))!); });

type Four = [number, number, number, number];
const CHANGE = .35, STEP = 1 / 60;
const unit = (q: Four): Four => { const l = Math.hypot(...q); return q.map((v) => v / l) as Four; };
/** What the card makes of two frames and the way between them for one bone (`mixed` in shader.ts): its turn and its place. */
function mixed({ a, b, mix }: Shown, bone: number): [Four, number[]] {
  const read = (frame: number): number[] => { const at = Math.floor(frame / FRAMES_ACROSS) * MOTION_WIDTH * 4 + ((frame % FRAMES_ACROSS) * BONES + bone) * 8; return [...romans.motion.subarray(at, at + 8)].map((v, k) => v / 32767 * (k < 4 ? 1 : 4)); };
  const p = read(a), q = read(b), sign = p[0]! * q[0]! + p[1]! * q[1]! + p[2]! * q[2]! + p[3]! * q[3]! < 0 ? -1 : 1, m = p.map((v, k) => v + (q[k]! * (k < 4 ? sign : 1) - v) * mix);
  return [unit(m.slice(0, 4) as Four), m.slice(4, 7)];
}
const twist = ([x, y, z]: number[], [a, b, c, w]: Four): Four => [w * x! + y! * c - z! * b, w * y! + z! * a - x! * c, w * z! + x! * b - y! * a, -(x! * a + y! * b + z! * c)];
/** A bone in a change of motion, along a screw (`posed` in shader.ts), as twelve numbers. */
function posed(now: Shown, before: Shown, left: number, bone: number): number[] {
  let [q, t] = mixed(now, bone);
  if (left > 0) {
    const [turn, s] = mixed(before, bone);
    const other = q[0] * turn[0] + q[1] * turn[1] + q[2] * turn[2] + q[3] * turn[3] < 0, r = turn.map((v) => other ? -v : v) as Four;
    const e = twist(s, r), d = twist(t, q).map((v, k) => v + (e[k]! - v) * left) as Four;
    q = q.map((v, k) => v + (r[k]! - v) * left) as Four;
    const [x, y, z, w] = q, long = x * x + y * y + z * z + w * w;
    t = [w * d[0] - d[3] * x - (d[1] * z - d[2] * y), w * d[1] - d[3] * y - (d[2] * x - d[0] * z), w * d[2] - d[3] * z - (d[0] * y - d[1] * x)].map((v) => v / long);
  }
  const [x, y, z, w] = unit(q);
  return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), t[0]!, 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), t[1]!, 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), t[2]!];
}

/** Both arms of a near body: corners on their seat with their bones, the triangles of each arm and the corners of each hand. */
interface Arms { readonly rest: Float32Array; readonly joints: Uint8Array; readonly weights: Uint8Array; readonly sides: readonly { readonly arm: number[]; readonly hand: number[] }[] }
async function armsOf({ id }: LibraryPerson): Promise<Arms> {
  const { index, solid, joints, weights, seat } = await readNear((await loadPeopleFile(id))!), [low, reach] = seat!.span, long = /toga|palla/.test(id);
  const main = (i: number): number => { let k = 0; for (let n = 1; n < 4; n++) if (weights[i * 4 + n]! > weights[i * 4 + k]!) k = n; return joints[i * 4 + k]! & 127; };
  // Long cloth hangs on other bones than short clothes: the first of an arm, of its hand, and the one after the hand.
  const bones = long ? [[8, 10, 26], [29, 31, 47]] : [[10, 14, 30], [36, 40, 56]], corners: number[] = [], place = new Map<number, number>();
  const put = (i: number): number => { let at = place.get(i); if (at === undefined) { place.set(i, at = corners.length); corners.push(i); } return at; };
  const sides = bones.map(([first, wrist, end]) => {
    const arm: number[] = [], hand = new Set<number>();
    for (let t = 0; t < solid; t += 3) { const all = [index[t]!, index[t + 1]!, index[t + 2]!]; if (all.every((i) => main(i) >= first! && main(i) < end!)) for (const i of all) { arm.push(put(i)); if (main(i) >= wrist!) hand.add(put(i)); } }
    return { arm, hand: [...hand] };
  });
  return { sides, rest: Float32Array.from(corners.flatMap((i) => [0, 1, 2].map((k) => low + seat!.places[i * 4 + k]! * reach / 65535))), joints: Uint8Array.from(corners.flatMap((i) => [0, 1, 2, 3].map((k) => joints[i * 4 + k]! & 127))), weights: Uint8Array.from(corners.flatMap((i) => [...weights.subarray(i * 4, i * 4 + 4)])) };
}
function held({ rest, joints, weights }: Arms, { now, before, left }: ReturnType<Motions["show"]>): Float32Array {
  const bones = new Map<number, number[]>(), out = new Float32Array(rest.length);
  for (let i = 0; i < rest.length; i += 3) for (let k = 0; k < 4; k++) {
    const w = weights[i / 3 * 4 + k]! / 255, j = joints[i / 3 * 4 + k]!;
    if (!w) continue;
    let m = bones.get(j); if (!m) bones.set(j, m = posed(now, before, left, j));
    for (let r = 0; r < 3; r++) out[i + r]! += w * (m[r * 4]! * rest[i]! + m[r * 4 + 1]! * rest[i + 1]! + m[r * 4 + 2]! * rest[i + 2]! + m[r * 4 + 3]!);
  }
  return out;
}
/** Is more than 1.5 percent of the hands in the other arm, or any of it deeper than 3 mm? A corner is inside where the triangles go all round it. */
function crosses({ sides }: Arms, at: Float32Array): boolean {
  let inside = 0;
  for (const [s, { hand }] of sides.entries()) {
    const { arm } = sides[1 - s]!, low = [9, 9, 9], high = [-9, -9, -9];
    for (const i of arm) for (let k = 0; k < 3; k++) { const v = at[i * 3 + k]!; if (v < low[k]!) low[k] = v; if (v > high[k]!) high[k] = v; }
    for (const i of hand) {
      const x = at[i * 3]!, y = at[i * 3 + 1]!, z = at[i * 3 + 2]!;
      if (x < low[0]! || x > high[0]! || y < low[1]! || y > high[1]! || z < low[2]! || z > high[2]!) continue;
      let round = 0, near = 9;
      for (let t = 0; t < arm.length; t += 3) {
        const a = arm[t]! * 3, b = arm[t + 1]! * 3, c = arm[t + 2]! * 3, ax = at[a]! - x, ay = at[a + 1]! - y, az = at[a + 2]! - z, bx = at[b]! - x, by = at[b + 1]! - y, bz = at[b + 2]! - z, cx = at[c]! - x, cy = at[c + 1]! - y, cz = at[c + 2]! - z;
        const A = Math.sqrt(ax * ax + ay * ay + az * az), B = Math.sqrt(bx * bx + by * by + bz * bz), C = Math.sqrt(cx * cx + cy * cy + cz * cz);
        round += Math.atan2(ax * (by * cz - bz * cy) - ay * (bx * cz - bz * cx) + az * (bx * cy - by * cx), A * B * C + (ax * bx + ay * by + az * bz) * C + (bx * cx + by * cy + bz * cz) * A + (cx * ax + cy * ay + cz * az) * B);
        if (A < .1) for (const [u, v] of [[0, 0], [1, 0], [0, 1], [.5, 0], [0, .5], [.5, .5], [.33, .33]] as const) near = Math.min(near, Math.hypot(ax + (bx - ax) * u + (cx - ax) * v, ay + (by - ay) * u + (cy - ay) * v, az + (bz - az) * u + (cz - az) * v));
      }
      if (round > Math.PI) { inside++; if (near > .003) return true; }
    }
  }
  return inside > .015 * (sides[0]!.hand.length + sides[1]!.hand.length);
}

/** All steps of a change at sixty a second, from two before it to two after it, as the crowd shows them. Who rises is as far up as the house has them by then. */
function change(person: LibraryPerson, from: Act, start: number, to: Act = from === "sit" ? "clap" : "sit"): ReturnType<Motions["show"]>[] {
  const c = { person, carry: "none", size: 1, offset: 0, inks: [1, 1, 1, 1] } as Choice, motions = new Motions(), copy = (s: Shown): Shown => ({ ...s }), up = (act: Act): boolean => act === "up";
  const figure = (act: Act, n: number): Figure => ({ id: "a", x: 0, y: 0, z: 0, ahead: 1, across: 0, unit: 1, act, stride: act !== "rise" ? 0 : to === "rise" ? Math.abs(Number(up(from)) - Math.max(0, n) * STEP / 1.1) : Number(up(to)), room: 0 });
  return Array.from({ length: Math.round(CHANGE / STEP) + 5 }, (_, i) => { const n = i - 2, { now, before, left } = motions.show(figure(n < 0 ? from : to, n), c, start + n * STEP, 100 + n * STEP); return { now: copy(now), before: copy(before), left }; });
}
const direct = (person: LibraryPerson): LibraryPerson => ({ ...person, clips: Object.fromEntries(Object.entries(person.clips).filter(([name]) => name !== "part")) });
const starts = [0, 1, 2, 3, 4].flatMap((k) => (["sit", "clap"] as const).map((from) => [from, .3 + k * (from === "sit" ? 2.75 : .09)] as const));
const failing = (arms: Arms, person: LibraryPerson): number => starts.reduce((n, [from, start]) => n + change(person, from, start).slice(2, -2).filter((step) => crosses(arms, held(arms, step))).length, 0);
/** The longest way of a corner of a hand in one step, metres. */
const longest = (arms: Arms, person: LibraryPerson): number => Math.max(...starts.map(([from, start]) => {
  let most = 0, last: Float32Array | undefined;
  for (const step of change(person, from, start)) { const at = held(arms, step); if (last) for (const { hand } of arms.sides) for (const i of hand) most = Math.max(most, Math.hypot(at[i * 3]! - last[i * 3]!, at[i * 3 + 1]! - last[i * 3 + 1]!, at[i * 3 + 2]! - last[i * 3 + 2]!)); last = at; }
  return most;
}));

describe("from the lap to the clap and back", () => {
  it("starts and ends in the very frames of the lap and the clap", () => {
    for (const person of romans.persons) for (const [from, start] of starts) {
      const way = change(person, from, start), old = change(direct(person), from, start), shows = (s: (typeof way)[number]): unknown => s.left === 0 ? s.now : s.left === 1 ? s.before : "both";
      expect([0, 1, 2].map((i) => shows(way[i]!)), person.id).toEqual([0, 1, 2].map((i) => shows(old[i]!)));
      expect(shows(way.at(-1)!), person.id).toEqual(shows(old.at(-1)!)); expect(shows(way.at(-1)!)).not.toBe("both");
    }
  });
  it("keeps the hands out of each other and moves them in no larger steps than the straight way", { timeout: 60_000 }, async () => {
    for (const person of romans.persons) {
      const arms = await armsOf(person);
      // What is left are the hands that meet in the clap itself.
      expect.soft(failing(arms, person), `${person.id}: steps of 220 with a hand in the other arm`).toBeLessThanOrEqual(5);
      expect.soft(longest(arms, person), `${person.id}: longest step`).toBeLessThanOrEqual(longest(arms, direct(person)));
    }
    expect(failing(await armsOf(romans.persons[0]!), direct(romans.persons[0]!)), "the straight way").toBeGreaterThan(100);
  });
});

/** A clap begins at any of its frames, a slow motion anywhere. */
const begins = (act: Act): number[] => [0, 1, 2].map((k) => .3 + k * (act === "clap" || act === "up" ? .15 : 2.1));
/** The steps in which neither pose is near: what is left there are hands on their way. */
const middle = <T>(steps: T[]): T[] => steps.slice(7, -7);

describe("from a clap to leaning forward or rising, and back", () => {
  it("starts and ends in the very frames of both, in no larger steps than the straight way, with the clothes of the seat in between", () => {
    for (const person of romans.persons) for (const other of ["lean", "rise"] as const) for (const [from, to] of [[other, "clap"], ["clap", other]] as const) {
      const way = change(person, from, .3, to), old = change(direct(person), from, .3, to);
      for (const i of [0, 1, 2, -2, -1]) { const a = way.at(i)!, b = old.at(i)!; expect(a.left, `${person.id} ${from} ${to} ${i}`).toBe(b.left); expect(a.left ? a.before : a.now).toEqual(b.left ? b.before : b.now); }
      const sits = way.map(({ now, before, left }) => now.sits! * (1 - left) + before.sits! * left), last = sits.at(-1)!;
      sits.slice(1).forEach((v, i) => { expect(Math.abs(v - sits[i]!), "never to the standing clothes and back").toBeLessThan(.16); expect(v).toBeGreaterThanOrEqual(Math.min(1, last) - 1e-9); });
    }
  });
  it("keeps the hands out of each other on the way", { timeout: 60_000 }, async () => {
    for (const [n, person] of romans.persons.entries()) {
      const arms = await armsOf(person), count = (who: LibraryPerson, from: Act, to: Act): number => begins(from).reduce((sum, start) => sum + middle(change(who, from, start, to)).filter((step) => crosses(arms, held(arms, step))).length, 0);
      for (const other of ["lean", "rise"] as const) for (const [from, to] of [[other, "clap"], ["clap", other]] as const) {
        expect.soft(count(person, from, to), `${person.id}: ${from} to ${to}`).toBe(0);
        if (!n) expect(count(direct(person), from, to), `the straight way: ${from} to ${to}`).toBeGreaterThan(10);
      }
    }
  });
  it("has no other change of a house in which hands cross that do not in either pose", { timeout: 60_000 }, async () => {
    const seats = ["sit", "lean", "clap", "raise"] as const, pairs: (readonly [Act, Act])[] = [...seats.flatMap((a) => [...seats, "rise" as const].map((b) => [a, b] as const)), ...seats.map((b) => ["rise", b] as const), ["up", "rise"], ["rise", "up"]];
    for (const id of ["roman-dress-4", "roman-toga-3", "roman-palla-4", "roman-belted-1", "roman-work-1"]) {
      const person = romans.persons.find((p) => p.id === id)!, arms = await armsOf(person);
      for (const [from, to] of pairs) {
        // Between a clap and leaning only the middle says something: who leans has the hands folded all the time.
        if (from === to || [from, to].includes("lean") && [from, to].includes("clap")) continue;
        // The hands meet in some frames of the clap itself, and no way there or back takes that away.
        const bad = begins(from).reduce((n, start) => { const alone = change(direct(person), from, start, to); return n + change(person, from, start, to).filter((step, i) => crosses(arms, held(arms, step)) && ![0, 1].some((left) => crosses(arms, held(arms, { ...alone[i]!, left })))).length; }, 0);
        expect.soft(bad, `${id}: ${from} to ${to}`).toBe(0);
      }
    }
  });
});
