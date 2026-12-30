// Reads the people files: a list in front (JSON), then its parts. Shapes and motions are whole numbers, gzipped as the
// list of the persons is.

export type Triple = readonly [number, number, number];
/** The first frame, how many, the seconds between two, the way walked in a second (metres, 0 standing) and what it holds. */
export type Clip = readonly [first: number, frames: number, step: number, walk: number, things: { readonly hand?: Held; readonly back?: Held }];
/** Which thing, the bone it hangs on, its size. */
export type Held = readonly [thing: number, on: number, size: number];
/** The first corner and how many. */
export type Range = readonly [first: number, count: number];

export interface LibraryPerson {
  readonly id: string;
  readonly sex: "m" | "f";
  /** o older, w work clothes, b business, c a child (child.ts). */
  readonly kind: string;
  readonly levels: readonly [Range, Range, Range, Range];
  readonly clips: Readonly<Record<string, Clip>>;
  /** Mean colours as made, linear. */
  readonly skin: Triple; readonly hair: Triple; readonly upper: Triple; readonly lower: Triple;
}

export interface PeopleData {
  /** The bones by name, and how many corners the shape holds. */
  readonly joints: readonly string[]; readonly corners: number;
  readonly persons: readonly LibraryPerson[];
  readonly things: readonly Range[];
  /** Where the whole-number places start, and how far they reach, metres. */
  readonly span: readonly [number, number];
  /** Two texels a corner, four numbers each. */
  readonly shape: Uint32Array;
  /** Two texels a bone and frame: turn, then place (32767 is 4 m). */
  readonly motion: Int16Array;
  readonly picture: Uint8Array; readonly zones: Uint8Array;
  /** Frames at the end of the motions that a scene writes itself (live.ts). */
  readonly live?: Range;
}

/** Things hang on two bones after the 65 of the body: in the hand and on the back. */
export const BONES = 67, HAND = 65, BACK = 66;
export const FRAMES_ACROSS = 15, MOTION_WIDTH = FRAMES_ACROSS * BONES * 2, SHAPE_WIDTH = 2048;

type Part = readonly [offset: number, bytes: number, kind: string];

/** The list of a file and a way to read its parts. */
export function openPack(bytes: Uint8Array): { list: Record<string, unknown>; part(name: string): Uint8Array } {
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true);
  const list = JSON.parse(new TextDecoder().decode(bytes.subarray(4, 4 + length))) as Record<string, unknown>;
  return { list, part(name) {
    const at = list[name] as Part | undefined;
    if (!at) throw new Error("people file: no part " + name);
    return bytes.subarray(4 + length + at[0], 4 + length + at[0] + at[1]);
  } };
}

export async function unzip(bytes: Uint8Array): Promise<ArrayBuffer> {
  const stream = new Blob([bytes as Uint8Array<ArrayBuffer>]).stream().pipeThrough(new DecompressionStream("gzip"));
  return new Response(stream).arrayBuffer();
}

/** Texture rows are filled whole. */
const rows = (texels: number, width: number): number => Math.ceil(texels / width) * width;

/** Motions are stored one number of one bone after the other, each as its change from frame to frame in steps of `step`,
 *  its sign in the lowest bit: first the low bytes of all, then the high ones. */
export function layMotion(packed: Uint8Array, frames: number, step: number): Int16Array {
  const high = packed.length / 2, out = new Int16Array(Math.ceil(frames / FRAMES_ACROSS) * MOTION_WIDTH * 4);
  for (let bone = 0, at = 0; bone < BONES; bone++) for (let part = 0; part < 7; part++) {
    const slot = bone * 8 + (part < 3 ? 4 + part : part - 3);
    for (let frame = 0, value = 0; frame < frames; frame++) {
      const change = packed[at]! | packed[high + at++]! << 8;
      value += change >> 1 ^ -(change & 1);
      out[Math.floor(frame / FRAMES_ACROSS) * MOTION_WIDTH * 4 + (frame % FRAMES_ACROSS) * BONES * 8 + slot] = value * step;
    }
  }
  return out;
}

/** Shapes are stored one number of all corners after the other. */
export function layShape(packed: Uint32Array, corners: number): Uint32Array {
  const out = new Uint32Array(rows(corners * 2, SHAPE_WIDTH) * 4);
  for (let part = 0, at = 0; part < 8; part++) for (let i = 0; i < corners; i++) out[i * 8 + part] = packed[at++]!;
  return out;
}

