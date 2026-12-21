// Packs a noopolis.person-glb.v1 Crowd GLB for the builder's
// character catalog (src/worlds/shared/three/characters/): the same glTF 2.0 document, with its geometry buffer views
// meshopt-coded (EXT_meshopt_compression; float vectors through its exponential filter at 14 mantissa bits, about
// 0.1 mm on a body, and morph deltas at 10 bits of their own size, the rest lossless) and its JPEG and PNG textures re-encoded as WebP
// (EXT_texture_webp, cwebp on the PATH). Nodes, skin, morph targets, materials and extras are kept as they are.
// Usage: node scripts/pack-person-glb.ts <in.glb> <out.glb>
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { MeshoptEncoder } from "meshoptimizer";

const [input, output] = process.argv.slice(2);
if (!input || !output) throw new Error("Usage: pack-person-glb.ts <in.glb> <out.glb>");
const bytes = readFileSync(input);
if (bytes.readUInt32LE(0) !== 0x46546c67) throw new Error("Not a GLB: " + input);
const end = 20 + bytes.readUInt32LE(12);
interface Accessor {
  bufferView?: number; componentType: number; type: string;
  sparse?: { indices: { bufferView: number; componentType: number }; values: { bufferView: number } };
}
interface View { buffer: number; byteOffset?: number; byteLength: number; byteStride?: number; extensions?: Record<string, unknown> }
interface Doc {
  asset?: { extras?: Record<string, unknown> };
  buffers: { uri?: string; byteLength: number; extensions?: Record<string, unknown> }[];
  bufferViews: View[]; accessors: Accessor[];
  meshes: { primitives: { indices?: number; targets?: Record<string, number>[] }[] }[];
  images?: { bufferView: number; mimeType: string }[];
  textures?: { source?: number; extensions?: Record<string, unknown> }[];
  extensionsUsed?: string[]; extensionsRequired?: string[];
}
type Mode = "ATTRIBUTES" | "TRIANGLES" | "INDICES";
const doc = JSON.parse(bytes.toString("utf8", 20, end)) as Doc;
const bin = bytes.subarray(end + 8, end + 8 + bytes.readUInt32LE(end));
const extras = doc.asset?.extras ?? {};
if (extras.exportContract !== "noopolis.person-glb.v1" || extras.rig !== "mpfb2-65") throw new Error("Not a noopolis.person-glb.v1 export: " + input);
if (doc.buffers.length !== 1 || doc.buffers[0]?.uri) throw new Error("Expected one embedded buffer");

const componentBytes: Readonly<Record<number, number>> = { 5120: 1, 5121: 1, 5122: 2, 5123: 2, 5125: 4, 5126: 4 };
const widths: Readonly<Record<string, number>> = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const bytesOf = (componentType: number): number => componentBytes[componentType] ?? 4;
// How each buffer view is read: [mode, stride] for meshopt, or "raw" for images and anything meshopt cannot code.
const roles = new Map<number, [Mode, number] | "raw">(), floats = new Map<number, boolean>();
const role = (view: number | undefined, value: [Mode, number]): void => { if (view !== undefined && !roles.has(view)) roles.set(view, value); };
// A view is filtered only when every accessor reading it holds float vectors (not matrices).
const reads = (view: number | undefined, accessor: Accessor): void => {
  if (view === undefined) return;
  floats.set(view, (floats.get(view) ?? true) && accessor.componentType === 5126 && accessor.type !== "MAT4");
};
const triangles = new Set(doc.meshes.flatMap((mesh) => mesh.primitives.map((p) => p.indices)).filter((index) => index !== undefined));
const viewOf = (index: number): View => doc.bufferViews[index]!;
const morphs = new Set(doc.meshes.flatMap((mesh) => mesh.primitives.flatMap((p) => (p.targets ?? []).flatMap((target) => Object.values(target))))
  .flatMap((index) => { const a = doc.accessors[index]; return [a?.bufferView, a?.sparse?.values.bufferView]; }).filter((view) => view !== undefined));
doc.accessors.forEach((accessor, index) => {
  const size = bytesOf(accessor.componentType) * (widths[accessor.type] ?? 1);
  if (triangles.has(index)) role(accessor.bufferView, ["TRIANGLES", size]);
  else if (accessor.bufferView !== undefined) role(accessor.bufferView, ["ATTRIBUTES", viewOf(accessor.bufferView).byteStride ?? size]);
  if (!triangles.has(index)) reads(accessor.bufferView, accessor);
  const sparse = accessor.sparse;
  if (sparse) {
    role(sparse.indices.bufferView, ["INDICES", bytesOf(sparse.indices.componentType)]);
    role(sparse.values.bufferView, ["ATTRIBUTES", size]);
    reads(sparse.values.bufferView, accessor);
  }
});
for (const image of doc.images ?? []) roles.set(image.bufferView, "raw");

