// Reads the body model files (bodies/*.glb, written by blender/body_glb.py): binary glTF with one mesh per pose and
// level of detail as one primitive, its positions quantised (KHR_mesh_quantization, scaled back by the mesh's node),
// four 8-bit fields per vertex in COLOR_0, each vertex's part in _PART (a number into the mesh's extras.parts) and
// 16-bit indices. Only what those files hold is read. DOM-free: plain Node reads the same bytes.

import { decodeSteps, finishSteps, type WorkSteps } from "../../core/index.ts";

export interface GlbMesh {
  // The parts a vertex's number names: body, leg, foot, head, muzzle, ear, eye, ...
  parts: readonly string[];
  // Positions in the body's own frame, three floats a vertex.
  positions: Float32Array;
  // Four fields a vertex, each 0 to 1: shade, pattern, patches, underside.
  fields: Float32Array;
  // Each vertex's part, as its number in `parts`; the three corners of a triangle share it.
  partOf: Float32Array;
  indices: Float32Array;
}

export interface GlbModels {
  meshes: ReadonlyMap<string, GlbMesh>;
  extras: Readonly<Record<string, unknown>>;
}

interface Accessor { bufferView: number; byteOffset?: number; componentType: number; normalized?: boolean; count: number; type: string }
interface Block { byteOffset: number; byteLength: number; byteStride: number; count: number; mode: string }
interface View {
  byteOffset?: number; byteLength: number; byteStride?: number;
  extensions?: { EXT_meshopt_compression?: Block };
}
type Decode = (target: Uint8Array, count: number, stride: number, source: Uint8Array, mode: string) => void;
interface Doc {
  buffers: { byteLength: number }[]; accessors: Accessor[]; bufferViews: View[]; extras?: Record<string, unknown>;
  meshes: { name?: string; extras?: { parts?: string[] }; primitives: { attributes: Record<string, number>; indices?: number }[] }[];
  nodes?: { mesh?: number; scale?: number[] }[];
}

const widths: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };
const reads: Readonly<Record<number, readonly [bytes: number, read: (d: DataView, at: number) => number, unit: number]>> = {
  5120: [1, (d, at) => d.getInt8(at), 127], 5121: [1, (d, at) => d.getUint8(at), 255],
  5122: [2, (d, at) => d.getInt16(at, true), 32767], 5123: [2, (d, at) => d.getUint16(at, true), 65535],
  5125: [4, (d, at) => d.getUint32(at, true), 1], 5126: [4, (d, at) => d.getFloat32(at, true), 1],
};

// An accessor's values as floats, normalised integers brought to -1..1 or 0..1, then scaled by `scale`.
function values(doc: Doc, bin: DataView, index: number | undefined, scale = 1): Float32Array {
  const a = index === undefined ? undefined : doc.accessors[index], v = a && doc.bufferViews[a.bufferView], read = a && reads[a.componentType];
  if (!a || !v || !read) throw new Error("body model: bad accessor " + index);
  const width = widths[a.type] ?? 1, [bytes, get, unit] = read, stride = v.byteStride ?? bytes * width;
  const out = new Float32Array(a.count * width), base = (v.byteOffset ?? 0) + (a.byteOffset ?? 0);
  for (let i = 0; i < a.count; i++) for (let c = 0; c < width; c++) {
    const raw = get(bin, base + i * stride + c * bytes);
    out[i * width + c] = (a.normalized ? Math.max(-1, raw / unit) : raw) * scale;
  }
  return out;
}

/** The meshes of a body model file by name ("standing/near", "cat/standing/mid", ...) and the file's extras. */
export function readGlb(bytes: Uint8Array, decode?: Decode): GlbModels {
  return finishSteps(glbSteps(bytes, decode));
}

export function readGlbSliced(bytes: Uint8Array, decode?: Decode): Promise<GlbModels> {
  return decodeSteps(glbSteps(bytes, decode));
}

function* glbSteps(bytes: Uint8Array, decode?: Decode): WorkSteps<GlbModels> {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (data.getUint32(0, true) !== 0x46546c67) throw new Error("body model: not a GLB");
  const jsonLength = data.getUint32(12, true), doc = JSON.parse(new TextDecoder().decode(bytes.subarray(20, 20 + jsonLength))) as Doc;
  const binStart = 20 + jsonLength + 8;
  let bin = new DataView(bytes.buffer, bytes.byteOffset + binStart, data.getUint32(20 + jsonLength, true));
  // The close people kit compresses all buffer views together into buffer 0. Buffer 1 is their decoded layout.
  if (doc.bufferViews[0]?.extensions?.EXT_meshopt_compression) {
    if (!decode) throw new Error("body model: compressed kit needs a decoder");
    bin = new DataView(new ArrayBuffer(doc.buffers[1]!.byteLength));
    for (const view of doc.bufferViews) {
      const block = view.extensions!.EXT_meshopt_compression!, start = binStart + block.byteOffset;
      const target = new Uint8Array(bin.buffer, view.byteOffset, view.byteLength);
      decode(target, block.count, block.byteStride, bytes.subarray(start, start + block.byteLength), block.mode);
      yield;
    }
  }
  const meshes = new Map<string, GlbMesh>();
  for (const node of doc.nodes ?? []) {
    const mesh = node.mesh === undefined ? undefined : doc.meshes[node.mesh], p = mesh?.primitives[0];
    if (!mesh || !p) continue;
    meshes.set(mesh.name ?? "", { parts: mesh.extras?.parts ?? [], positions: values(doc, bin, p.attributes.POSITION, node.scale?.[0] ?? 1),
      fields: values(doc, bin, p.attributes.COLOR_0), partOf: values(doc, bin, p.attributes._PART), indices: values(doc, bin, p.indices) });
    yield;
  }
  return { meshes, extras: doc.extras ?? {} };
}
