// Packs a Blender landmark GLB for src/worlds/shared/three/landmarks/: deduplicates identical embedded
// textures and applies EXT_meshopt_compression to every geometry and index buffer view so near/phone
// station models stay compact and decode cleanly with Three.js GLTFLoader + MeshoptDecoder.
// Usage: node packages/builder/scripts/pack-landmark-glb.ts <in.glb> <out.glb>
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptEncoder } from "meshoptimizer";

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("Usage: pack-landmark-glb.ts <in.glb> <out.glb>");

const bytes = readFileSync(input);
if (bytes.readUInt32LE(0) !== 0x46546c67) throw new Error("Not a GLB: " + input);
const jsonEnd = 20 + bytes.readUInt32LE(12);

interface Accessor { bufferView?: number; componentType: number; type: string; count: number; normalized?: boolean; min?: number[]; max?: number[] }
interface BufferView { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; target?: number; extensions?: Record<string, unknown> }
interface ImageDef { bufferView?: number; mimeType?: string; name?: string }
interface TextureDef { source?: number; sampler?: number; extensions?: Record<string, unknown> }
interface Doc {
  buffers: { byteLength: number; extensions?: Record<string, unknown> }[];
  bufferViews: BufferView[];
  accessors: Accessor[];
  meshes: { primitives: { indices?: number; attributes: Record<string, number> }[] }[];
  images?: ImageDef[];
  textures?: TextureDef[];
  extensionsUsed?: string[];
  extensionsRequired?: string[];
}

const doc = JSON.parse(bytes.toString("utf8", 20, jsonEnd)) as Doc;
const bin = bytes.subarray(jsonEnd + 8, jsonEnd + 8 + bytes.readUInt32LE(jsonEnd));

// 1. Deduplicate identical embedded images (Blender sometimes writes the same Rough/Normal image per material).
if (doc.images?.length && doc.textures?.length) {
  const seen = new Map<string, number>();
  const remap = new Map<number, number>();
  const uniqueImages: ImageDef[] = [];
  doc.images.forEach((img, idx) => {
    if (img.bufferView === undefined) {
      remap.set(idx, uniqueImages.length);
      uniqueImages.push(img);
      return;
    }
    const bv = doc.bufferViews[img.bufferView]!;
    const slice = bin.subarray(bv.byteOffset ?? 0, (bv.byteOffset ?? 0) + bv.byteLength);
    const hash = createHash("sha256").update(img.mimeType ?? "").update(slice).digest("hex");
    const existing = seen.get(hash);
    if (existing !== undefined) {
      remap.set(idx, existing);
    } else {
      const nextIdx = uniqueImages.length;
      seen.set(hash, nextIdx);
      remap.set(idx, nextIdx);
      uniqueImages.push(img);
    }
  });
  for (const tex of doc.textures) {
    if (tex.source !== undefined) tex.source = remap.get(tex.source) ?? tex.source;
    const webp = tex.extensions?.["EXT_texture_webp"] as { source?: number } | undefined;
    if (webp?.source !== undefined) webp.source = remap.get(webp.source) ?? webp.source;
  }
  doc.images = uniqueImages;
}

