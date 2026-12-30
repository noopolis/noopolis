// A grown tree's file (blender/build_crowns.py): its twigs in random order and its limbs as chains of nodes, all in
// shares of its height. Any first part of the twigs is a thinner crown of the same outline.
import { loadModelFile } from "#body-models";
import { trackTreeLoad } from "./tree-assets.ts";

export interface GrownTree {
  /** 11 numbers a twig: foot (3), direction (3), the side its leaves face (3), length, share of the sky it sees. */
  readonly twigs: Float32Array;
  /** 4 numbers a node: place and radius. */
  readonly nodes: Float32Array;
  /** Nodes in each chain. */
  readonly chains: readonly number[];
}

export const TWIG_FLOATS = 11;
const REACH = 1.6, LONGEST = .12, THICKEST = .05;
const files = new Map<string, readonly GrownTree[]>();
const requests = new Map<string, Promise<void>>();

function unfold(x: number, z: number, out: Float32Array, at: number): void {
  const y = 1 - Math.abs(x) - Math.abs(z);
  if (y < 0) [x, z] = [(1 - Math.abs(z)) * (x < 0 ? -1 : 1), (1 - Math.abs(x)) * (z < 0 ? -1 : 1)];
  const long = Math.hypot(x, y, z);
  out[at] = x / long; out[at + 1] = y / long; out[at + 2] = z / long;
}

export function readGrownTrees(bytes: Uint8Array): GrownTree[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), json = view.getUint32(12, true);
  const { extras } = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + json))) as { extras: { trees: { twigs: number; chains: number[] }[] } };
  let at = 28 + json;
  const place = (out: Float32Array, to: number): void => {
    for (let a = 0; a < 3; a++) out[to + a] = view.getInt16(at + a * 2, true) / 32767 * REACH;
  };
  return extras.trees.map(({ twigs: count, chains }) => {
    const twigs = new Float32Array(count * TWIG_FLOATS), nodes = new Float32Array(chains.reduce((sum, n) => sum + n, 0) * 4);
    for (let i = 0; i < twigs.length; i += TWIG_FLOATS, at += 12) {
      place(twigs, i);
      unfold(view.getInt8(at + 6) / 127, view.getInt8(at + 7) / 127, twigs, i + 3);
      unfold(view.getInt8(at + 8) / 127, view.getInt8(at + 9) / 127, twigs, i + 6);
      twigs[i + 9] = view.getUint8(at + 10) / 255 * LONGEST;
      twigs[i + 10] = view.getUint8(at + 11) / 255;
    }
    for (let i = 0; i < nodes.length; i += 4, at += 8) {
      place(nodes, i);
      nodes[i + 3] = view.getUint16(at + 6, true) / 65535 * THICKEST;
    }
    return { twigs, nodes, chains };
  });
}

export function loadGrownTrees(kind: string): Promise<void> {
  let request = requests.get(kind);
  if (!request) requests.set(kind, request = trackTreeLoad(loadModelFile("trees/grown/" + kind)).then(bytes => { files.set(kind, readGrownTrees(bytes)); }));
  return request;
}

export function grownTree(kind: string, variant: number): GrownTree | undefined {
  if (!requests.has(kind)) void loadGrownTrees(kind).catch((error: unknown) => console.error("Grown tree failed to load", kind, error));
  return files.get(kind)?.[variant];
}
export const grownTreeVersion = (): number => files.size;
