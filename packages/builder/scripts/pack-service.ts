// The fleet uses separate quantised positions, surface fields, part indices and
// triangle indices. Compress those four streams directly for the body reader.
import { readFileSync, writeFileSync } from "node:fs";
import { MeshoptEncoder } from "meshoptimizer";

type View = { buffer: number; byteOffset: number; byteLength: number; byteStride?: number; target: number };
interface Model {
  bufferViews: View[];
  buffers: object[];
  extensionsUsed: string[];
  extensionsRequired: string[];
}

const ext = "EXT_meshopt_compression";
const source = readFileSync(process.argv[2]!);
const size = source.readUInt32LE(12);
const doc = JSON.parse(source.toString("utf8", 20, 20 + size)) as Model;
const binary = source.subarray(28 + size);
const blocks: Buffer[] = [];
let length = 0;
await MeshoptEncoder.ready;
for (const view of doc.bufferViews) {
  const mode = view.target === 34963 ? "TRIANGLES" : "ATTRIBUTES";
  const byteStride = view.byteStride ?? (mode === "TRIANGLES" ? 2 : 4), count = view.byteLength / byteStride;
  const data = binary.subarray(view.byteOffset, view.byteOffset + view.byteLength);
  const bytes = MeshoptEncoder.encodeGltfBuffer(data, count, byteStride, mode);
  const block = { mode, count, byteStride, buffer: 0, byteOffset: length, byteLength: bytes.length };
  Object.assign(view, { buffer: 1, extensions: { [ext]: block } });
  const padded = Buffer.alloc((bytes.length + 3) & ~3);
  padded.set(bytes);
  blocks.push(padded);
  length += padded.length;
}
doc.buffers = [{ byteLength: length }, { byteLength: binary.length, extensions: { [ext]: { fallback: true } } }];
doc.extensionsUsed.push(ext);
doc.extensionsRequired.push(ext);
const json = Buffer.from(JSON.stringify(doc));
const header = Buffer.alloc(20 + ((json.length + 3) & ~3) + 8, 32);
header.set(json, 20);
header.write("glTF");
header.writeUInt32LE(2, 4);
header.writeUInt32LE(header.length + length, 8);
header.writeUInt32LE(header.length - 28, 12);
header.write("JSON", 16);
header.writeUInt32LE(length, header.length - 8);
header.writeUInt32LE(0x004e4942, header.length - 4);
writeFileSync(process.argv[3]!, Buffer.concat([header, ...blocks]));
