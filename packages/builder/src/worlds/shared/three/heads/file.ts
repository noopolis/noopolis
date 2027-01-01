// One file holds one head at one level: a list in front (JSON), its numbers packed together, then its pictures.

const kinds = { f4: Float32Array, f2: Uint16Array, u4: Uint32Array, u2: Uint16Array, u1: Uint8Array, i1: Int8Array } as const;
export type Triple = [number, number, number];
type Kind = keyof typeof kinds;
type Hairs = "scalp" | "beard" | "brows" | "lashes";

export interface HeadList {
  /** Where the numbers start after the list, and their bytes. */
  numbers: [number, number];
  parts: Record<string, [offset: number, count: number, kind: Kind]>;
  pictures: Record<string, [offset: number, bytes: number]>;
  /** The points lie in a picture this wide and high. */
  tw: number; th: number;
  shapes: string[];
  /** The corners of everything the head shows, hair included, at rest (metres). */
  box: [Triple, Triple];
  /** Where the head turns against the neck, the two eyes, their measures and the way they look at rest. */
  pivot: Triple; balls: [Triple, Triple]; ball: [number, number, number, number]; rest: [[number, number], [number, number]];
  /** A point of the upper and of the lower lip. */
  lip: [number, number];
  teethFrom: number; tongueFrom: number; teethShift: number;
  /** How far the lids are down in an awake face. */
  lidRest: number; squintRest: number;
  foldBox: { box: [number, number, number, number]; max: number };
  lidBox: { box: [number, number, number, number]; right: number };
  hair: Record<Hairs, [first: number, count: number]> & { width: number; rows: number };
  wide: Partial<Record<Hairs, number>>;
  look: Partial<Record<"tint" | "hairTone" | "hairShines" | "hairSide" | "eyeWhite" | "eyeGain" | "faceTone", Triple>> & { hairKeyFill?: [number, number]; hairOpen?: number; brows?: number; reliefMax?: number; neckEnd?: number };
}

export interface HeadFile {
  readonly list: HeadList;
  part(name: string): InstanceType<(typeof kinds)[Kind]>;
  picture(name: string): Promise<ImageBitmap>;
}

export async function readHead(bytes: Uint8Array): Promise<HeadFile> {
  const length = new DataView(bytes.buffer, bytes.byteOffset).getUint32(0, true), start = 4 + length;
  const list = JSON.parse(new TextDecoder().decode(bytes.subarray(4, start))) as HeadList, [from, size] = list.numbers;
  const cut = (offset: number, count: number): Uint8Array<ArrayBuffer> => bytes.slice(start + offset, start + offset + count);
  const numbers = await new Response(new Blob([cut(from, size)]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  return {
    list,
    part(name) {
      const at = list.parts[name];
      if (!at) throw new Error("head file: no part " + name);
      return new kinds[at[2]](numbers, at[0], at[1]);
    },
    picture(name) {
      const at = list.pictures[name];
      if (!at) throw new Error("head file: no picture " + name);
      return createImageBitmap(new Blob([cut(...at)], { type: "image/webp" }), { premultiplyAlpha: "none", colorSpaceConversion: "none" });
    },
  };
}
