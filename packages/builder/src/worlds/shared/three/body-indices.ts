import type { Vertices } from "./scene-frame.ts";

interface IndexedShape { vertices: Vertices; indices: Uint16Array }
const cache = new WeakMap<Vertices, IndexedShape | null>();

// A distant body shares its position and colour across many triangles and
// instances. Index the six-float stream once, keeping the exact triangle order.
// Other vertex attributes require their own splits and bypass this path.
export function indexBody(shape: Vertices): IndexedShape | null {
  const count = shape.length / 6;
  if (count < 12 || count >= 65535) return null;
  const found = cache.get(shape);
  if (found !== undefined) return found;

  // Match all six components bit for bit, including paint flags and signed zero.
  const bits = new Uint32Array(shape.buffer, shape.byteOffset, shape.length);
  const mask = 2 ** Math.ceil(Math.log2(count * 2)) - 1;
  const table = new Uint16Array(mask + 1), indices = new Uint16Array(count);
  const unique = new Uint32Array(bits.length);
  let length = 0;
  for (let vertex = 0; vertex < count; vertex++) {
    const start = vertex * 6;
    let hash = 2166136261;
    for (let k = 0; k < 6; k++) hash = Math.imul(hash ^ bits[start + k]!, 16777619);
    let slot = (hash ^ (hash >>> 16)) & mask;
    while (table[slot]) {
      const match = (table[slot]! - 1) * 6;
      let k = 0;
      while (k < 6 && bits[start + k] === unique[match + k]) k++;
      if (k === 6) break;
      slot = (slot + 1) & mask;
    }
    if (!table[slot]) {
      for (let k = 0; k < 6; k++) unique[length * 6 + k] = bits[start + k]!;
      table[slot] = ++length;
    }
    indices[vertex] = table[slot]! - 1;
  }
  // An index is two bytes. Keep the original stream for mostly unique vertices.
  const result = length * 24 + indices.byteLength < shape.byteLength
    ? { vertices: new Float32Array(unique.buffer, 0, length * 6).slice(), indices } : null;
  cache.set(shape, result);
  return result;
}
