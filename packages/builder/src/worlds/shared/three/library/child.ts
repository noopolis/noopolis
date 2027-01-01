// Children of the crowd, always dressed: a few of the finished people made young when their file is in. A child has the
// clothes, the bones and the motions of the grown person, all as much smaller (`CHILD`), under a head that is nearly as
// large as theirs, with a rounder face: large eyes, a high forehead, a small nose and chin. Nothing is loaded for them.
import { SHAPE_WIDTH, type LibraryPerson, type NearBody, type PeopleData, type Range, type Triple } from "./pack.ts";

/** How large a child stands beside the person they are made of, and how much larger their head is than that. */
export const CHILD = .71, HEAD = 1.36;
const ROOM = .2, SUFFIX = "-child";
/** Who has a face and clothes a child of about eight can have, and how high their eyes are over the ground, metres. */
const eyes: Readonly<Record<string, number>> = { "berlin-w-m06": 1.623, "berlin-m10": 1.575, "jumper-beige": 1.619, "berlin-w-m12": 1.743, "berlin-f01": 1.538, "blazer-jeans": 1.535, "berlin-w-f14": 1.529,
  "roman-belted-1": 1.645, "roman-belted-2": 1.637, "roman-belted-4": 1.677, "roman-dress-2": 1.525, "roman-dress-4": 1.533 };

const soft = (from: number, to: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - from) / (to - from))); return t * t * (3 - 2 * t); };
/** The near file somebody is drawn from: a child has that of the grown person. */
export const fileOf = (id: string): string => id.endsWith(SUFFIX) ? id.slice(0, -SUFFIX.length) : id;

/** Where a place of a grown person at rest is on the child, both metres: how much of it hangs on the bones of neck and head,
 *  and on those of the trunk. */
export function young([x, y, z]: Triple, eye: number, top: number, trunk: number): Triple {
  const s = eye / 1.6, front = .1 * s, across = .029 * s, joint = eye - .038 * s, up = (y - eye) / s;
  const hangs = top * soft(-.165, -.095, up), neck = top - hangs;
  // Clothes hang straight over chest and waist, and the neck is thin.
  z -= trunk * .85 * Math.max(0, z - .095 * s);
  x *= (1 + trunk * .14 * Math.exp(-(((y / eye - .69) / .06) ** 2))) * (1 - .26 * neck);
  z += neck * .26 * (-.005 - z);
  if (!hangs) return [x, y, z];
  const face = soft(-.07, -.01, (z - front) / s), out = Math.max(0, (z - front) / s - .004), below = Math.min(-Math.min(up, 0), .125);
  const nose = face * (1 - soft(.012, .026, Math.abs(x) / s)) * soft(-.066, -.05, up) * (1 - soft(-.03, .0, up)), jaw = soft(-.07, .03, (z - front) / s + .09) * soft(-.03, -.12, up);
  let X = x * (1 + face * .05 * soft(.02, -.035, up) - .3 * jaw - .22 * nose), Y = up < 0 ? up + .2 * below : up * 1.04;
  const Z = z - face * .4 * out * s, side = Math.sign(x) * across, near = face * (1 - soft(.008, .032, Math.hypot(x - side, y - eye) / s));
  X += near * .3 * (x - side); Y += near * .34 * up;
  const all: Triple = [X * HEAD, joint - .012 * s + (eye + Y * s - joint) * HEAD, .018 * s + (Z - .018 * s) * HEAD];
  return [x + (all[0] - x) * hangs, y + (all[1] - y) * hangs, z + (all[2] - z) * hangs];
}

type Parts = Readonly<Record<"top" | "trunk", ReadonlySet<number>>>;
function partsOf(joints: readonly string[]): Parts {
  // The Romans have their bones by number (puppet.ts): the trunk and then neck and head.
  if (joints[7] === "7") return { top: new Set([6, 7]), trunk: new Set([0, 1, 2, 3, 4, 5]) };
  const all = (...names: string[]): Set<number> => new Set(names.map((n) => joints.indexOf(n)));
  return { top: all("neck01", "head", "eyeL", "eyeR", "hair"), trunk: all("root", "spine04", "spine02", "spine01", "chestL", "chestR") };
}
/** Whole-number places (0 to 65535 over a span) of a grown body made those of the child. */
function moved(places: Triple, [low, reach]: readonly [number, number], eye: number, bone: (k: number) => number, weight: (k: number) => number, parts: Parts): Triple {
  let top = 0, trunk = 0;
  for (let k = 0; k < 4; k++) { const j = bone(k), w = weight(k) / 255; if (parts.top.has(j)) top += w; else if (parts.trunk.has(j)) trunk += w; }
  const at = young([places[0] / 65535 * reach + low, places[1] / 65535 * reach + low, places[2] / 65535 * reach + low], eye, Math.min(1, top), Math.min(1, trunk));
  const whole = (v: number): number => Math.min(65535, Math.max(0, Math.round((v - low) / reach * 65535)));
  return [whole(at[0]), whole(at[1]), whole(at[2])];
}

/** Everybody and their children: these stand behind all others, with shapes of their own and the motions of the grown. */
export function withChildren(data: PeopleData): PeopleData {
  const { corners } = data, parts = partsOf(data.joints), grown = data.persons.filter(({ id }) => id in eyes), size = grown.reduce((all, p) => all + p.levels.reduce((n, [, count]) => n + count, 0), 0);
  const row = SHAPE_WIDTH * 4, shape = new Uint32Array(Math.ceil((corners + size) * 8 / row) * row);
  shape.set(data.shape.subarray(0, corners * 8));
  let next = corners;
  const made = (id: string, [first, count]: Range): Range => {
    const from = next; next += count;
    for (let i = 0; i < count; i++) {
      const a = (first + i) * 8, to = (from + i) * 8, xy = data.shape[a]!, zn = data.shape[a + 1]!, bones = data.shape[a + 3]!, weights = data.shape[a + 4]!;
      const [x, y, z] = moved([xy & 65535, xy >>> 16, zn & 65535], data.span, eyes[id]!, (k) => bones >>> 8 * k & 255, (k) => weights >>> 8 * k & 255, parts);
      shape.set(data.shape.subarray(a, a + 8), to);
      shape[to] = (x | y << 16) >>> 0; shape[to + 1] = (z | zn & 0xffff0000) >>> 0;
    }
    return [from, count];
  };
  const persons = grown.map((p): LibraryPerson => {
    const [near, mid, far, least] = p.levels;
    return { ...p, id: p.id + SUFFIX, kind: "c", levels: [made(p.id, near), made(p.id, mid), made(p.id, far), made(p.id, least)] };
  });
  return { ...data, shape, corners: next, persons: [...data.persons, ...persons] };
}

/** A near body made that of the child, where `id` is one; the high bits of its bones tell cards from strands. */
export function nearChild(id: string, body: NearBody, joints: readonly string[]): NearBody {
  const grown = fileOf(id);
  if (grown === id) return body;
  const parts = partsOf(joints), { places, joints: bones, weights, span: [low, reach] } = body, span = [low, reach + ROOM] as const;
  for (let i = 0; i < places.length; i++) if (i % 4 < 3) places[i] = places[i]! * reach / span[1]; // room over the grown head
  for (let i = 0; i < places.length; i += 4)
    places.set(moved([places[i]!, places[i + 1]!, places[i + 2]!], span, eyes[grown]!, (k) => bones[i + k]! & 127, (k) => weights[i + k]!, parts), i);
  return { ...body, span };
}
