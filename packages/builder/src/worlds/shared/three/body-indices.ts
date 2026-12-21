import type { Vertices } from "./scene-frame.ts";

interface IndexedShape {
  vertices: Vertices;
  indices: Uint16Array;
  normals?: Float32Array;
  bones?: Float32Array;
  surface?: Float32Array;
}
const plain = new WeakMap<Vertices, IndexedShape | null>();
const skinned = new WeakMap<Vertices, IndexedShape | null>();

// A shape's immutable streams travel together. Reuse a vertex only where paint, smooth normal, both bone
// influences and finish agree. Keep the order of the triangles and distinguish signed zero.
export function indexBody(shape: Vertices, normals?: Float32Array, bones?: Float32Array, surface?: Float32Array): IndexedShape | null {
  const count = shape.length / 6;
  if (count < 12 || count >= 65535) return null;
  const cache = bones ? skinned : plain;
  const found = cache.get(shape);
  if (found !== undefined) return found;

  const sources = [shape, normals, bones, surface].filter((v): v is Float32Array => !!v);
  const streams = sources.map(v => ({ width: v.length / count, bits: new Uint32Array(v.buffer, v.byteOffset, v.length) }));
  const mask = 2 ** Math.ceil(Math.log2(count * 2)) - 1;
  const table = new Uint16Array(mask + 1), indices = new Uint16Array(count), first = new Uint16Array(count);
  let length = 0;
  for (let vertex = 0; vertex < count; vertex++) {
    // Position and paint narrow the search even when the vertex has several normals.
    let hash = 2166136261;
    const bits = streams[0]!.bits;
    for (let k = vertex * 6; k < vertex * 6 + 6; k++) hash = Math.imul(hash ^ bits[k]!, 16777619);
    let slot = (hash ^ (hash >>> 16)) & mask;
    probe: while (table[slot]) {
      const match = first[table[slot]! - 1]!;
      for (const { bits, width } of streams) {
        for (let k = 0; k < width; k++) if (bits[vertex * width + k] !== bits[match * width + k]) {
          slot = (slot + 1) & mask;
          continue probe;
        }
      }
      break;
    }
    if (!table[slot]) {
      first[length] = vertex;
      table[slot] = ++length;
    }
    indices[vertex] = table[slot]! - 1;
  }
  const compact = (source: Float32Array, width: number): Float32Array => {
    const out = new Float32Array(length * width);
    for (let i = 0; i < length; i++) for (let k = 0; k < width; k++) out[i * width + k] = source[first[i]! * width + k]!;
    return out;
  };
  const stride = streams.reduce((bytes, stream) => bytes + stream.width * 4, 0);
  const result = length * stride + indices.byteLength < count * stride ? {
    vertices: compact(shape, 6), indices, ...(normals && { normals: compact(normals, 3) }),
    ...(bones && { bones: compact(bones, 2) }), ...(surface && { surface: compact(surface, 4) }),
  } : null;
  cache.set(shape, result);
  return result;
}