// WebP for every JPEG and PNG image, alpha kept; the WebP images the export already carries stay as they are.
const scratch = mkdtempSync(join(tmpdir(), "person-glb-"));
const images = new Map<number, Buffer>();
try {
  (doc.images ?? []).forEach((image, index) => {
    const view = viewOf(image.bufferView), data = bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
    if (image.mimeType === "image/webp") return void images.set(index, data);
    const from = join(scratch, index + (image.mimeType === "image/png" ? ".png" : ".jpg")), to = join(scratch, index + ".webp");
    writeFileSync(from, data);
    execFileSync("cwebp", ["-quiet", "-q", "82", "-alpha_q", "90", "-m", "6", from, "-o", to]);
    const webp = readFileSync(to);
    images.set(index, webp.length < data.length ? webp : data);
    if (webp.length < data.length) image.mimeType = "image/webp";
  });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
for (const texture of doc.textures ?? []) {
  if (texture.source === undefined || doc.images?.[texture.source]?.mimeType !== "image/webp") continue;
  texture.extensions = { ...texture.extensions, EXT_texture_webp: { source: texture.source } };
  delete texture.source;
}

await MeshoptEncoder.ready;
const chunks: Buffer[] = [], plain: number[] = [];
let packed = 0, fallback = 0;
const append = (data: Uint8Array): number => {
  const at = packed, padding = (4 - data.length % 4) % 4;
  chunks.push(Buffer.from(data), Buffer.alloc(padding));
  packed += data.length + padding;
  return at;
};
doc.bufferViews.forEach((view, index) => {
  const kind = roles.get(index) ?? "raw";
  const image = doc.images?.findIndex((entry) => entry.bufferView === index) ?? -1;
  const data = image >= 0 ? images.get(image)! : bin.subarray(view.byteOffset ?? 0, (view.byteOffset ?? 0) + view.byteLength);
  const [mode, stride] = kind === "raw" ? [undefined, 1] : kind;
  const codable = mode && view.byteLength % stride === 0 && (mode !== "ATTRIBUTES" || (stride % 4 === 0 && stride <= 256));
  if (!codable) {
    plain.push(index);
    view.buffer = 0;
    view.byteOffset = append(data);
    view.byteLength = data.length;
    return;
  }
  if (!mode) return;
  const count = view.byteLength / stride, filter = mode === "ATTRIBUTES" && floats.get(index);
  const source = filter
    ? MeshoptEncoder.encodeFilterExp(new Float32Array(data.buffer.slice(data.byteOffset, data.byteOffset + data.length)), count, stride, morphs.has(index) ? 10 : 14, "SharedVector")
    : data;
  const coded = MeshoptEncoder.encodeGltfBuffer(source, count, stride, mode, 0);
  view.buffer = 1;
  view.byteOffset = fallback;
  fallback += view.byteLength + (4 - view.byteLength % 4) % 4;
  view.extensions = { EXT_meshopt_compression: { buffer: 0, byteOffset: append(coded), byteLength: coded.length, byteStride: stride, count, mode,
    ...(filter && { filter: "EXPONENTIAL" }) } };
});
const used = new Set([...(doc.extensionsUsed ?? []), "EXT_meshopt_compression", "EXT_texture_webp"]);
doc.extensionsUsed = [...used];
doc.extensionsRequired = [...new Set([...(doc.extensionsRequired ?? []), "EXT_meshopt_compression", "EXT_texture_webp"])];
doc.buffers = [{ byteLength: packed }, { byteLength: fallback, extensions: { EXT_meshopt_compression: { fallback: true } } }];

const json = Buffer.from(JSON.stringify(doc));
const text = Buffer.concat([json, Buffer.alloc((4 - json.length % 4) % 4, 32)]);
const words = (...values: number[]): Buffer => {
  const buffer = Buffer.alloc(values.length * 4);
  values.forEach((value, i) => buffer.writeUInt32LE(value, i * 4));
  return buffer;
};
const out = Buffer.concat([words(0x46546c67, 2, 28 + text.length + packed, text.length, 0x4e4f534a), text, words(packed, 0x004e4942), ...chunks]);
writeFileSync(output, out);
console.log(`${input} -> ${output}: ${bytes.length} -> ${out.length} bytes (${plain.length} views kept plain)`);