export async function readPeople(bytes: Uint8Array): Promise<PeopleData> {
  const { list, part } = openPack(bytes);
  const [motion, shape, persons] = await Promise.all([unzip(part("motion")), unzip(part("shape")), unzip(part("persons"))]);
  return {
    joints: list["joints"] as string[], corners: list["corners"] as number,
    persons: JSON.parse(new TextDecoder().decode(persons)) as LibraryPerson[], things: list["things"] as Range[], span: list["span"] as [number, number],
    motion: layMotion(new Uint8Array(motion), list["frames"] as number, list["step"] as number),
    shape: layShape(new Uint32Array(shape), list["corners"] as number),
    picture: part("picture").slice(), zones: part("zones").slice(),
  };
}

/** One near body: its corners, its triangles (first the solid ones, then cards and strands) and its three pictures. */
export interface NearBody {
  readonly places: Uint16Array; readonly normals: Int8Array; readonly uv: Uint16Array;
  readonly joints: Uint8Array; readonly weights: Uint8Array; readonly strands: Uint8Array;
  readonly index: Uint16Array; readonly solid: number;
  readonly span: readonly [number, number];
  /** Strands: the colour at the root and at the tip (linear) and how far light and dark ones differ. */
  readonly tone: readonly number[] | undefined;
  /** True when the colour picture uses UASTC and needs no mip-3 chroma smoothing. */
  readonly clean: boolean;
  readonly picture: Uint8Array; readonly folds: Uint8Array; readonly zones: Uint8Array;
}

/** Corners are stored one number after the other, places as changes; a triangle's corner as how far it is under the newest. */
export async function readNear(bytes: Uint8Array): Promise<NearBody> {
  const { list, part } = openPack(bytes), corners = list["corners"] as number, edges = list["edges"] as number, raw = await unzip(part("mesh"));
  const places = new Uint16Array(corners * 4), uv = new Uint16Array(corners * 2), index = new Uint16Array(edges), rows = new Uint16Array(raw, 0, corners * 5 + edges);
  for (let k = 0; k < 5; k++) for (let i = 0, value = 0; i < corners; i++) {
    value = value + rows[k * corners + i]! & 65535;
    if (k < 3) places[i * 4 + k] = value; else uv[i * 2 + k - 3] = value;
  }
  for (let i = 0, next = 0; i < edges; i++) if ((index[i] = next - rows[corners * 5 + i]!) === next) next++;
  let at = rows.byteLength;
  const four = <T extends Uint8Array | Int8Array>(out: T, made = true): T => {
    if (!made) return out;
    const from = new Uint8Array(raw, at, corners * 4);
    for (let k = 0; k < 4; k++) for (let i = 0; i < corners; i++) out[i * 4 + k] = from[k * corners + i]!;
    at += corners * 4;
    return out;
  };
  const normals = four(new Int8Array(corners * 4)), joints = four(new Uint8Array(corners * 4)), weights = four(new Uint8Array(corners * 4));
  // The two atlas layouts have one eye disc each, shared by both eyes. Restrict it to the
  // face as the other layout can have hair here. The fourth position component is free.
  const [low, reach] = list["span"] as [number, number];
  const [headU, headV] = (list["head"] as [number, number] | undefined) ?? [1024 / 1856, 1];
  for (let i = 0; i < corners; i++) {
    const k = i * 4;
    if (joints[k] !== 54 || Math.abs(low + places[k]! * reach / 65535) > .054 ||
        low + places[k + 1]! * reach / 65535 < 1.28 || low + places[k + 2]! * reach / 65535 < .039) continue;
    const u = uv[i * 2]! / 65535 / headU, v = uv[i * 2 + 1]! / 65535 / headV;
    const dx = u - (v > .82 ? .1453 : .10437) * 1856 / 1024, dy = v - (v > .82 ? .93193 : .71593);
    if (dx * dx + dy * dy < .0585 ** 2) places[k + 3] = 65535;
  }
  const picture = part("picture");
  const dfd = picture.byteLength >= 52 ? new DataView(picture.buffer, picture.byteOffset).getUint32(48, true) : 0;
  const clean = dfd > 0 && dfd + 12 < picture.byteLength && picture[dfd + 12] === 166;
  return { places, normals, uv, joints, weights, strands: four(new Uint8Array(corners * 4), !!list["tone"]), index, solid: list["body"] as number,
    span: list["span"] as [number, number], tone: list["tone"] as number[] | undefined, clean, picture, folds: part("folds"), zones: part("zones") };
}
