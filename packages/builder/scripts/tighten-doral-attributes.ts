// Repack distant entrance meshes without moving vertices or dropping faces.
// Normals use signed bytes, colour uses unsigned bytes and unit-square UVs use unsigned shorts.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { MeshoptDecoder, MeshoptEncoder } from "meshoptimizer";
import type { Doc } from "./doral-glb-types.ts";

function compact(file: string): number {
  const input = readFileSync(file), jsonEnd = 20 + input.readUInt32LE(12);
  const doc = JSON.parse(input.toString("utf8", 20, jsonEnd)) as Doc;
  const bin = input.subarray(jsonEnd + 8);
  const pieces: Buffer[] = [];
  let length = 0, normals = false, changed = false;
  function add(bytes: Uint8Array): number {
    const start = length, pad = (4 - bytes.byteLength % 4) % 4;
    pieces.push(Buffer.from(bytes), Buffer.alloc(pad));
    length += bytes.byteLength + pad;
    return start;
  }

  const tags = new Map<number, string>();
  for (const mesh of doc.meshes ?? []) for (const p of mesh.primitives) {
    for (const [name, id] of Object.entries(p.attributes)) tags.set(id, name);
  }
  const slots = new Map<number, number>();
  for (const [i, acc] of doc.accessors.entries()) {
    if (acc.bufferView !== undefined) slots.set(acc.bufferView, slots.has(acc.bufferView) ? -1 : i);
  }
  for (const [i, v] of doc.bufferViews.entries()) {
    const ext = v.extensions?.EXT_meshopt_compression;
    const source = ext ?? v, at = source.byteOffset ?? 0;
    if (source.buffer !== 0) throw new Error("Missing geometry payload");
    let bytes: Uint8Array = bin.subarray(at, at + source.byteLength);
    const id = slots.get(i) ?? -1, acc = doc.accessors[id], name = tags.get(id) ?? "";
    if (ext && acc && acc.componentType === 5126 && !acc.sparse && ext.filter === "EXPONENTIAL" &&
        ext.mode === "ATTRIBUTES" && ext.count === acc.count && /^(NORMAL|COLOR_\d+|TEXCOORD_\d+)$/.test(name)) {
      const n = acc.count, raw = new Uint8Array(n * ext.byteStride);
      MeshoptDecoder.decodeGltfBuffer(raw, n, ext.byteStride, bytes, "ATTRIBUTES", "EXPONENTIAL");
      const data = new Float32Array(raw.buffer);
      const width = data.length / n;
      const normal = name === "NORMAL" && width === 3;
      const uv = name.startsWith("TEXCOORD") && width === 2;
      if (normal || ((uv || width === 3 || width === 4) && data.every(x => x >= 0 && x <= 1))) {
        const packed = new Uint8Array(n * 4);
        const dst = normal ? new Int8Array(packed.buffer) : uv ? new Uint16Array(packed.buffer) : packed;
        const scale = normal ? 127 : uv ? 65535 : 255;
        for (let k = 0; k < n; k++) for (let c = 0; c < width; c++) {
          dst[k * (uv ? 2 : 4) + c] = Math.round(Math.max(-1, Math.min(1, data[k * width + c]!)) * scale);
        }
        const coded = MeshoptEncoder.encodeGltfBuffer(packed, n, 4, "ATTRIBUTES", 0);
        if (coded.length < bytes.length) {
          changed = true;
          normals ||= normal;
          bytes = coded;
          ext.byteLength = bytes.length;
          delete ext.filter;
          ext.byteStride = v.byteStride = 4;
          v.byteLength = n * 4;
          Object.assign(acc, { componentType: normal ? 5120 : uv ? 5123 : 5121, normalized: true });
        }
      }
    }
    source.byteOffset = add(bytes);
  }
  if (!changed) return input.length;
  if (normals) for (const list of [doc.extensionsUsed!, doc.extensionsRequired!]) {
    if (!list.includes("KHR_mesh_quantization")) list.push("KHR_mesh_quantization");
  }
  doc.buffers[0]!.byteLength = length;
  const json = Buffer.from(JSON.stringify(doc)), padded = Math.ceil(json.length / 4) * 4;
  const out = Buffer.alloc(28 + padded + length, 32);
  input.copy(out, 0, 0, 20);
  out.writeUInt32LE(out.length, 8);
  out.writeUInt32LE(padded, 12);
  json.copy(out, 20);
  out.writeUInt32LE(length, 20 + padded);
  out.writeUInt32LE(0x004e4942, 24 + padded);
  Buffer.concat(pieces).copy(out, 28 + padded);
  if (out.length >= input.length) return input.length;
  writeFileSync(file, out);
  return out.length;
}

await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const root = process.argv[2]!;
const manifest = join(root, "manifest.json");
const scene = JSON.parse(readFileSync(manifest, "utf8")) as {
  parts: Record<string, { firstView?: string; lods: Record<string, { file: string; bytes: number }> }>;
  firstViewBytes: number; totalBytes: number;
};
for (const part of Object.values(scene.parts)) {
  if (!part.firstView) continue;
  for (const [lod, entry] of Object.entries(part.lods)) {
    if (lod === "near") continue;
    const bytes = compact(join(root, entry.file)), saved = entry.bytes - bytes;
    scene.totalBytes -= saved;
    if (part.firstView === lod) scene.firstViewBytes -= saved;
    entry.bytes = bytes;
  }
}
writeFileSync(manifest, JSON.stringify(scene, null, 2) + "\n");