// 2. Store vertices at the precision a building needs: positions to half a millimetre and surface UVs to 1/4096 as floats
// that compress well, normals in bytes and light map UVs in 16 bits (KHR_mesh_quantization).
const smaller = new Map<number, Buffer>();
const shrink = (index: number, name: string): void => {
  const acc = doc.accessors[index]!, view = acc.bufferView === undefined ? undefined : doc.bufferViews[acc.bufferView];
  if (!view || acc.componentType !== 5126 || smaller.has(acc.bufferView!)) return;
  const width = acc.type === "VEC3" ? 3 : 2;
  if (view.byteLength !== acc.count * width * 4) return;
  const at = view.byteOffset ?? 0, value = (i: number): number => bin.readFloatLE(at + i * 4);
  if (name === "NORMAL") {
    const out = Buffer.alloc(acc.count * 4);
    for (let i = 0; i < acc.count * 3; i++) out.writeInt8(Math.round(value(i) * 127), Math.floor(i / 3) * 4 + i % 3);
    Object.assign(acc, { componentType: 5120, normalized: true });
    view.byteStride = 4;
    smaller.set(acc.bufferView!, out);
  } else if (name === "TEXCOORD_1") {
    const out = Buffer.alloc(acc.count * 4);
    for (let i = 0; i < acc.count * 2; i++) {
      if (value(i) < 0 || value(i) > 1) throw new Error("A light map UV lies outside the map");
      out.writeUInt16LE(Math.round(value(i) * 65535), i * 2);
    }
    Object.assign(acc, { componentType: 5123, normalized: true });
    view.byteStride = 4;
    smaller.set(acc.bufferView!, out);
  } else if (name === "POSITION" || name === "TEXCOORD_0") {
    const steps = name === "POSITION" ? 2048 : 4096, out = Buffer.alloc(view.byteLength);
    for (let i = 0; i < acc.count * width; i++) out.writeFloatLE(Math.round(value(i) * steps) / steps, i * 4);
    if (acc.min && acc.max) {
      acc.min = acc.min.map((v) => Math.round(v * steps) / steps);
      acc.max = acc.max.map((v) => Math.round(v * steps) / steps);
    }
    smaller.set(acc.bufferView!, out);
  }
};
for (const mesh of doc.meshes) for (const prim of mesh.primitives) for (const [name, index] of Object.entries(prim.attributes)) shrink(index, name);
if (smaller.size) {
  doc.extensionsUsed = [...new Set([...doc.extensionsUsed ?? [], "KHR_mesh_quantization"])];
  doc.extensionsRequired = [...new Set([...doc.extensionsRequired ?? [], "KHR_mesh_quantization"])];
}

// 3. Classify buffer views: geometry attributes, triangle indices, or raw (images).
type Mode = "ATTRIBUTES" | "TRIANGLES" | "INDICES";
const compBytes: Readonly<Record<number, number>> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const typeWidths: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const indexAccessors = new Set<number>();
for (const mesh of doc.meshes) {
  for (const prim of mesh.primitives) {
    if (prim.indices !== undefined) indexAccessors.add(prim.indices);
  }
}

const roles = new Map<number, { mode: Mode; stride: number; count: number }>();
const usedViews = new Set<number>();
doc.images?.forEach((img) => { if (img.bufferView !== undefined) usedViews.add(img.bufferView); });
doc.accessors.forEach((acc, idx) => {
  if (acc.bufferView === undefined) return;
  usedViews.add(acc.bufferView);
  const stride = doc.bufferViews[acc.bufferView]!.byteStride ?? ((compBytes[acc.componentType] ?? 4) * (typeWidths[acc.type] ?? 1));
  if (indexAccessors.has(idx)) {
    roles.set(acc.bufferView, { mode: "TRIANGLES", stride, count: acc.count });
  } else if (!roles.has(acc.bufferView)) {
    roles.set(acc.bufferView, { mode: "ATTRIBUTES", stride, count: acc.count });
  }
});

await MeshoptEncoder.ready;

// 4. Rebuild compact buffer + bufferViews (dropping deduplicated image buffer views, meshopt-encoding geometry).
const chunks: Uint8Array[] = [];
let offset = 0;
const pushChunk = (data: Uint8Array): number => {
  const pad = (4 - (offset % 4)) % 4;
  if (pad) { chunks.push(new Uint8Array(pad)); offset += pad; }
  const start = offset;
  chunks.push(data);
  offset += data.byteLength;
  return start;
};

const viewRemap = new Map<number, number>();
const newViews: BufferView[] = [];
let fallbackOffset = 0;

for (let i = 0; i < doc.bufferViews.length; i++) {
  if (!usedViews.has(i)) continue;
  const orig = doc.bufferViews[i]!;
  const raw = smaller.get(i) ?? bin.subarray(orig.byteOffset ?? 0, (orig.byteOffset ?? 0) + orig.byteLength);
  const role = roles.get(i);
  const nextIndex = newViews.length;
  viewRemap.set(i, nextIndex);

  if (role && role.stride > 0 && raw.byteLength === role.count * role.stride && (role.stride % 4 === 0 || role.mode === "TRIANGLES")) {
    const encoded = role.mode === "TRIANGLES"
      ? MeshoptEncoder.encodeIndexBuffer(raw, role.count, role.stride)
      : MeshoptEncoder.encodeVertexBuffer(raw, role.count, role.stride);
    const encOffset = pushChunk(encoded);
    const extView: BufferView = {
      buffer: 1,
      byteOffset: fallbackOffset,
      byteLength: raw.byteLength,
      ...(orig.byteStride !== undefined && { byteStride: orig.byteStride }),
      ...(orig.target !== undefined && { target: orig.target }),
      extensions: {
        EXT_meshopt_compression: {
          buffer: 0,
          byteOffset: encOffset,
          byteLength: encoded.byteLength,
          byteStride: role.stride,
          count: role.count,
          mode: role.mode,
        },
      },
    };
    fallbackOffset += raw.byteLength;
    newViews.push(extView);
  } else {
    const rawOffset = pushChunk(raw);
    newViews.push({
      buffer: 0,
      byteOffset: rawOffset,
      byteLength: raw.byteLength,
      ...(orig.byteStride !== undefined && { byteStride: orig.byteStride }),
      ...(orig.target !== undefined && { target: orig.target }),
    });
  }
}

for (const acc of doc.accessors) {
  if (acc.bufferView !== undefined) {
    const mapped = viewRemap.get(acc.bufferView);
    if (mapped !== undefined) acc.bufferView = mapped;
  }
}
for (const img of doc.images ?? []) {
  if (img.bufferView !== undefined) {
    const mapped = viewRemap.get(img.bufferView);
    if (mapped !== undefined) img.bufferView = mapped;
  }
}
doc.bufferViews = newViews;

const binPad = (4 - (offset % 4)) % 4;
if (binPad) { chunks.push(new Uint8Array(binPad)); offset += binPad; }
const outBin = Buffer.concat(chunks);

doc.buffers = [{ byteLength: outBin.byteLength }];
if (fallbackOffset > 0) {
  doc.buffers.push({ byteLength: fallbackOffset, extensions: { EXT_meshopt_compression: { fallback: true } } });
  const used = new Set(doc.extensionsUsed ?? []);
  used.add("EXT_meshopt_compression");
  doc.extensionsUsed = [...used];
}

const jsonStr = JSON.stringify(doc);
const jsonBuf = Buffer.from(jsonStr + " ".repeat((4 - (Buffer.byteLength(jsonStr) % 4)) % 4), "utf8");
const totalLen = 12 + 8 + jsonBuf.byteLength + 8 + outBin.byteLength;
const header = Buffer.alloc(12);
header.writeUInt32LE(0x46546c67, 0);
header.writeUInt32LE(2, 4);
header.writeUInt32LE(totalLen, 8);
const jsonHead = Buffer.alloc(8);
jsonHead.writeUInt32LE(jsonBuf.byteLength, 0);
jsonHead.writeUInt32LE(0x4e4f534a, 4);
const binHead = Buffer.alloc(8);
binHead.writeUInt32LE(outBin.byteLength, 0);
binHead.writeUInt32LE(0x004e4942, 4);

writeFileSync(output, Buffer.concat([header, jsonHead, jsonBuf, binHead, outBin]));
console.log(`Packed ${input} (${(bytes.byteLength / 1024).toFixed(0)} KB) -> ${output} (${(totalLen / 1024).toFixed(0)} KB, ${doc.images?.length ?? 0} unique images)`);
